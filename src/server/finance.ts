import 'server-only'
import { db } from './firebase'
import { C, auditTx, audit, assertTransition } from './store'
import { nowMs } from './config'
import { releaseExpiredHolds } from './sweeper'
import type { SessionUser } from './auth/service'
import type { BookingDoc, ChargeDoc } from './model'
import { requireStaff } from './operations'
import { getPaymentProvider } from './payments/provider'
import { DomainError } from '@/domain/errors'
import { isIsoDate, daysBetween } from '@/domain/dates'
import { computeFinanceReport, type ReportCharge } from '@/domain/finance-report'
import { loadFinanceParams } from './admin'
import type { ChargeStatus, BookingStatus } from '@/domain/states'

export type ChargeRow = {
  id: string
  providerChargeId: string
  purpose: string
  method: string
  amount: number
  status: ChargeStatus
  createdAt: string
  paidAt: string | null
  bookingId: string
  bookingCode: string
  bookingStatus: BookingStatus
  businessDate: string
  customerName: string
  events: { id: string; type: string; outcome: string; receivedAt: string }[]
  openCases: number
}

export type FinanceOverview = {
  from: string
  to: string
  totals: { faturado: number; recebido: number; aReceber: number; emConciliacao: number; estornosPendentes: number; estornado: number }
  charges: ChargeRow[]
  cases: { id: string; chargeId: string; bookingCode: string; reason: string; details: string; status: string; createdAt: string }[]
}

const iso = (ms: number | null) => (ms ? new Date(ms).toISOString() : null)
const LIVE: BookingStatus[] = ['aguardando_pagamento', 'confirmada', 'em_uso']
const SOLD: BookingStatus[] = ['confirmada', 'em_uso', 'concluida']

/**
 * Faturado = diárias e upgrades confirmados (venda). Recebido = cobranças pagas (caixa).
 * A receber = cobranças pendentes de reservas vivas. Conciliação e estornos aparecem à parte.
 * Tudo vem das transações persistidas.
 */
export async function financeOverview(user: SessionUser, from: string, to: string, status?: string | null): Promise<FinanceOverview> {
  requireStaff(user, ['financeiro'])
  if (!isIsoDate(from) || !isIsoDate(to) || from > to) throw new DomainError('DATA_INVALIDA', 'Período inválido.')
  await releaseExpiredHolds()
  const [chargeSnap, caseSnap] = await Promise.all([
    db().collection(C.charges).where('businessDate', '>=', from).where('businessDate', '<=', to).get(),
    db().collection(C.cases).orderBy('createdAt', 'desc').limit(50).get(),
  ])
  const all = chargeSnap.docs.map((d) => d.data() as ChargeDoc)
  const bookingIds = [...new Set(all.map((c) => c.bookingId))]
  const bookings = new Map<string, BookingDoc>()
  for (let i = 0; i < bookingIds.length; i += 100) {
    const refs = bookingIds.slice(i, i + 100).map((id) => db().collection(C.bookings).doc(id))
    for (const s of await db().getAll(...refs)) if (s.exists) bookings.set(s.id, s.data() as BookingDoc)
  }
  const events = new Map<string, ChargeRow['events']>()
  if (all.length) {
    const ids = all.map((c) => c.id)
    for (let i = 0; i < ids.length; i += 30) {
      const ev = await db().collection(C.paymentEvents).where('chargeId', 'in', ids.slice(i, i + 30)).get()
      for (const e of ev.docs) {
        const list = events.get(e.get('chargeId')) ?? []
        list.push({ id: e.get('eventId'), type: e.get('type'), outcome: e.get('outcome'), receivedAt: new Date(e.get('receivedAt') as number).toISOString() })
        events.set(e.get('chargeId'), list)
      }
    }
  }
  const cases = caseSnap.docs.map((d) => ({ id: d.id, ...(d.data() as { chargeId: string; bookingCode: string; reason: string; details: string; status: string; createdAt: number }) }))
  const openByCharge = new Map<string, number>()
  for (const c of cases) if (c.status === 'aberto') openByCharge.set(c.chargeId, (openByCharge.get(c.chargeId) ?? 0) + 1)

  const totals = { faturado: 0, recebido: 0, aReceber: 0, emConciliacao: 0, estornosPendentes: 0, estornado: 0 }
  for (const c of all) {
    const bs = bookings.get(c.bookingId)?.status
    if (['paga', 'estorno_pendente'].includes(c.status) && bs && SOLD.includes(bs)) totals.faturado += c.amount
    if (['paga', 'estorno_pendente', 'em_conciliacao'].includes(c.status)) totals.recebido += c.amount
    if (c.status === 'pendente' && bs && LIVE.includes(bs)) totals.aReceber += c.amount
    if (c.status === 'em_conciliacao') totals.emConciliacao += c.amount
    if (c.status === 'estorno_pendente') totals.estornosPendentes += c.amount
    if (c.status === 'estornada') totals.estornado += c.amount
  }

  const charges: ChargeRow[] = all
    .filter((c) => !status || c.status === status)
    .sort((a, z) => z.createdAt - a.createdAt)
    .map((c) => ({
      id: c.id,
      providerChargeId: c.id,
      purpose: c.purpose,
      method: c.method,
      amount: c.amount,
      status: c.status,
      createdAt: new Date(c.createdAt).toISOString(),
      paidAt: iso(c.paidAt),
      bookingId: c.bookingId,
      bookingCode: c.bookingCode,
      bookingStatus: bookings.get(c.bookingId)?.status ?? 'expirada',
      businessDate: c.businessDate,
      customerName: c.customerName,
      events: (events.get(c.id) ?? []).sort((a, z) => a.receivedAt.localeCompare(z.receivedAt)),
      openCases: openByCharge.get(c.id) ?? 0,
    }))

  return {
    from,
    to,
    totals,
    charges,
    cases: cases
      .sort((a, z) => Number(a.status === 'resolvido') - Number(z.status === 'resolvido') || z.createdAt - a.createdAt)
      .map((r) => ({ id: r.id, chargeId: r.chargeId, bookingCode: r.bookingCode, reason: r.reason, details: r.details, status: r.status, createdAt: new Date(r.createdAt).toISOString() })),
  }
}

/** Conciliação de pagamento tardio: o financeiro decide pelo estorno (a vaga não volta). */
export async function refundReconciliation(user: SessionUser, caseId: string) {
  requireStaff(user, ['financeiro'])
  const charge = await db().runTransaction(async (tx) => {
    const ref = db().collection(C.cases).doc(caseId)
    const r = (await tx.get(ref)).data()
    if (!r) throw new DomainError('NAO_ENCONTRADO', 'Caso não encontrado.')
    const cRef = db().collection(C.charges).doc(r.chargeId as string)
    const c = (await tx.get(cRef)).data() as ChargeDoc
    if (r.status !== 'aberto' || c.status !== 'em_conciliacao') throw new DomainError('ESTADO_INVALIDO', 'Caso já tratado.')
    assertTransition('cobranca', c.status, 'estorno_pendente')
    tx.update(cRef, { status: 'estorno_pendente', updatedAt: nowMs() })
    tx.set(db().collection(C.refunds).doc(), {
      chargeId: c.id,
      bookingId: c.bookingId,
      amount: c.amount,
      reason: `Conciliação: ${r.reason}`,
      status: 'pendente',
      createdAt: nowMs(),
      confirmedAt: null,
    })
    auditTx(tx, { actorId: user.id, actorRole: user.role, action: 'estorno_solicitado', entity: 'reconciliationCases', entityId: caseId })
    return c
  })
  await getPaymentProvider().requestRefund({ providerChargeId: charge.id, amountCents: charge.amount })
}

function csvCell(v: unknown): string {
  const s = String(v ?? '')
  // Neutraliza fórmulas ao abrir em planilhas.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s
  return /[";\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export async function exportChargesCsv(user: SessionUser, from: string, to: string): Promise<string> {
  const data = await financeOverview(user, from, to)
  const header = ['cobranca', 'id_provedor', 'reserva', 'data_reserva', 'cliente', 'finalidade', 'metodo', 'valor_centavos', 'situacao', 'criada_em', 'paga_em']
  const lines = data.charges.map((c) =>
    [c.id, c.providerChargeId, c.bookingCode, c.businessDate, c.customerName, c.purpose, c.method, c.amount, c.status, c.createdAt, c.paidAt ?? '']
      .map(csvCell)
      .join(';'),
  )
  await audit({ actorId: user.id, actorRole: user.role, action: 'exportacao_financeira', entity: 'charges', data: { from, to } })
  return [header.join(';'), ...lines].join('\n')
}

/** Relatório de faturamento e margem por competência (data de uso), com os parâmetros de custo vigentes. */
export async function financeReport(user: SessionUser, from: string, to: string) {
  requireStaff(user, ['financeiro'])
  if (!isIsoDate(from) || !isIsoDate(to) || from > to) throw new DomainError('DATA_INVALIDA', 'Período inválido.')
  if (daysBetween(from, to) > 366) throw new DomainError('DATA_INVALIDA', 'Escolha um período de até um ano.')
  await releaseExpiredHolds()
  const [chargeSnap, params] = await Promise.all([
    db().collection(C.charges).where('businessDate', '>=', from).where('businessDate', '<=', to).get(),
    loadFinanceParams(),
  ])
  const all = chargeSnap.docs.map((d) => d.data() as ChargeDoc)
  const ids = [...new Set(all.map((c) => c.bookingId))]
  const bookings = new Map<string, BookingDoc>()
  for (let i = 0; i < ids.length; i += 100) {
    const refs = ids.slice(i, i + 100).map((id) => db().collection(C.bookings).doc(id))
    for (const s of await db().getAll(...refs)) if (s.exists) bookings.set(s.id, s.data() as BookingDoc)
  }
  const rows: ReportCharge[] = all.flatMap((c) => {
    const b = bookings.get(c.bookingId)
    if (!b) return []
    return [{
      amount: c.amount,
      method: c.method,
      purpose: c.purpose,
      paid: c.status === 'paga' || c.status === 'estorno_pendente',
      refunded: c.status === 'estornada',
      sold: SOLD.includes(b.status),
      bookingId: b.id,
      plan: b.plan,
      businessDate: c.businessDate,
    }]
  })
  return { report: computeFinanceReport(rows, from, to, params), params }
}
