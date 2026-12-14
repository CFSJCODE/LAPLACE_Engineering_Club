import 'server-only'
import type pg from 'pg'
import { withTx, audit, pgCode, UNIQUE_VIOLATION, type Tx } from './db'
import { loadSettings, dbNow } from './config'
import { currentPrices, planRequirements } from './catalog'
import type { SessionUser } from './auth/service'
import { checkBookableDate, localParts } from '@/domain/dates'
import { DomainError } from '@/domain/errors'
import { type PlanCode, PLAN_TIER, PLAN_LABEL, isPlanCode } from '@/domain/plans'
import type { BookingStatus, ChargeStatus, VisitStatus } from '@/domain/states'
import { getPaymentProvider } from './payments/provider'

export type HoldInput = { stationId: string; date: string; plan: PlanCode; policyAccepted: boolean; requestKey?: string }

/**
 * Cria o bloqueio inicial: estação + instrumentos exclusivos numa única transação.
 * - Expira bloqueios vencidos antes de olhar a agenda.
 * - Trava as linhas dos recursos candidatos em ordem crescente de id (ordem global consistente).
 * - Insere as alocações; o índice único parcial é a garantia final contra dupla alocação.
 * Qualquer falta desfaz a operação inteira (ROLLBACK).
 */
export async function createHold(user: SessionUser, input: HoldInput, dbPool?: pg.Pool): Promise<{ bookingId: string; reused: boolean }> {
  if (!user.emailVerified) throw new DomainError('EMAIL_NAO_VERIFICADO', 'Confirme seu e-mail para concluir a reserva.')
  if (!isPlanCode(input.plan)) throw new DomainError('ENTRADA_INVALIDA', 'Plano inválido.')
  if (!input.policyAccepted) {
    throw new DomainError('ENTRADA_INVALIDA', 'Aceite a política de cancelamento para continuar.', { field: 'policy' })
  }

  try {
    return await withTx({ kind: 'sistema', actorId: user.id }, async (tx) => {
      if (input.requestKey) {
        const { rows } = await tx.query(
          `SELECT id FROM bookings WHERE customer_id = $1 AND request_key = $2`,
          [user.id, input.requestKey],
        )
        if (rows[0]) return { bookingId: rows[0].id as string, reused: true }
      }

      await tx.query('SELECT app.release_expired_holds()')
      const settings = await loadSettings(tx)
      const now = await dbNow(tx)
      const dateCheck = checkBookableDate(input.date, now, settings)
      if (!dateCheck.ok) throw new DomainError('DATA_INVALIDA', dateCheck.message)

      const prices = await currentPrices(tx)
      const price = prices.plans.find((p) => p.code === input.plan)!.price

      const { rows: st } = await tx.query(
        `SELECT r.id, r.code, r.max_plan_tier FROM resources r JOIN resource_types t ON t.code = r.type_code
          WHERE r.id = $1 AND r.active AND t.is_station`,
        [input.stationId],
      )
      const station = st[0]
      if (!station) throw new DomainError('NAO_ENCONTRADO', 'Estação não encontrada.')
      if (PLAN_TIER[input.plan] > station.max_plan_tier) {
        throw new DomainError('PLANO_INCOMPATIVEL', `A estação ${station.code} não comporta a diária ${PLAN_LABEL[input.plan]}.`)
      }

      const needs = (await planRequirements(tx)).get(input.plan) ?? []
      const needTypes = needs.map((n) => n.type)

      // Candidatos: estação + todos os instrumentos ativos dos tipos exigidos, fora de manutenção na data.
      const { rows: candidates } = await tx.query(
        `SELECT r.id, r.code, r.type_code FROM resources r
          WHERE r.active AND (r.id = $1 OR r.type_code = ANY($2::text[]))
            AND NOT EXISTS (SELECT 1 FROM maintenance_windows mw WHERE mw.resource_id = r.id AND mw.closed_at IS NULL
                             AND $3::date BETWEEN mw.starts_on AND mw.ends_on)`,
        [station.id, needTypes, input.date],
      )
      if (!candidates.some((c) => c.id === station.id)) {
        throw new DomainError('RECURSO_EM_MANUTENCAO', `A estação ${station.code} está em manutenção nessa data.`)
      }

      // Ordem de aquisição consistente: por id crescente. Evita impasse entre sessões concorrentes.
      const lockIds = candidates.map((c) => c.id as string).sort()
      await tx.query('SELECT id FROM resources WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE', [lockIds])

      const { rows: busy } = await tx.query(
        `SELECT resource_id FROM allocations WHERE resource_id = ANY($1::uuid[]) AND business_date = $2
            AND status IN ('bloqueada', 'ativa')`,
        [lockIds, input.date],
      )
      const busySet = new Set(busy.map((b) => b.resource_id as string))
      if (busySet.has(station.id)) {
        throw new DomainError('INDISPONIVEL', `A estação ${station.code} acabou de ser reservada por outra pessoa.`, { resource: 'estacao' })
      }

      const chosen: { id: string; code: string }[] = [{ id: station.id, code: station.code }]
      for (const need of needs) {
        const free = candidates
          .filter((c) => c.type_code === need.type && !busySet.has(c.id))
          .sort((a, b) => a.code.localeCompare(b.code))
          .slice(0, need.quantity)
        if (free.length < need.quantity) {
          const label = need.type === 'osciloscopio' ? 'O último osciloscópio' : need.type === 'microscopio' ? 'O microscópio' : 'Um instrumento'
          throw new DomainError('INDISPONIVEL', `${label} disponível nessa data acabou de ser reservado.`, { resource: need.type })
        }
        chosen.push(...free.map((f) => ({ id: f.id, code: f.code })))
      }

      const { rows: pol } = await tx.query(
        'SELECT id FROM cancellation_policies WHERE valid_from <= now() ORDER BY valid_from DESC LIMIT 1',
      )
      if (!pol[0]) throw new Error('Política de cancelamento vigente ausente.')

      const { rows: bk } = await tx.query(
        `INSERT INTO bookings (customer_id, station_id, business_date, plan_code, original_plan_code, price_version_id,
                               base_amount_cents, hold_expires_at, policy_id, policy_accepted_at, request_key)
         VALUES ($1, $2, $3, $4, $4, $5, $6, now() + make_interval(mins => $7), $8, now(), $9)
         RETURNING id, code, hold_expires_at`,
        [user.id, station.id, input.date, input.plan, prices.versionId, price, settings.holdMinutes, pol[0].id, input.requestKey ?? null],
      )
      const booking = bk[0]

      for (const r of [...chosen].sort((a, b) => (a.id < b.id ? -1 : 1))) {
        await tx.query(
          `INSERT INTO allocations (booking_id, resource_id, business_date, status, expires_at)
           VALUES ($1, $2, $3, 'bloqueada', $4)`,
          [booking.id, r.id, input.date, booking.hold_expires_at],
        )
      }
      await audit(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: 'bloqueio_criado',
        entity: 'bookings',
        entityId: booking.id,
        data: { code: booking.code, date: input.date, plan: input.plan, resources: chosen.map((c) => c.code), price },
      })
      return { bookingId: booking.id as string, reused: false }
    }, dbPool)
  } catch (err) {
    if (pgCode(err) === UNIQUE_VIOLATION) {
      const detail = String((err as { constraint?: string }).constraint ?? '')
      if (detail === 'bookings_one_live_per_customer_day') {
        throw new DomainError('INDISPONIVEL', 'Você já tem uma reserva ativa nesta data. Uma diária cobre uma pessoa.', { resource: 'cliente' })
      }
      throw new DomainError('INDISPONIVEL', 'Outra pessoa garantiu este recurso primeiro. Escolha outra estação ou data.', { resource: 'corrida' })
    }
    throw err
  }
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

/** Lê uma reserva no contexto do usuário: as políticas por linha decidem o que ele vê. */
export async function getBooking(user: SessionUser, bookingId: string): Promise<BookingDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(bookingId)) return null
  return withTx({ kind: 'usuario', userId: user.id, role: user.role }, (tx) => readBooking(tx, bookingId))
}

export async function readBooking(tx: Tx, bookingId: string): Promise<BookingDetail | null> {
  const { rows } = await tx.query(
    `SELECT b.*, u.full_name, u.email, s.code AS station_code, s.name AS station_name, v.label AS price_label,
            p.version AS policy_version, p.summary AS policy_summary, p.full_refund_hours_before, now() AS server_now
       FROM bookings b
       JOIN users u ON u.id = b.customer_id
       JOIN resources s ON s.id = b.station_id
       JOIN price_table_versions v ON v.id = b.price_version_id
       JOIN cancellation_policies p ON p.id = b.policy_id
      WHERE b.id = $1`,
    [bookingId],
  )
  const b = rows[0]
  if (!b) return null
  const [res, ch, rf, vi, al] = await Promise.all([
    tx.query(
      `SELECT r.code, r.name, r.type_code, a.status FROM allocations a JOIN resources r ON r.id = a.resource_id
        WHERE a.booking_id = $1 ORDER BY a.status = 'liberada', r.code`,
      [bookingId],
    ),
    tx.query('SELECT * FROM charges WHERE booking_id = $1 ORDER BY created_at', [bookingId]),
    tx.query('SELECT f.* FROM refunds f JOIN charges c ON c.id = f.charge_id WHERE c.booking_id = $1', [bookingId]),
    tx.query('SELECT * FROM visits WHERE booking_id = $1', [bookingId]),
    tx.query('SELECT message, created_at FROM booking_alerts WHERE booking_id = $1 AND resolved_at IS NULL', [bookingId]),
  ])
  const iso = (d: Date | null) => (d ? d.toISOString() : null)
  const v = vi.rows[0]
  return {
    id: b.id,
    code: b.code,
    customerId: b.customer_id,
    customerName: b.full_name,
    customerEmail: b.email,
    stationCode: b.station_code,
    stationName: b.station_name,
    date: b.business_date,
    plan: b.plan_code,
    originalPlan: b.original_plan_code,
    baseAmount: b.base_amount_cents,
    status: b.status,
    holdExpiresAt: b.hold_expires_at.toISOString(),
    createdAt: b.created_at.toISOString(),
    confirmedAt: iso(b.confirmed_at),
    cancelledAt: iso(b.cancelled_at),
    cancelReason: b.cancel_reason,
    maintenanceAlert: b.maintenance_alert,
    priceVersionLabel: b.price_label,
    policy: { version: b.policy_version, summary: b.policy_summary, fullRefundHoursBefore: b.full_refund_hours_before },
    resources: res.rows.map((r) => ({ code: r.code, name: r.name, type: r.type_code, status: r.status })),
    charges: ch.rows.map((c) => ({
      id: c.id,
      purpose: c.purpose,
      method: c.method,
      amount: c.amount_cents,
      status: c.status,
      providerChargeId: c.provider_charge_id,
      createdAt: c.created_at.toISOString(),
      paidAt: iso(c.paid_at),
      expiresAt: c.expires_at.toISOString(),
    })),
    refunds: rf.rows.map((r) => ({ amount: r.amount_cents, status: r.status, reason: r.reason, createdAt: r.created_at.toISOString() })),
    visit: v
      ? {
          status: v.status,
          checkedInAt: iso(v.checked_in_at),
          checkedOutAt: iso(v.checked_out_at),
          equipmentCheckedAt: iso(v.equipment_checked_at),
        }
      : null,
    alerts: al.rows.map((a) => ({ message: a.message, createdAt: a.created_at.toISOString() })),
    serverNow: b.server_now.toISOString(),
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
  return withTx({ kind: 'usuario', userId: user.id, role: user.role }, async (tx) => {
    await tx.query('SELECT app.release_expired_holds()')
    const { rows } = await tx.query(
      `SELECT b.id, b.code, b.business_date, b.plan_code, b.status, b.hold_expires_at, b.maintenance_alert, s.code AS station_code,
              b.base_amount_cents + coalesce((SELECT sum(additional_cents) FROM booking_upgrades u
                                               WHERE u.booking_id = b.id AND u.status = 'aplicado'), 0) AS amount
         FROM bookings b JOIN resources s ON s.id = b.station_id
        WHERE b.customer_id = app.current_user_id()
        ORDER BY b.business_date DESC, b.created_at DESC`,
    )
    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      date: r.business_date,
      plan: r.plan_code,
      stationCode: r.station_code,
      status: r.status,
      amount: Number(r.amount),
      holdExpiresAt: r.hold_expires_at.toISOString(),
      maintenanceAlert: r.maintenance_alert,
    }))
  })
}

/** Instante de início do expediente na data comercial (para aplicar a política de cancelamento). */
async function dayStart(tx: Tx, date: string): Promise<Date> {
  const { rows } = await tx.query(
    `SELECT (($1::date + opens_at) AT TIME ZONE timezone) AS start FROM business_settings`,
    [date],
  )
  return rows[0].start
}

/**
 * Cancelamento: registra o motivo, libera a agenda e, se a política aceita prever,
 * abre o estorno e acompanha até a confirmação do provedor.
 */
export async function cancelBooking(user: SessionUser, bookingId: string, reason: string) {
  const clean = reason.trim().slice(0, 300)
  if (clean.length < 3) throw new DomainError('ENTRADA_INVALIDA', 'Informe o motivo do cancelamento.', { field: 'reason' })
  return withTx({ kind: 'sistema', actorId: user.id }, async (tx) => {
    await tx.query('SELECT app.release_expired_holds()')
    const { rows } = await tx.query(
      `SELECT b.*, p.full_refund_hours_before FROM bookings b JOIN cancellation_policies p ON p.id = b.policy_id
        WHERE b.id = $1 FOR UPDATE OF b`,
      [bookingId],
    )
    const b = rows[0]
    const isStaff = user.role === 'operacao' || user.role === 'admin'
    if (!b || (b.customer_id !== user.id && !isStaff)) throw new DomainError('NAO_ENCONTRADO', 'Reserva não encontrada.')
    if (!['aguardando_pagamento', 'confirmada'].includes(b.status)) {
      throw new DomainError('ESTADO_INVALIDO', 'Esta reserva não pode mais ser cancelada.')
    }

    let refund: { amount: number } | null = null
    if (b.status === 'confirmada') {
      const start = await dayStart(tx, b.business_date)
      const now = await dbNow(tx)
      const hoursBefore = (start.getTime() - now.getTime()) / 3_600_000
      if (hoursBefore >= b.full_refund_hours_before) {
        const { rows: paid } = await tx.query(
          `SELECT id, amount_cents, provider_charge_id FROM charges WHERE booking_id = $1 AND status = 'paga' FOR UPDATE`,
          [bookingId],
        )
        for (const c of paid) {
          await tx.query(`UPDATE charges SET status = 'estorno_pendente', updated_at = now() WHERE id = $1`, [c.id])
          await tx.query(
            `INSERT INTO refunds (charge_id, amount_cents, reason) VALUES ($1, $2, $3)`,
            [c.id, c.amount_cents, `Cancelamento dentro da política (${clean})`],
          )
          await getPaymentProvider().requestRefund({ providerChargeId: c.provider_charge_id, amountCents: c.amount_cents })
        }
        refund = { amount: paid.reduce((s, c) => s + c.amount_cents, 0) }
      }
      await tx.query(`UPDATE visits SET status = 'nao_realizada' WHERE booking_id = $1 AND status = 'agendada'`, [bookingId])
    }

    // Cobranças ainda pendentes deixam de valer; um pagamento posterior vai para conciliação.
    await tx.query(`UPDATE charges SET status = 'expirada', updated_at = now() WHERE booking_id = $1 AND status = 'pendente'`, [bookingId])
    await tx.query(
      `UPDATE bookings SET status = 'cancelada', cancelled_at = now(), cancel_reason = $2, updated_at = now() WHERE id = $1`,
      [bookingId, clean],
    )
    await tx.query(
      `UPDATE allocations SET status = 'liberada', released_at = now(), release_reason = 'cancelamento', expires_at = NULL
        WHERE booking_id = $1 AND status IN ('bloqueada', 'ativa')`,
      [bookingId],
    )
    await audit(tx, {
      actorId: user.id,
      actorRole: user.role,
      action: 'reserva_cancelada',
      entity: 'bookings',
      entityId: bookingId,
      data: { reason: clean, previous: b.status, refund },
    })
    return { refund }
  })
}

export function businessDateTimeLabel(iso: string, tz = 'America/Sao_Paulo') {
  const p = localParts(new Date(iso), tz)
  return `${p.date} ${p.time}`
}
