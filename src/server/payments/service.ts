import 'server-only'
import { randomBytes } from 'node:crypto'
import type { Transaction } from 'firebase-admin/firestore'
import { db } from '../firebase'
import { C, lockId, auditTx, assertTransition, type AllocationDoc } from '../store'
import { isDemoMode, nowMs } from '../config'
import { releaseExpiredHolds, readLocks, failUpgradeTx } from '../sweeper'
import type { SessionUser } from '../auth/service'
import type { BookingDoc, ChargeDoc, MembershipDoc, UpgradeDoc } from '../model'
import { MEMBERSHIPS } from '../memberships'
import { businessToday } from '@/domain/dates'
import { vipEndDate } from '@/domain/membership'
import { DomainError } from '@/domain/errors'
import { getPaymentProvider, signPayload, type ProviderEvent } from './provider'

export type ChargeStart = { chargeId: string; providerChargeId: string; method: 'pix' | 'cartao'; amount: number; pixCopyPaste?: string }

const pixFor = (c: { method: string; id: string; amount: number }) =>
  c.method === 'pix' ? `SIMULADO.PIX.LAPLACE.${c.id}.${c.amount}BRL.NAO-PAGAR` : undefined

/**
 * Inicia (ou reaproveita) a cobrança da diária. O valor vem da reserva gravada no servidor,
 * nunca do navegador. Só existe uma cobrança pendente da diária por reserva.
 */
export async function startBookingCharge(user: SessionUser, bookingId: string, method: 'pix' | 'cartao'): Promise<ChargeStart> {
  if (method !== 'pix' && method !== 'cartao') throw new DomainError('ENTRADA_INVALIDA', 'Forma de pagamento inválida.')
  await releaseExpiredHolds()
  const provider = getPaymentProvider()
  return db().runTransaction(async (tx) => {
    const ref = db().collection(C.bookings).doc(bookingId)
    const b = (await tx.get(ref)).data() as BookingDoc | undefined
    if (!b || b.customerId !== user.id) throw new DomainError('NAO_ENCONTRADO', 'Reserva não encontrada.')
    if (b.status === 'expirada' || (b.status === 'aguardando_pagamento' && b.holdExpiresAt <= nowMs())) {
      throw new DomainError('BLOQUEIO_EXPIRADO', 'O prazo do bloqueio terminou e os recursos foram liberados.')
    }
    if (b.status !== 'aguardando_pagamento') throw new DomainError('ESTADO_INVALIDO', 'Esta reserva não aguarda pagamento.')
    const all = (await tx.get(db().collection(C.charges).where('bookingId', '==', b.id))).docs.map((d) => d.data() as ChargeDoc)
    const existing = all.find((c) => c.purpose === 'diaria' && c.status === 'pendente')
    if (existing && existing.method === method) {
      return { chargeId: existing.id, providerChargeId: existing.id, method, amount: existing.amount, pixCopyPaste: pixFor(existing) }
    }
    const now = nowMs()
    if (existing) {
      await provider.cancelCharge(existing.id)
      tx.update(db().collection(C.charges).doc(existing.id), { status: 'expirada', updatedAt: now })
    }
    const idempotencyKey = `diaria:${b.id}:${all.length + 1}`
    const created = await provider.createCharge({
      idempotencyKey,
      amountCents: b.baseAmount,
      currency: 'BRL',
      method,
      expiresAt: new Date(b.holdExpiresAt),
      description: `Diária ${b.code}`,
    })
    const charge: ChargeDoc = {
      id: created.providerChargeId,
      bookingId: b.id,
      bookingCode: b.code,
      customerId: b.customerId,
      customerName: b.customerName,
      businessDate: b.date,
      upgradeId: null,
      purpose: 'diaria',
      method,
      amount: b.baseAmount,
      currency: 'BRL',
      provider: provider.name,
      idempotencyKey,
      status: 'pendente',
      createdAt: now,
      updatedAt: now,
      paidAt: null,
      expiresAt: b.holdExpiresAt,
    }
    tx.create(db().collection(C.charges).doc(charge.id), charge)
    auditTx(tx, { actorId: user.id, actorRole: user.role, action: 'cobranca_criada', entity: 'charges', entityId: charge.id, data: { method, amount: charge.amount } })
    return { chargeId: charge.id, providerChargeId: charge.id, method, amount: charge.amount, pixCopyPaste: created.pixCopyPaste }
  })
}

export type WebhookOutcome =
  | 'confirmada'
  | 'upgrade_aplicado'
  | 'recusada'
  | 'expirada'
  | 'conciliacao'
  | 'duplicado'
  | 'ja_processada'
  | 'valor_divergente'
  | 'cobranca_desconhecida'
  | 'estorno_confirmado'
  | 'ignorado'
  | 'assinatura_ativada'

const CASE_REASONS = ['valor_divergente', 'pagamento_tardio', 'reserva_cancelada'] as const
type CaseReason = (typeof CASE_REASONS)[number]

/**
 * Processa um evento do provedor. O retorno do navegador nunca confirma pagamento:
 * só este caminho, com assinatura válida, muda o estado de uma cobrança.
 * Idempotência em dois níveis: id do evento (documento paymentEvents com id determinístico)
 * e estado atual da cobrança e da reserva, lidos e gravados na mesma transação.
 */
export async function processWebhook(rawBody: string, signatureHeader: string | null): Promise<{ outcome: WebhookOutcome; eventId: string }> {
  const provider = getPaymentProvider()
  const event = provider.verifyWebhook(rawBody, signatureHeader)
  const outcome = await db().runTransaction(async (tx): Promise<WebhookOutcome> => {
    const evRef = db().collection(C.paymentEvents).doc(lockId(provider.name, event.id))
    if ((await tx.get(evRef)).exists) return 'duplicado'
    const ctx = await loadEventContext(tx, event)
    const result = applyEvent(tx, event, ctx)
    tx.create(evRef, {
      provider: provider.name,
      eventId: event.id,
      type: event.type,
      payload: rawBody,
      outcome: result,
      chargeId: ctx.charge?.id ?? null,
      bookingCode: ctx.charge?.bookingCode ?? null,
      receivedAt: nowMs(),
    })
    auditTx(tx, {
      actorId: null,
      actorRole: 'sistema',
      action: `webhook_${event.type}`,
      entity: 'charges',
      entityId: ctx.charge?.id,
      data: { eventId: event.id, outcome: result },
    })
    return result
  })
  return { outcome, eventId: event.id }
}

type EventContext = {
  membership?: MembershipDoc | null
  charge: ChargeDoc | null
  booking: BookingDoc | null
  upgrade: UpgradeDoc | null
  locks: Map<string, AllocationDoc | undefined>
  openCases: Set<string>
  pendingRefunds: string[]
  openCaseIds: string[]
}

/** Todas as leituras do evento, antes de qualquer escrita (regra das transações do Firestore). */
async function loadEventContext(tx: Transaction, event: ProviderEvent): Promise<EventContext> {
  const empty: EventContext = { charge: null, booking: null, upgrade: null, locks: new Map(), openCases: new Set(), pendingRefunds: [], openCaseIds: [] }
  const cSnap = await tx.get(db().collection(C.charges).doc(event.data.charge_id))
  if (!cSnap.exists) return empty
  const charge = cSnap.data() as ChargeDoc
  if (charge.purpose === 'assinatura') {
    const membership = charge.membershipId ? ((await tx.get(db().collection(MEMBERSHIPS).doc(charge.membershipId))).data() as MembershipDoc | undefined) ?? null : null
    const caseSnaps = await tx.getAll(...CASE_REASONS.map((r) => db().collection(C.cases).doc(lockId(charge.id, r))))
    return { ...empty, charge, membership, openCases: new Set(caseSnaps.filter((s) => s.exists).map((s) => s.get('reason') as string)) }
  }
  const booking = (await tx.get(db().collection(C.bookings).doc(charge.bookingId))).data() as BookingDoc
  const upgrade = charge.upgradeId ? ((await tx.get(db().collection(C.upgrades).doc(charge.upgradeId))).data() as UpgradeDoc) : null
  const codes = booking.resources.filter((r) => (upgrade ? r.upgradeId === upgrade.id : r.upgradeId === null)).map((r) => r.code)
  const locks = await readLocks(tx, booking, codes)
  const caseSnaps = await tx.getAll(...CASE_REASONS.map((r) => db().collection(C.cases).doc(lockId(charge.id, r))))
  const openCases = new Set(caseSnaps.filter((s) => s.exists).map((s) => s.get('reason') as string))
  const openCaseIds = caseSnaps.filter((s) => s.exists && s.get('status') === 'aberto').map((s) => s.id)
  const refunds = await tx.get(db().collection(C.refunds).where('chargeId', '==', charge.id).where('status', '==', 'pendente'))
  return { charge, booking, upgrade, locks, openCases, pendingRefunds: refunds.docs.map((d) => d.id), openCaseIds }
}

function applyEvent(tx: Transaction, event: ProviderEvent, ctx: EventContext): WebhookOutcome {
  if (ctx.charge?.purpose === 'assinatura') return applyMembershipEvent(tx, event, ctx)
  const { charge: c, booking: b, upgrade } = ctx
  if (!c || !b) return 'cobranca_desconhecida'
  const now = nowMs()
  const chargeRef = db().collection(C.charges).doc(c.id)
  const bookingRef = db().collection(C.bookings).doc(b.id)
  const setCharge = (status: ChargeDoc['status'], extra: Partial<ChargeDoc> = {}) => {
    assertTransition('cobranca', c.status, status)
    tx.update(chargeRef, { status, updatedAt: now, ...extra })
  }
  const openCase = (reason: CaseReason, details: string) => {
    if (ctx.openCases.has(reason)) return
    tx.set(db().collection(C.cases).doc(lockId(c.id, reason)), {
      chargeId: c.id,
      bookingId: b.id,
      bookingCode: b.code,
      reason,
      details,
      status: 'aberto',
      createdAt: now,
      resolvedAt: null,
    })
  }
  const failUpgrade = () => {
    if (upgrade && upgrade.status === 'pendente') {
      tx.update(bookingRef, { resources: releaseUpgrade(tx, upgrade, b, ctx.locks), updatedAt: now })
    }
  }

  if (event.type === 'refund.succeeded') {
    if (c.status !== 'estorno_pendente') return 'ignorado'
    for (const id of ctx.pendingRefunds) tx.update(db().collection(C.refunds).doc(id), { status: 'confirmado', confirmedAt: now })
    for (const id of ctx.openCaseIds) tx.update(db().collection(C.cases).doc(id), { status: 'resolvido', resolvedAt: now })
    setCharge('estornada')
    return 'estorno_confirmado'
  }

  if (event.data.amount_cents !== c.amount || event.data.currency !== c.currency) {
    if (c.status === 'pendente') setCharge('em_conciliacao')
    openCase('valor_divergente', `Evento ${event.id} informou ${event.data.amount_cents} ${event.data.currency}; cobrança registrada com ${c.amount} ${c.currency}.`)
    failUpgrade()
    return 'valor_divergente'
  }

  if (event.type === 'charge.failed' || event.type === 'charge.expired') {
    if (c.status !== 'pendente') return 'ja_processada'
    setCharge(event.type === 'charge.failed' ? 'recusada' : 'expirada')
    failUpgrade()
    return event.type === 'charge.failed' ? 'recusada' : 'expirada'
  }

  // charge.paid
  if (['paga', 'estorno_pendente', 'estornada', 'em_conciliacao'].includes(c.status)) return 'ja_processada'

  if (c.purpose === 'upgrade' && upgrade) {
    if (c.status === 'pendente' && upgrade.status === 'pendente' && upgrade.expiresAt > now) {
      setCharge('paga', { paidAt: now })
      tx.update(db().collection(C.upgrades).doc(upgrade.id), { status: 'aplicado', appliedAt: now })
      tx.update(bookingRef, { plan: upgrade.toPlan, resources: activate(tx, b, ctx.locks, upgrade.id), updatedAt: now })
      return 'upgrade_aplicado'
    }
    setCharge('em_conciliacao')
    openCase('pagamento_tardio', 'Pagamento de upgrade recebido após o prazo. A diária anterior foi mantida.')
    return 'conciliacao'
  }

  const locksStillOurs = b.resources.every((r) => ctx.locks.get(r.code)?.bookingId === b.id)
  if (c.status === 'pendente' && b.status === 'aguardando_pagamento' && b.holdExpiresAt > now && locksStillOurs) {
    setCharge('paga', { paidAt: now })
    assertTransition('reserva', b.status, 'confirmada')
    tx.update(bookingRef, {
      status: 'confirmada',
      confirmedAt: now,
      updatedAt: now,
      resources: activate(tx, b, ctx.locks, null),
      visit: {
        status: 'agendada',
        equipmentCheckedAt: null,
        equipmentCheckedBy: null,
        checkedInAt: null,
        checkedInBy: null,
        checkedOutAt: null,
        checkedOutBy: null,
        notes: null,
      },
    })
    return 'confirmada'
  }

  // Pagamento tardio (bloqueio vencido, reserva cancelada ou cobrança encerrada): não reativa a vaga.
  setCharge('em_conciliacao')
  const reason: CaseReason = b.status === 'cancelada' ? 'reserva_cancelada' : 'pagamento_tardio'
  openCase(reason, `Pagamento confirmado pelo provedor com a reserva ${b.code} em "${b.status}". A vaga não foi reativada; analisar estorno.`)
  return 'conciliacao'
}

/**
 * Cobrança de assinatura VIP: o pagamento confirmado ativa a assinatura a partir do dia do pagamento.
 * Pagamento depois do prazo ou de assinatura substituída vai para a conciliação (não ativa nada).
 */
function applyMembershipEvent(tx: Transaction, event: ProviderEvent, ctx: EventContext): WebhookOutcome {
  const c = ctx.charge!
  const m = ctx.membership
  const now = nowMs()
  const chargeRef = db().collection(C.charges).doc(c.id)
  const setCharge = (status: ChargeDoc['status'], extra: Partial<ChargeDoc> = {}) => {
    assertTransition('cobranca', c.status, status)
    tx.update(chargeRef, { status, updatedAt: now, ...extra })
  }
  const openCase = (reason: CaseReason, details: string) => {
    if (ctx.openCases.has(reason)) return
    tx.set(db().collection(C.cases).doc(lockId(c.id, reason)), { chargeId: c.id, bookingId: '', bookingCode: c.bookingCode, reason, details, status: 'aberto', createdAt: now, resolvedAt: null })
  }
  if (!m) return 'cobranca_desconhecida'
  const mRef = db().collection(MEMBERSHIPS).doc(m.id)
  if (event.type === 'refund.succeeded') return 'ignorado'
  if (event.data.amount_cents !== c.amount || event.data.currency !== c.currency) {
    if (c.status === 'pendente') setCharge('em_conciliacao')
    openCase('valor_divergente', `Evento ${event.id} informou ${event.data.amount_cents} ${event.data.currency}; assinatura ${c.bookingCode} cobrada em ${c.amount} ${c.currency}.`)
    return 'valor_divergente'
  }
  if (event.type === 'charge.failed' || event.type === 'charge.expired') {
    if (c.status !== 'pendente') return 'ja_processada'
    setCharge(event.type === 'charge.failed' ? 'recusada' : 'expirada')
    if (m.status === 'aguardando_pagamento') tx.update(mRef, { status: event.type === 'charge.failed' ? 'recusada' : 'expirada', updatedAt: now })
    return event.type === 'charge.failed' ? 'recusada' : 'expirada'
  }
  if (['paga', 'estorno_pendente', 'estornada', 'em_conciliacao'].includes(c.status)) return 'ja_processada'
  if (c.status === 'pendente' && m.status === 'aguardando_pagamento' && c.expiresAt > now) {
    const start = businessToday(new Date(now))
    setCharge('paga', { paidAt: now })
    tx.update(mRef, { status: 'ativa', startDate: start, endDate: vipEndDate(start, m.terms.months), activatedAt: now, updatedAt: now })
    return 'assinatura_ativada'
  }
  setCharge('em_conciliacao')
  openCase('pagamento_tardio', `Pagamento da assinatura ${c.bookingCode} confirmado com ela em "${m.status}". A assinatura não foi ativada; analisar estorno.`)
  return 'conciliacao'
}

/** Bloqueio pago vira alocação ativa (sem prazo). */
function activate(tx: Transaction, b: BookingDoc, locks: Map<string, AllocationDoc | undefined>, upgradeId: string | null) {
  return b.resources.map((r) => {
    if (r.upgradeId !== upgradeId || r.status !== 'bloqueada') return r
    if (locks.get(r.code)?.bookingId === b.id) {
      tx.update(db().collection(C.allocations).doc(lockId(r.code, b.date)), { status: 'ativa', expiresAt: null })
    }
    return { ...r, status: 'ativa' as const }
  })
}

function releaseUpgrade(tx: Transaction, upgrade: UpgradeDoc, b: BookingDoc, locks: Map<string, AllocationDoc | undefined>) {
  return failUpgradeTx(tx, upgrade, b, locks)
}

// ---------------------------------------------------------------------------
// Simulador (somente com DEMO_MODE=true). Gera eventos assinados e os entrega
// pelo mesmo caminho de verificação usado pelo endpoint de webhook.
// ---------------------------------------------------------------------------
export type SimulatedOutcome = 'aprovar' | 'recusar' | 'expirar' | 'reenviar' | 'valor_errado'

async function visibleCharge(user: SessionUser, chargeId: string): Promise<ChargeDoc> {
  const snap = await db().collection(C.charges).doc(chargeId).get()
  const c = snap.data() as ChargeDoc | undefined
  const staff = user.role !== 'cliente'
  if (!c || (c.customerId !== user.id && !staff)) throw new DomainError('NAO_ENCONTRADO', 'Cobrança não encontrada.')
  return c
}

const evt = (type: ProviderEvent['type'], c: ChargeDoc, amount = c.amount): string =>
  JSON.stringify({
    id: `sim_evt_${randomBytes(9).toString('base64url')}`,
    type,
    created: Math.floor(Date.now() / 1000),
    data: { charge_id: c.id, amount_cents: amount, currency: 'BRL' },
  } satisfies ProviderEvent)

export async function simulateProviderEvent(user: SessionUser, chargeId: string, action: SimulatedOutcome) {
  if (!isDemoMode()) throw new DomainError('SEM_PERMISSAO', 'Simulador disponível apenas no ambiente de demonstração.')
  const charge = await visibleCharge(user, chargeId)
  let raw: string
  if (action === 'reenviar') {
    const last = await db().collection(C.paymentEvents).where('chargeId', '==', chargeId).orderBy('receivedAt', 'desc').limit(1).get()
    if (last.empty) throw new DomainError('ESTADO_INVALIDO', 'Nenhum evento anterior para reenviar.')
    raw = last.docs[0]!.get('payload') as string
  } else {
    const type = action === 'aprovar' || action === 'valor_errado' ? 'charge.paid' : action === 'recusar' ? 'charge.failed' : 'charge.expired'
    raw = evt(type, charge, action === 'valor_errado' ? charge.amount - 100 : charge.amount)
  }
  return processWebhook(raw, signPayload(raw))
}

/** Demonstração: antecipa o vencimento do bloqueio para testar expiração e pagamento tardio sem esperar. */
export async function demoExpireHold(user: SessionUser, bookingId: string) {
  if (!isDemoMode()) throw new DomainError('SEM_PERMISSAO', 'Disponível apenas no ambiente de demonstração.')
  await db().runTransaction(async (tx) => {
    const ref = db().collection(C.bookings).doc(bookingId)
    const b = (await tx.get(ref)).data() as BookingDoc | undefined
    if (!b || b.customerId !== user.id || b.status !== 'aguardando_pagamento') {
      throw new DomainError('ESTADO_INVALIDO', 'Esta reserva não está em bloqueio.')
    }
    const pending = await tx.get(db().collection(C.charges).where('bookingId', '==', b.id).where('status', '==', 'pendente'))
    const now = nowMs() - 1
    tx.update(ref, { holdExpiresAt: now })
    for (const r of b.resources) tx.update(db().collection(C.allocations).doc(lockId(r.code, b.date)), { expiresAt: now })
    for (const c of pending.docs) tx.update(c.ref, { expiresAt: now })
    auditTx(tx, { actorId: user.id, actorRole: user.role, action: 'demo_expirar_bloqueio', entity: 'bookings', entityId: b.id })
  })
  await releaseExpiredHolds()
}

/**
 * Demonstração de pagamento tardio: o provedor confirma depois do fim do bloqueio.
 * A cobrança já está "expirada" localmente; o evento pago chega mesmo assim.
 */
export async function simulateLatePayment(user: SessionUser, chargeId: string) {
  if (!isDemoMode()) throw new DomainError('SEM_PERMISSAO', 'Disponível apenas no ambiente de demonstração.')
  const charge = await visibleCharge(user, chargeId)
  const raw = evt('charge.paid', charge)
  return processWebhook(raw, signPayload(raw))
}

/** Demonstração: o provedor confirma um estorno pendente. Restrito ao financeiro. */
export async function simulateRefundConfirmation(user: SessionUser, chargeId: string) {
  if (!isDemoMode()) throw new DomainError('SEM_PERMISSAO', 'Disponível apenas no ambiente de demonstração.')
  if (user.role !== 'financeiro' && user.role !== 'admin') throw new DomainError('SEM_PERMISSAO', 'Acesso restrito ao financeiro.')
  const charge = await visibleCharge(user, chargeId)
  const raw = evt('refund.succeeded', charge)
  return processWebhook(raw, signPayload(raw))
}
