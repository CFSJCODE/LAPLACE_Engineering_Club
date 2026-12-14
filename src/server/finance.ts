import 'server-only'
import { withTx, audit } from './db'
import type { SessionUser } from './auth/service'
import { requireStaff } from './operations'
import { DomainError } from '@/domain/errors'
import { isIsoDate } from '@/domain/dates'
import type { ChargeStatus, BookingStatus } from '@/domain/states'

const ctx = (u: SessionUser) => ({ kind: 'usuario' as const, userId: u.id, role: u.role })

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

/**
 * Faturado = diárias e upgrades confirmados (venda). Recebido = cobranças pagas (caixa).
 * A receber = cobranças pendentes de reservas vivas. Conciliação e estornos aparecem à parte.
 * Tudo vem das transações persistidas.
 */
export async function financeOverview(user: SessionUser, from: string, to: string, status?: string | null): Promise<FinanceOverview> {
  requireStaff(user, ['financeiro'])
  if (!isIsoDate(from) || !isIsoDate(to) || from > to) throw new DomainError('DATA_INVALIDA', 'Período inválido.')
  return withTx(ctx(user), async (tx) => {
    await tx.query('SELECT app.release_expired_holds()')
    const { rows } = await tx.query(
      `SELECT c.*, b.code AS booking_code, b.status AS booking_status, b.business_date, u.full_name,
              (SELECT json_agg(json_build_object('id', e.provider_event_id, 'type', e.event_type, 'outcome', e.outcome,
                                                 'receivedAt', e.received_at) ORDER BY e.received_at)
                 FROM payment_events e WHERE e.charge_id = c.id) AS events,
              (SELECT count(*) FROM reconciliation_cases r WHERE r.charge_id = c.id AND r.status = 'aberto')::int AS open_cases
         FROM charges c JOIN bookings b ON b.id = c.booking_id JOIN users u ON u.id = b.customer_id
        WHERE b.business_date BETWEEN $1 AND $2 AND ($3::text IS NULL OR c.status = $3)
        ORDER BY c.created_at DESC`,
      [from, to, status || null],
    )
    const charges: ChargeRow[] = rows.map((c) => ({
      id: c.id,
      providerChargeId: c.provider_charge_id,
      purpose: c.purpose,
      method: c.method,
      amount: c.amount_cents,
      status: c.status,
      createdAt: c.created_at.toISOString(),
      paidAt: c.paid_at ? c.paid_at.toISOString() : null,
      bookingId: c.booking_id,
      bookingCode: c.booking_code,
      bookingStatus: c.booking_status,
      businessDate: c.business_date,
      customerName: c.full_name,
      events: c.events ?? [],
      openCases: c.open_cases,
    }))
    const { rows: t } = await tx.query(
      `SELECT
         coalesce(sum(c.amount_cents) FILTER (WHERE c.status IN ('paga', 'estorno_pendente')
                                               AND b.status IN ('confirmada', 'em_uso', 'concluida')), 0)::int AS faturado,
         coalesce(sum(c.amount_cents) FILTER (WHERE c.status IN ('paga', 'estorno_pendente', 'em_conciliacao')), 0)::int AS recebido,
         coalesce(sum(c.amount_cents) FILTER (WHERE c.status = 'pendente' AND b.status IN ('aguardando_pagamento', 'confirmada', 'em_uso')), 0)::int AS a_receber,
         coalesce(sum(c.amount_cents) FILTER (WHERE c.status = 'em_conciliacao'), 0)::int AS em_conciliacao,
         coalesce(sum(c.amount_cents) FILTER (WHERE c.status = 'estorno_pendente'), 0)::int AS estornos_pendentes,
         coalesce(sum(c.amount_cents) FILTER (WHERE c.status = 'estornada'), 0)::int AS estornado
       FROM charges c JOIN bookings b ON b.id = c.booking_id
      WHERE b.business_date BETWEEN $1 AND $2`,
      [from, to],
    )
    const { rows: cs } = await tx.query(
      `SELECT r.*, b.code AS booking_code FROM reconciliation_cases r JOIN charges c ON c.id = r.charge_id
         JOIN bookings b ON b.id = c.booking_id
        ORDER BY r.status = 'resolvido', r.created_at DESC LIMIT 50`,
    )
    const tt = t[0]
    return {
      from,
      to,
      totals: {
        faturado: tt.faturado,
        recebido: tt.recebido,
        aReceber: tt.a_receber,
        emConciliacao: tt.em_conciliacao,
        estornosPendentes: tt.estornos_pendentes,
        estornado: tt.estornado,
      },
      charges,
      cases: cs.map((r) => ({
        id: r.id,
        chargeId: r.charge_id,
        bookingCode: r.booking_code,
        reason: r.reason,
        details: r.details,
        status: r.status,
        createdAt: r.created_at.toISOString(),
      })),
    }
  })
}

/** Conciliação de pagamento tardio: o financeiro decide pelo estorno (a vaga não volta). */
export async function refundReconciliation(user: SessionUser, caseId: string) {
  requireStaff(user, ['financeiro'])
  return withTx(ctx(user), async (tx) => {
    const { rows } = await tx.query(
      `SELECT r.*, c.amount_cents, c.status AS charge_status FROM reconciliation_cases r JOIN charges c ON c.id = r.charge_id
        WHERE r.id = $1 FOR UPDATE OF r, c`,
      [caseId],
    )
    const r = rows[0]
    if (!r) throw new DomainError('NAO_ENCONTRADO', 'Caso não encontrado.')
    if (r.status !== 'aberto' || r.charge_status !== 'em_conciliacao') throw new DomainError('ESTADO_INVALIDO', 'Caso já tratado.')
    await tx.query(`UPDATE charges SET status = 'estorno_pendente', updated_at = now() WHERE id = $1`, [r.charge_id])
    await tx.query(`INSERT INTO refunds (charge_id, amount_cents, reason) VALUES ($1, $2, $3)`, [
      r.charge_id,
      r.amount_cents,
      `Conciliação: ${r.reason}`,
    ])
    await audit(tx, { actorId: user.id, actorRole: user.role, action: 'estorno_solicitado', entity: 'reconciliation_cases', entityId: caseId })
  })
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
  await withTx(ctx(user), (tx) => audit(tx, { actorId: user.id, actorRole: user.role, action: 'exportacao_financeira', entity: 'charges', data: { from, to } }))
  return [header.join(';'), ...lines].join('\n')
}
