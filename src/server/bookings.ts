import 'server-only'
import type { Firestore } from 'firebase-admin/firestore'
import { db } from './firebase'
import { C, lockId, isLive, auditTx, assertTransition, type AllocationDoc } from './store'
import { loadSettings, nowMs } from './config'
import { currentPriceVersion, planRequirements, type ResourceDoc, type MaintenanceDoc } from './catalog'
import { releaseExpiredHolds, readLocks, releaseLocks } from './sweeper'
import type { SessionUser } from './auth/service'
import type { BookingDoc, ChargeDoc, BookingResource } from './model'
import { checkBookableDate, localParts, zonedInstant } from '@/domain/dates'
import { DomainError } from '@/domain/errors'
import { type PlanCode, PLAN_TIER, PLAN_LABEL, isPlanCode } from '@/domain/plans'
import type { BookingStatus, ChargeStatus, VisitStatus } from '@/domain/states'
import { getPaymentProvider } from './payments/provider'
import { activeMembership, creditsUsedTx } from './memberships'
import { vipCycle, vipQuote } from '@/domain/membership'

export type HoldInput = { stationId: string; date: string; plan: PlanCode; policyAccepted: boolean; requestKey?: string; /** VIP: false para pagar com desconto e guardar o crédito. */ useCredit?: boolean }

const LIVE_BOOKING: BookingStatus[] = ['aguardando_pagamento', 'confirmada', 'em_uso']
export const isStaff = (u: SessionUser) => u.role === 'operacao' || u.role === 'admin' || u.role === 'financeiro'

/**
 * Cria o bloqueio inicial: estação + instrumentos exclusivos numa única transação do Firestore.
 * Cada recurso tem um documento de trava por dia (`allocations/{recurso}__{data}`). A transação lê
 * todas as travas candidatas e só grava se continuarem livres; se outra sessão gravar antes,
 * o Firestore refaz a tentativa, que então encontra o recurso ocupado. Nada é gravado pela metade.
 */
export async function createHold(user: SessionUser, input: HoldInput, store?: Firestore): Promise<{ bookingId: string; reused: boolean }> {
  if (!user.emailVerified) throw new DomainError('EMAIL_NAO_VERIFICADO', 'Confirme seu e-mail para concluir a reserva.')
  if (!isPlanCode(input.plan)) throw new DomainError('ENTRADA_INVALIDA', 'Plano inválido.')
  if (!input.policyAccepted) {
    throw new DomainError('ENTRADA_INVALIDA', 'Aceite a política de cancelamento para continuar.', { field: 'policy' })
  }
  if (input.requestKey && !/^[A-Za-z0-9_-]{8,80}$/.test(input.requestKey)) throw new DomainError('ENTRADA_INVALIDA', 'Chave de envio inválida.')
  const fs = store ?? db()

  await releaseExpiredHolds()
  const settings = await loadSettings()
  // VIP: agenda aberta por mais tempo enquanto a assinatura vale; desconto e crédito só nas datas cobertas.
  const vipToday = await activeMembership(user.id)
  const horizonDays = vipToday ? Math.max(settings.horizonDays, vipToday.terms.horizonDays) : settings.horizonDays
  const dateCheck = checkBookableDate(input.date, new Date(nowMs()), { ...settings, horizonDays })
  if (!dateCheck.ok) throw new DomainError('DATA_INVALIDA', dateCheck.message)
  const [version, reqs, policySnap] = await Promise.all([
    currentPriceVersion(),
    planRequirements(),
    fs.collection(C.policies).where('validFrom', '<=', nowMs()).orderBy('validFrom', 'desc').limit(1).get(),
  ])
  const policyDoc = policySnap.docs[0]
  if (!policyDoc) throw new Error('Política de cancelamento vigente ausente.')
  const tablePrice = version.prices[input.plan]
  const needs = reqs.get(input.plan) ?? []
  const vip = vipToday && vipToday.startDate && vipToday.endDate && input.date < vipToday.endDate ? vipToday : null
  const cycle = vip ? vipCycle(vip.startDate!, input.date) : null

  return fs.runTransaction(async (tx) => {
    // ---- leituras ----
    const keyRef = input.requestKey ? fs.collection(C.requestKeys).doc(lockId(user.id, input.requestKey)) : null
    if (keyRef) {
      const k = await tx.get(keyRef)
      if (k.exists) return { bookingId: k.get('bookingId') as string, reused: true }
    }
    const stationSnap = await tx.get(fs.collection(C.resources).doc(input.stationId))
    const station = stationSnap.data() as ResourceDoc | undefined
    if (!station || !station.active || !station.isStation) throw new DomainError('NAO_ENCONTRADO', 'Estação não encontrada.')
    if (PLAN_TIER[input.plan] > (station.maxTier ?? 0)) {
      throw new DomainError('PLANO_INCOMPATIVEL', `A estação ${station.code} não comporta a diária ${PLAN_LABEL[input.plan]}.`)
    }
    const needTypes = needs.map((n) => n.type)
    const [instrSnap, maintSnap] = await Promise.all([
      needTypes.length ? tx.get(fs.collection(C.resources).where('type', 'in', needTypes)) : Promise.resolve(null),
      tx.get(fs.collection(C.maintenance).where('closedAt', '==', null)),
    ])
    const inMaintenance = new Set(
      maintSnap.docs.map((d) => d.data() as MaintenanceDoc).filter((m) => m.startsOn <= input.date && input.date <= m.endsOn).map((m) => m.resourceCode),
    )
    if (inMaintenance.has(station.code)) throw new DomainError('RECURSO_EM_MANUTENCAO', `A estação ${station.code} está em manutenção nessa data.`)
    const instruments = (instrSnap?.docs.map((d) => d.data() as ResourceDoc) ?? [])
      .filter((r) => r.active && !inMaintenance.has(r.code))
      .sort((a, b) => a.code.localeCompare(b.code))

    const codes = [station.code, ...instruments.map((r) => r.code)]
    const lockRefs = codes.map((c) => fs.collection(C.allocations).doc(lockId(c, input.date)))
    const lockSnaps = await tx.getAll(...lockRefs)
    const now = nowMs()
    const busy = new Set(codes.filter((_, i) => isLive(lockSnaps[i]!.data() as AllocationDoc | undefined, now)))

    const dayRef = fs.collection(C.customerDays).doc(lockId(user.id, input.date))
    const daySnap = await tx.get(dayRef)
    if (daySnap.exists) {
      const other = (await tx.get(fs.collection(C.bookings).doc(daySnap.get('bookingId')))).data() as BookingDoc | undefined
      const alive = other && LIVE_BOOKING.includes(other.status) && (other.status !== 'aguardando_pagamento' || other.holdExpiresAt > now)
      if (alive) throw new DomainError('INDISPONIVEL', 'Você já tem uma reserva ativa nesta data. Uma diária cobre uma pessoa.', { resource: 'cliente' })
    }
    const counterRef = fs.collection(C.counters).doc('bookings')
    const counter = ((await tx.get(counterRef)).get('next') as number | undefined) ?? 1001
    const creditsUsed = vip && cycle !== null ? await creditsUsedTx(tx, vip.id, cycle) : 0
    const quote = vip ? vipQuote(version.prices, input.plan, vip.terms, input.useCredit === false ? 0 : vip.terms.creditsPerCycle - creditsUsed) : null
    const price = quote ? quote.amount : tablePrice
    /** Crédito que cobre a diária inteira: a reserva já nasce confirmada, sem cobrança. */
    const paidByCredit = quote !== null && quote.usesCredit && quote.amount === 0

    // ---- decisão ----
    if (busy.has(station.code)) {
      throw new DomainError('INDISPONIVEL', `A estação ${station.code} acabou de ser reservada por outra pessoa.`, { resource: 'estacao' })
    }
    const chosen: ResourceDoc[] = [station]
    for (const need of needs) {
      const free = instruments.filter((r) => r.type === need.type && !busy.has(r.code)).slice(0, need.quantity)
      if (free.length < need.quantity) {
        const label = need.type === 'osciloscopio' ? 'O último osciloscópio' : need.type === 'microscopio' ? 'O microscópio' : 'Um instrumento'
        throw new DomainError('INDISPONIVEL', `${label} disponível nessa data acabou de ser reservado.`, { resource: need.type })
      }
      chosen.push(...free)
    }

    // ---- escritas ----
    const ref = fs.collection(C.bookings).doc()
    const holdExpiresAt = now + settings.holdMinutes * 60_000
    const code = `LAP-${counter}`
    const pol = policyDoc.data()
    const booking: BookingDoc = {
      id: ref.id,
      code,
      customerId: user.id,
      customerName: user.fullName,
      customerEmail: user.email,
      stationCode: station.code,
      stationName: station.name,
      stationMaxTier: station.maxTier ?? 0,
      date: input.date,
      plan: input.plan,
      originalPlan: input.plan,
      priceVersionId: version.id,
      priceVersionLabel: version.label,
      baseAmount: price,
      vipMembershipId: vip?.id ?? null,
      vipCycle: cycle,
      vipCreditValue: quote?.usesCredit ? quote.creditValue : 0,
      status: paidByCredit ? 'confirmada' : 'aguardando_pagamento',
      holdExpiresAt: paidByCredit ? now : holdExpiresAt,
      createdAt: now,
      updatedAt: now,
      confirmedAt: paidByCredit ? now : null,
      cancelledAt: null,
      cancelReason: null,
      maintenanceAlert: false,
      policy: { id: policyDoc.id, version: pol.version, summary: pol.summary, fullRefundHoursBefore: pol.fullRefundHoursBefore },
      policyAcceptedAt: now,
      requestKey: input.requestKey ?? null,
      resources: chosen.map((r) => ({ code: r.code, name: r.name, type: r.type, status: paidByCredit ? 'ativa' : 'bloqueada', upgradeId: null })),
      visit: paidByCredit
        ? { status: 'agendada', equipmentCheckedAt: null, equipmentCheckedBy: null, checkedInAt: null, checkedInBy: null, checkedOutAt: null, checkedOutBy: null, notes: null }
        : null,
    }
    tx.set(counterRef, { next: counter + 1 }, { merge: true })
    tx.create(ref, booking)
    for (const r of chosen) {
      const lock: AllocationDoc = {
        resourceCode: r.code,
        resourceType: r.type,
        date: input.date,
        bookingId: ref.id,
        upgradeId: null,
        status: paidByCredit ? 'ativa' : 'bloqueada',
        expiresAt: paidByCredit ? null : holdExpiresAt,
      }
      tx.set(fs.collection(C.allocations).doc(lockId(r.code, input.date)), lock)
    }
    tx.set(dayRef, { bookingId: ref.id, customerId: user.id, date: input.date })
    if (keyRef) tx.create(keyRef, { bookingId: ref.id, createdAt: now })
    auditTx(tx, {
      actorId: user.id,
      actorRole: user.role,
      action: paidByCredit ? 'reserva_credito_vip' : 'bloqueio_criado',
      entity: 'bookings',
      entityId: ref.id,
      data: { code, date: input.date, plan: input.plan, resources: chosen.map((c) => c.code), price, tablePrice, vip: vip?.code ?? null },
    })
    return { bookingId: ref.id, reused: false }
  })
}

export type BookingDetail = {
  id: string
  code: string
  customerId: string
  customerName: string
  customerEmail: string
  stationCode: string
  stationName: string
  date: string
  plan: PlanCode
  originalPlan: PlanCode
  baseAmount: number
  vipCreditValue: number
  status: BookingStatus
  holdExpiresAt: string
  createdAt: string
  confirmedAt: string | null
  cancelledAt: string | null
  cancelReason: string | null
  maintenanceAlert: boolean
  priceVersionLabel: string
  policy: { version: string; summary: string; fullRefundHoursBefore: number }
  resources: { code: string; name: string; type: string; status: string }[]
  charges: {
    id: string
    purpose: string
    method: string
    amount: number
    status: ChargeStatus
    providerChargeId: string
    createdAt: string
    paidAt: string | null
    expiresAt: string
  }[]
  refunds: { amount: number; status: string; reason: string; createdAt: string }[]
  visit: { status: VisitStatus; checkedInAt: string | null; checkedOutAt: string | null; equipmentCheckedAt: string | null } | null
  alerts: { message: string; createdAt: string }[]
  serverNow: string
}

const iso = (ms: number | null | undefined) => (ms ? new Date(ms).toISOString() : null)
export const isBookingId = (id: string) => /^[A-Za-z0-9]{12,40}$/.test(id)

/** Lê uma reserva para quem pode vê-la: o próprio cliente ou a equipe. Para os demais, não existe. */
export async function getBooking(user: SessionUser, bookingId: string): Promise<BookingDetail | null> {
  if (!isBookingId(bookingId)) return null
  await releaseExpiredHolds()
  const snap = await db().collection(C.bookings).doc(bookingId).get()
  const b = snap.data() as BookingDoc | undefined
  if (!b || (b.customerId !== user.id && !isStaff(user))) return null
  return readBooking(b)
}

export async function readBooking(b: BookingDoc): Promise<BookingDetail> {
  const [ch, al] = await Promise.all([
    db().collection(C.charges).where('bookingId', '==', b.id).get(),
    db().collection(C.alerts).where('bookingId', '==', b.id).where('resolvedAt', '==', null).get(),
  ])
  const charges = ch.docs.map((d) => d.data() as ChargeDoc).sort((a, z) => a.createdAt - z.createdAt)
  const refundsSnap = charges.length
    ? await db().collection(C.refunds).where('chargeId', 'in', charges.map((c) => c.id).slice(0, 30)).get()
    : null
  const order = { ativa: 0, bloqueada: 1, liberada: 2 } as const
  return {
    id: b.id,
    code: b.code,
    customerId: b.customerId,
    customerName: b.customerName,
    customerEmail: b.customerEmail,
    stationCode: b.stationCode,
    stationName: b.stationName,
    date: b.date,
    plan: b.plan,
    originalPlan: b.originalPlan,
    baseAmount: b.baseAmount,
    vipCreditValue: b.vipCreditValue ?? 0,
    status: b.status,
    holdExpiresAt: new Date(b.holdExpiresAt).toISOString(),
    createdAt: new Date(b.createdAt).toISOString(),
    confirmedAt: iso(b.confirmedAt),
    cancelledAt: iso(b.cancelledAt),
    cancelReason: b.cancelReason,
    maintenanceAlert: b.maintenanceAlert,
    priceVersionLabel: b.priceVersionLabel,
    policy: { version: b.policy.version, summary: b.policy.summary, fullRefundHoursBefore: b.policy.fullRefundHoursBefore },
    resources: [...b.resources]
      .sort((a, z) => order[a.status] - order[z.status] || a.code.localeCompare(z.code))
      .map((r: BookingResource) => ({ code: r.code, name: r.name, type: r.type, status: r.status })),
    charges: charges.map((c) => ({
      id: c.id,
      purpose: c.purpose,
      method: c.method,
      amount: c.amount,
      status: c.status,
      providerChargeId: c.id,
      createdAt: new Date(c.createdAt).toISOString(),
      paidAt: iso(c.paidAt),
      expiresAt: new Date(c.expiresAt).toISOString(),
    })),
    refunds: (refundsSnap?.docs ?? []).map((d) => ({
      amount: d.get('amount') as number,
      status: d.get('status') as string,
      reason: d.get('reason') as string,
      createdAt: new Date(d.get('createdAt') as number).toISOString(),
    })),
    visit: b.visit
      ? {
          status: b.visit.status,
          checkedInAt: iso(b.visit.checkedInAt),
          checkedOutAt: iso(b.visit.checkedOutAt),
          equipmentCheckedAt: iso(b.visit.equipmentCheckedAt),
        }
      : null,
    alerts: al.docs.map((d) => ({ message: d.get('message') as string, createdAt: new Date(d.get('createdAt') as number).toISOString() })),
    serverNow: new Date(nowMs()).toISOString(),
  }
}

export type BookingSummary = {
  id: string
  code: string
  date: string
  plan: PlanCode
  stationCode: string
  status: BookingStatus
  amount: number
  holdExpiresAt: string
  maintenanceAlert: boolean
}

export async function listMyBookings(user: SessionUser): Promise<BookingSummary[]> {
  await releaseExpiredHolds()
  const [bookings, upgrades] = await Promise.all([
    db().collection(C.bookings).where('customerId', '==', user.id).get(),
    db().collection(C.upgrades).where('customerId', '==', user.id).where('status', '==', 'aplicado').get(),
  ])
  const extra = new Map<string, number>()
  for (const u of upgrades.docs) extra.set(u.get('bookingId'), (extra.get(u.get('bookingId')) ?? 0) + (u.get('additional') as number))
  return bookings.docs
    .map((d) => d.data() as BookingDoc)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
    .map((b) => ({
      id: b.id,
      code: b.code,
      date: b.date,
      plan: b.plan,
      stationCode: b.stationCode,
      status: b.status,
      amount: b.baseAmount + (extra.get(b.id) ?? 0),
      holdExpiresAt: new Date(b.holdExpiresAt).toISOString(),
      maintenanceAlert: b.maintenanceAlert,
    }))
}

/**
 * Cancelamento: registra o motivo, libera a agenda e, se a política aceita prever,
 * abre o estorno e acompanha até a confirmação do provedor.
 */
export async function cancelBooking(user: SessionUser, bookingId: string, reason: string) {
  const clean = reason.trim().slice(0, 300)
  if (clean.length < 3) throw new DomainError('ENTRADA_INVALIDA', 'Informe o motivo do cancelamento.', { field: 'reason' })
  if (!isBookingId(bookingId)) throw new DomainError('NAO_ENCONTRADO', 'Reserva não encontrada.')
  await releaseExpiredHolds()
  const settings = await loadSettings()
  const staffCanCancel = user.role === 'operacao' || user.role === 'admin'

  const result = await db().runTransaction(async (tx) => {
    const ref = db().collection(C.bookings).doc(bookingId)
    const b = (await tx.get(ref)).data() as BookingDoc | undefined
    if (!b || (b.customerId !== user.id && !staffCanCancel)) throw new DomainError('NAO_ENCONTRADO', 'Reserva não encontrada.')
    if (!['aguardando_pagamento', 'confirmada'].includes(b.status)) throw new DomainError('ESTADO_INVALIDO', 'Esta reserva não pode mais ser cancelada.')
    const charges = (await tx.get(db().collection(C.charges).where('bookingId', '==', b.id))).docs.map((d) => d.data() as ChargeDoc)
    const locks = await readLocks(tx, b)
    const dayRef = db().collection(C.customerDays).doc(lockId(b.customerId, b.date))
    const day = await tx.get(dayRef)
    const now = nowMs()

    let refund: { amount: number; charges: { id: string; amount: number }[] } | null = null
    let visit = b.visit
    if (b.status === 'confirmada') {
      const start = zonedInstant(b.date, settings.opensAt, settings.timezone)
      const hoursBefore = (start - now) / 3_600_000
      if (hoursBefore >= b.policy.fullRefundHoursBefore) {
        const paid = charges.filter((c) => c.status === 'paga')
        for (const c of paid) {
          assertTransition('cobranca', c.status, 'estorno_pendente')
          tx.update(db().collection(C.charges).doc(c.id), { status: 'estorno_pendente', updatedAt: now })
          tx.set(db().collection(C.refunds).doc(), {
            chargeId: c.id,
            bookingId: b.id,
            amount: c.amount,
            reason: `Cancelamento dentro da política (${clean})`,
            status: 'pendente',
            createdAt: now,
            confirmedAt: null,
          })
        }
        refund = { amount: paid.reduce((s, c) => s + c.amount, 0), charges: paid.map((c) => ({ id: c.id, amount: c.amount })) }
      }
      if (visit && visit.status === 'agendada') {
        assertTransition('visita', visit.status, 'nao_realizada')
        visit = { ...visit, status: 'nao_realizada' }
      }
    }
    // Cobranças ainda pendentes deixam de valer; um pagamento posterior vai para conciliação.
    for (const c of charges.filter((x) => x.status === 'pendente')) {
      tx.update(db().collection(C.charges).doc(c.id), { status: 'expirada', updatedAt: now })
    }
    assertTransition('reserva', b.status, 'cancelada')
    tx.update(ref, {
      status: 'cancelada',
      cancelledAt: now,
      cancelReason: clean,
      updatedAt: now,
      visit,
      resources: releaseLocks(tx, b, locks),
    })
    if (day.exists && day.get('bookingId') === b.id) tx.delete(dayRef)
    auditTx(tx, {
      actorId: user.id,
      actorRole: user.role,
      action: 'reserva_cancelada',
      entity: 'bookings',
      entityId: b.id,
      data: { reason: clean, previous: b.status, refund: refund ? refund.amount : null },
    })
    return refund
  })

  // O pedido de estorno ao provedor vai depois da gravação: a transação pode ser repetida.
  if (result) for (const c of result.charges) await getPaymentProvider().requestRefund({ providerChargeId: c.id, amountCents: c.amount })
  return { refund: result ? { amount: result.amount } : null }
}

export function businessDateTimeLabel(isoInstant: string, tz = 'America/Sao_Paulo') {
  const p = localParts(new Date(isoInstant), tz)
  return `${p.date} ${p.time}`
}
