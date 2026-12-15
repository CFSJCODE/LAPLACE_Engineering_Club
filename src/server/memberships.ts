import 'server-only'
import type { Transaction } from 'firebase-admin/firestore'
import { db } from './firebase'
import { C, auditTx } from './store'
import { loadSettings, nowMs } from './config'
import { currentPriceVersion } from './catalog'
import { getPaymentProvider } from './payments/provider'
import type { SessionUser } from './auth/service'
import type { BookingDoc, ChargeDoc, MembershipDoc } from './model'
import { DomainError } from '@/domain/errors'
import { DEFAULT_CALENDAR, businessToday, zonedInstant } from '@/domain/dates'
import { isVipCode, vipCycle, vipEndDate, type VipCode, type VipTerms } from '@/domain/membership'

export const MEMBERSHIPS = 'memberships'
const PAYMENT_MINUTES = 30
/** Reservas que ainda ocupam um crédito do ciclo. */
const USES_CREDIT: BookingDoc['status'][] = ['aguardando_pagamento', 'confirmada', 'em_uso', 'concluida']

const pixFor = (c: { method: string; id: string; amount: number }) => (c.method === 'pix' ? `SIMULADO.PIX.LAPLACE.${c.id}.${c.amount}BRL.NAO-PAGAR` : undefined)

/** Assinatura ativa que cobre a data (por padrão, hoje). */
export async function activeMembership(userId: string, date?: string): Promise<MembershipDoc | null> {
  const day = date ?? businessToday(new Date(nowMs()), await loadSettings())
  const snap = await db().collection(MEMBERSHIPS).where('customerId', '==', userId).where('status', '==', 'ativa').get()
  return (
    snap.docs
      .map((d) => d.data() as MembershipDoc)
      .find((m) => m.startDate !== null && m.endDate !== null && m.startDate <= day && day < m.endDate) ?? null
  )
}

/** Créditos já usados num ciclo, lidos dentro da transação da reserva. */
export async function creditsUsedTx(tx: Transaction, membershipId: string, cycle: number): Promise<number> {
  const snap = await tx.get(db().collection(C.bookings).where('vipMembershipId', '==', membershipId).where('vipCycle', '==', cycle))
  return snap.docs.filter((d) => {
    const b = d.data() as BookingDoc
    if ((b.vipCreditValue ?? 0) <= 0) return false
    // Cancelar dentro do prazo da política devolve o crédito; depois dele, o crédito é consumido.
    if (b.status === 'cancelada') {
      const opening = zonedInstant(b.date, DEFAULT_CALENDAR.opensAt, DEFAULT_CALENDAR.timezone)
      return b.cancelledAt !== null && b.confirmedAt !== null && b.cancelledAt > opening - b.policy.fullRefundHoursBefore * 3_600_000
    }
    return USES_CREDIT.includes(b.status) && (b.status !== 'aguardando_pagamento' || b.holdExpiresAt > nowMs())
  }).length
}

/** Créditos livres no ciclo em que a data cai. */
export async function creditsLeftOn(m: MembershipDoc, date: string): Promise<number> {
  if (!m.startDate || !m.endDate || date < m.startDate || date >= m.endDate) return 0
  const used = await db().runTransaction((tx) => creditsUsedTx(tx, m.id, vipCycle(m.startDate!, date)))
  return Math.max(0, m.terms.creditsPerCycle - used)
}

export type VipStatus = {
  membership: MembershipDoc
  cycle: number
  cycleStart: string
  cycleEnd: string
  creditsUsed: number
  creditsLeft: number
} | null

/** Situação VIP do cliente hoje: assinatura, ciclo atual e créditos. */
export async function vipStatus(user: SessionUser): Promise<VipStatus> {
  const settings = await loadSettings()
  const today = businessToday(new Date(nowMs()), settings)
  const m = await activeMembership(user.id, today)
  if (!m || !m.startDate) return null
  const cycle = vipCycle(m.startDate, today)
  const used = await db().runTransaction((tx) => creditsUsedTx(tx, m.id, cycle))
  return {
    membership: m,
    cycle,
    cycleStart: vipEndDate(m.startDate, cycle),
    cycleEnd: vipEndDate(m.startDate, cycle + 1),
    creditsUsed: used,
    creditsLeft: Math.max(0, m.terms.creditsPerCycle - used),
  }
}

/** Assinaturas do cliente, mais recentes primeiro. */
export async function myMemberships(user: SessionUser): Promise<MembershipDoc[]> {
  const snap = await db().collection(MEMBERSHIPS).where('customerId', '==', user.id).get()
  return snap.docs.map((d) => d.data() as MembershipDoc).sort((a, b) => b.createdAt - a.createdAt)
}

export type VipCheckout = { membershipId: string; code: string; chargeId: string; amount: number; method: 'pix' | 'cartao'; pixCopyPaste?: string }

/**
 * Contrata uma assinatura VIP: cria a assinatura aguardando pagamento e a cobrança no provedor.
 * Só o evento de pagamento confirmado (webhook) ativa a assinatura. As vagas VIP são limitadas
 * para que as diárias avulsas continuem disponíveis.
 */
export async function subscribeVip(user: SessionUser, vipCode: string, method: 'pix' | 'cartao'): Promise<VipCheckout> {
  if (!user.emailVerified) throw new DomainError('EMAIL_NAO_VERIFICADO', 'Confirme seu e-mail para assinar.')
  if (!isVipCode(vipCode)) throw new DomainError('ENTRADA_INVALIDA', 'Assinatura inválida.')
  if (method !== 'pix' && method !== 'cartao') throw new DomainError('ENTRADA_INVALIDA', 'Forma de pagamento inválida.')
  const [version, settings] = await Promise.all([currentPriceVersion(), loadSettings()])
  const terms = version.vip?.[vipCode]
  if (!terms) throw new DomainError('INDISPONIVEL', 'A assinatura VIP não está à venda na tabela vigente.')
  const today = businessToday(new Date(nowMs()), settings)
  if (await activeMembership(user.id, today)) throw new DomainError('ESTADO_INVALIDO', 'Você já tem uma assinatura VIP ativa.')

  const provider = getPaymentProvider()
  return db().runTransaction(async (tx) => {
    const now = nowMs()
    const [active, mine, counterSnap] = await Promise.all([
      tx.get(db().collection(MEMBERSHIPS).where('status', '==', 'ativa')),
      tx.get(db().collection(MEMBERSHIPS).where('customerId', '==', user.id).where('status', '==', 'aguardando_pagamento')),
      tx.get(db().collection(C.counters).doc('memberships')),
    ])
    const occupied = active.docs.filter((d) => (d.get('endDate') as string) > today).length
    if (occupied >= settings.vipMaxMembers) throw new DomainError('INDISPONIVEL', 'As vagas VIP estão todas ocupadas no momento.')

    // Uma nova tentativa substitui a anterior que não foi paga.
    for (const d of mine.docs) {
      const old = d.data() as MembershipDoc
      tx.update(d.ref, { status: 'cancelada', updatedAt: now })
      if (old.chargeId) {
        await provider.cancelCharge(old.chargeId)
        tx.update(db().collection(C.charges).doc(old.chargeId), { status: 'expirada', updatedAt: now })
      }
    }

    const next = (counterSnap.get('next') as number | undefined) ?? 101
    const ref = db().collection(MEMBERSHIPS).doc()
    const code = `VIP-${next}`
    const idempotencyKey = `assinatura:${ref.id}`
    const created = await provider.createCharge({
      idempotencyKey,
      amountCents: terms.price,
      currency: 'BRL',
      method,
      expiresAt: new Date(now + PAYMENT_MINUTES * 60_000),
      description: `${terms.name} ${code}`,
    })
    const charge: ChargeDoc = {
      id: created.providerChargeId,
      bookingId: '',
      bookingCode: code,
      membershipId: ref.id,
      customerId: user.id,
      customerName: user.fullName,
      businessDate: today,
      upgradeId: null,
      purpose: 'assinatura',
      method,
      amount: terms.price,
      currency: 'BRL',
      provider: provider.name,
      idempotencyKey,
      status: 'pendente',
      createdAt: now,
      updatedAt: now,
      paidAt: null,
      expiresAt: now + PAYMENT_MINUTES * 60_000,
    }
    const membership: MembershipDoc = {
      id: ref.id,
      code,
      customerId: user.id,
      customerName: user.fullName,
      customerEmail: user.email,
      vipCode: vipCode as VipCode,
      terms: terms as VipTerms,
      priceVersionId: version.id,
      status: 'aguardando_pagamento',
      startDate: null,
      endDate: null,
      chargeId: charge.id,
      createdAt: now,
      updatedAt: now,
      activatedAt: null,
    }
    tx.set(db().collection(C.counters).doc('memberships'), { next: next + 1 }, { merge: true })
    tx.create(ref, membership)
    tx.create(db().collection(C.charges).doc(charge.id), charge)
    auditTx(tx, { actorId: user.id, actorRole: user.role, action: 'assinatura_solicitada', entity: MEMBERSHIPS, entityId: ref.id, data: { code, vipCode, amount: terms.price, method } })
    return { membershipId: ref.id, code, chargeId: charge.id, amount: charge.amount, method, pixCopyPaste: created.pixCopyPaste ?? pixFor(charge) }
  })
}

export async function getMembership(user: SessionUser, id: string): Promise<{ membership: MembershipDoc; charge: ChargeDoc | null }> {
  const m = (await db().collection(MEMBERSHIPS).doc(id).get()).data() as MembershipDoc | undefined
  if (!m || (m.customerId !== user.id && user.role === 'cliente')) throw new DomainError('NAO_ENCONTRADO', 'Assinatura não encontrada.')
  const charge = m.chargeId ? (((await db().collection(C.charges).doc(m.chargeId).get()).data() as ChargeDoc | undefined) ?? null) : null
  return { membership: m, charge }
}

export type MemberRow = Pick<MembershipDoc, 'id' | 'code' | 'customerName' | 'customerEmail' | 'vipCode' | 'status' | 'startDate' | 'endDate'> & { name: string; price: number }

/** Assinaturas para a administração. */
export async function listMemberships(user: SessionUser): Promise<MemberRow[]> {
  if (user.role !== 'admin' && user.role !== 'financeiro') throw new DomainError('SEM_PERMISSAO', 'Acesso restrito.')
  const snap = await db().collection(MEMBERSHIPS).get()
  return snap.docs
    .map((d) => d.data() as MembershipDoc)
    .filter((m) => m.status !== 'cancelada')
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((m) => ({ id: m.id, code: m.code, customerName: m.customerName, customerEmail: m.customerEmail, vipCode: m.vipCode, status: m.status, startDate: m.startDate, endDate: m.endDate, name: m.terms.name, price: m.terms.price }))
}
