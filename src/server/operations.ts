import 'server-only'
import { withTx, audit } from './db'
import type { SessionUser } from './auth/service'
import { DomainError } from '@/domain/errors'
import { isIsoDate } from '@/domain/dates'
import type { BookingStatus, VisitStatus } from '@/domain/states'
import type { PlanCode } from '@/domain/plans'

export function requireStaff(user: SessionUser | null, roles: ('operacao' | 'financeiro')[]): asserts user is SessionUser {
  if (!user) throw new DomainError('NAO_AUTENTICADO', 'Entre para continuar.')
  if (user.role !== 'admin' && !roles.includes(user.role as 'operacao' | 'financeiro')) {
    throw new DomainError('SEM_PERMISSAO', 'Seu perfil não tem acesso a esta área.')
  }
}

const ctx = (u: SessionUser) => ({ kind: 'usuario' as const, userId: u.id, role: u.role })

export type AgendaRow = {
  stationId: string
  stationCode: string
  stationName: string
  maxTier: number
  maintenance: string | null
  booking: null | {
    id: string
    code: string
    status: BookingStatus
    plan: PlanCode
    customerName: string
    holdExpiresAt: string
    resources: string[]
    visitStatus: VisitStatus | null
    equipmentChecked: boolean
    alert: boolean
  }
}

export type Agenda = {
  date: string
  rows: AgendaRow[]
  instruments: { code: string; name: string; type: string; maintenance: string | null; bookingCode: string | null; status: string | null }[]
  counts: { emUso: number; confirmadas: number; aguardando: number; livres: number; manutencao: number }
}

export async function loadAgenda(user: SessionUser, date: string): Promise<Agenda> {
  requireStaff(user, ['operacao', 'financeiro'])
  if (!isIsoDate(date)) throw new DomainError('DATA_INVALIDA', 'Data inválida.')
  return withTx(ctx(user), async (tx) => {
    await tx.query('SELECT app.release_expired_holds()')
    const { rows } = await tx.query(
      `SELECT s.id, s.code, s.name, s.max_plan_tier, mw.reason AS maintenance,
              b.id AS booking_id, b.code AS booking_code, b.status, b.plan_code, b.hold_expires_at, b.maintenance_alert,
              u.full_name, v.status AS visit_status, v.equipment_checked_at,
              (SELECT array_agg(r.code ORDER BY r.code) FROM allocations a JOIN resources r ON r.id = a.resource_id
                WHERE a.booking_id = b.id AND a.status IN ('bloqueada', 'ativa')) AS resources
         FROM resources s
         JOIN resource_types t ON t.code = s.type_code AND t.is_station
         LEFT JOIN LATERAL (SELECT reason FROM maintenance_windows m WHERE m.resource_id = s.id AND m.closed_at IS NULL
                             AND $1::date BETWEEN m.starts_on AND m.ends_on LIMIT 1) mw ON true
         LEFT JOIN bookings b ON b.station_id = s.id AND b.business_date = $1
                              AND b.status IN ('aguardando_pagamento', 'confirmada', 'em_uso', 'concluida')
         LEFT JOIN users u ON u.id = b.customer_id
         LEFT JOIN visits v ON v.booking_id = b.id
        WHERE s.active
        ORDER BY s.code, b.created_at DESC`,
      [date],
    )
    const seen = new Set<string>()
    const out: AgendaRow[] = []
    for (const r of rows) {
      if (seen.has(r.id)) continue
      seen.add(r.id)
      out.push({
        stationId: r.id,
        stationCode: r.code,
        stationName: r.name,
        maxTier: r.max_plan_tier,
        maintenance: r.maintenance,
        booking: r.booking_id
          ? {
              id: r.booking_id,
              code: r.booking_code,
              status: r.status,
              plan: r.plan_code,
              customerName: r.full_name,
              holdExpiresAt: r.hold_expires_at.toISOString(),
              resources: r.resources ?? [],
              visitStatus: r.visit_status,
              equipmentChecked: Boolean(r.equipment_checked_at),
              alert: r.maintenance_alert,
            }
          : null,
      })
    }
    const { rows: inst } = await tx.query(
      `SELECT r.code, r.name, r.type_code, mw.reason AS maintenance, b.code AS booking_code, a.status
         FROM resources r JOIN resource_types t ON t.code = r.type_code AND NOT t.is_station
         LEFT JOIN LATERAL (SELECT reason FROM maintenance_windows m WHERE m.resource_id = r.id AND m.closed_at IS NULL
                             AND $1::date BETWEEN m.starts_on AND m.ends_on LIMIT 1) mw ON true
         LEFT JOIN allocations a ON a.resource_id = r.id AND a.business_date = $1 AND a.status IN ('bloqueada', 'ativa')
         LEFT JOIN bookings b ON b.id = a.booking_id
        WHERE r.active ORDER BY r.type_code, r.code`,
      [date],
    )
    const counts = { emUso: 0, confirmadas: 0, aguardando: 0, livres: 0, manutencao: 0 }
    for (const r of out) {
      if (r.maintenance) counts.manutencao++
      else if (!r.booking || r.booking.status === 'concluida') counts.livres++
      else if (r.booking.status === 'em_uso') counts.emUso++
      else if (r.booking.status === 'confirmada') counts.confirmadas++
      else counts.aguardando++
    }
    return {
      date,
      rows: out,
      instruments: inst.map((i) => ({ code: i.code, name: i.name, type: i.type_code, maintenance: i.maintenance, bookingCode: i.booking_code, status: i.status })),
      counts,
    }
  })
}

/** Conferência dos equipamentos antes da entrada. */
export async function checkEquipment(user: SessionUser, bookingId: string) {
  requireStaff(user, ['operacao'])
  return withTx(ctx(user), async (tx) => {
    const { rows } = await tx.query(
      `SELECT b.status, b.maintenance_alert,
              EXISTS (SELECT 1 FROM allocations a JOIN maintenance_windows m ON m.resource_id = a.resource_id
                       WHERE a.booking_id = b.id AND a.status = 'ativa' AND m.closed_at IS NULL
                         AND b.business_date BETWEEN m.starts_on AND m.ends_on) AS blocked
         FROM bookings b WHERE b.id = $1 FOR UPDATE`,
      [bookingId],
    )
    const b = rows[0]
    if (!b) throw new DomainError('NAO_ENCONTRADO', 'Reserva não encontrada.')
    if (b.status !== 'confirmada') throw new DomainError('ESTADO_INVALIDO', 'Só reservas confirmadas passam pela conferência.')
    if (b.blocked) throw new DomainError('RECURSO_EM_MANUTENCAO', 'Um equipamento reservado está em manutenção. Resolva o alerta antes da entrada.')
    await tx.query(`UPDATE visits SET equipment_checked_at = now(), equipment_checked_by = $2 WHERE booking_id = $1`, [bookingId, user.id])
    await audit(tx, { actorId: user.id, actorRole: user.role, action: 'equipamentos_conferidos', entity: 'bookings', entityId: bookingId })
  })
}

export async function checkIn(user: SessionUser, bookingId: string) {
  requireStaff(user, ['operacao'])
  return withTx(ctx(user), async (tx) => {
    const { rows } = await tx.query(
      `SELECT b.status, b.business_date, v.equipment_checked_at, v.status AS visit_status,
              (now() AT TIME ZONE s.timezone)::date AS today
         FROM bookings b JOIN visits v ON v.booking_id = b.id CROSS JOIN business_settings s
        WHERE b.id = $1 FOR UPDATE OF b`,
      [bookingId],
    )
    const b = rows[0]
    if (!b) throw new DomainError('NAO_ENCONTRADO', 'Reserva não encontrada ou não confirmada.')
    if (b.status !== 'confirmada' || b.visit_status !== 'agendada') throw new DomainError('ESTADO_INVALIDO', 'A visita não pode ser iniciada neste estado.')
    if (b.business_date !== b.today) throw new DomainError('ESTADO_INVALIDO', 'A entrada só pode ser registrada na data da reserva.')
    if (!b.equipment_checked_at) throw new DomainError('ESTADO_INVALIDO', 'Confira os equipamentos antes de registrar a entrada.')
    await tx.query(`UPDATE visits SET status = 'em_andamento', checked_in_at = now(), checked_in_by = $2 WHERE booking_id = $1`, [bookingId, user.id])
    await tx.query(`UPDATE bookings SET status = 'em_uso', updated_at = now() WHERE id = $1`, [bookingId])
    await audit(tx, { actorId: user.id, actorRole: user.role, action: 'visita_iniciada', entity: 'bookings', entityId: bookingId })
  })
}

export async function checkOut(user: SessionUser, bookingId: string, notes: string) {
  requireStaff(user, ['operacao'])
  return withTx(ctx(user), async (tx) => {
    const { rows } = await tx.query(
      `SELECT b.status, v.status AS visit_status FROM bookings b JOIN visits v ON v.booking_id = b.id WHERE b.id = $1 FOR UPDATE OF b`,
      [bookingId],
    )
    const b = rows[0]
    if (!b || b.status !== 'em_uso' || b.visit_status !== 'em_andamento') {
      throw new DomainError('ESTADO_INVALIDO', 'A visita não está em andamento.')
    }
    await tx.query(
      `UPDATE visits SET status = 'encerrada', checked_out_at = now(), checked_out_by = $2, notes = $3 WHERE booking_id = $1`,
      [bookingId, user.id, notes.trim().slice(0, 500)],
    )
    await tx.query(`UPDATE bookings SET status = 'concluida', updated_at = now() WHERE id = $1`, [bookingId])
    // Devolução: a alocação do dia permanece ativa (a diária foi usada) e encerra com a data.
    await audit(tx, { actorId: user.id, actorRole: user.role, action: 'visita_encerrada', entity: 'bookings', entityId: bookingId, data: { notes } })
  })
}

export async function openMaintenance(user: SessionUser, input: { resourceCode: string; startsOn: string; endsOn: string; reason: string }) {
  requireStaff(user, ['operacao'])
  if (!isIsoDate(input.startsOn) || !isIsoDate(input.endsOn) || input.startsOn > input.endsOn) {
    throw new DomainError('DATA_INVALIDA', 'Período de manutenção inválido.')
  }
  const reason = input.reason.trim().slice(0, 200)
  if (reason.length < 3) throw new DomainError('ENTRADA_INVALIDA', 'Descreva o motivo da manutenção.', { field: 'reason' })
  return withTx(ctx(user), async (tx) => {
    const { rows: r } = await tx.query('SELECT id FROM resources WHERE code = $1', [input.resourceCode])
    if (!r[0]) throw new DomainError('NAO_ENCONTRADO', 'Recurso não encontrado.')
    const { rows } = await tx.query(
      `INSERT INTO maintenance_windows (resource_id, starts_on, ends_on, reason, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [r[0].id, input.startsOn, input.endsOn, reason, user.id],
    )
    const { rows: affected } = await tx.query(
      `SELECT b.code FROM booking_alerts x JOIN bookings b ON b.id = x.booking_id WHERE x.maintenance_id = $1`,
      [rows[0].id],
    )
    await audit(tx, {
      actorId: user.id,
      actorRole: user.role,
      action: 'manutencao_aberta',
      entity: 'resources',
      entityId: r[0].id,
      data: { ...input, affected: affected.map((a) => a.code) },
    })
    return { affected: affected.map((a) => a.code as string) }
  })
}

export async function closeMaintenance(user: SessionUser, resourceCode: string) {
  requireStaff(user, ['operacao'])
  return withTx(ctx(user), async (tx) => {
    const { rows } = await tx.query(
      `UPDATE maintenance_windows m SET closed_at = now() FROM resources r
        WHERE r.id = m.resource_id AND r.code = $1 AND m.closed_at IS NULL RETURNING m.id`,
      [resourceCode],
    )
    for (const m of rows) {
      await tx.query(`UPDATE booking_alerts SET resolved_at = now() WHERE maintenance_id = $1 AND resolved_at IS NULL`, [m.id])
    }
    await tx.query(
      `UPDATE bookings b SET maintenance_alert = false WHERE maintenance_alert AND NOT EXISTS
         (SELECT 1 FROM booking_alerts x WHERE x.booking_id = b.id AND x.resolved_at IS NULL)`,
    )
    await audit(tx, { actorId: user.id, actorRole: user.role, action: 'manutencao_encerrada', entity: 'resources', data: { resourceCode } })
    return { closed: rows.length }
  })
}

export async function listResources(user: SessionUser) {
  requireStaff(user, ['operacao', 'financeiro'])
  return withTx(ctx(user), async (tx) => {
    const { rows } = await tx.query(
      `SELECT r.code, r.name, r.type_code, t.name AS type_name, r.max_plan_tier,
              (SELECT json_agg(json_build_object('startsOn', m.starts_on, 'endsOn', m.ends_on, 'reason', m.reason) ORDER BY m.starts_on)
                 FROM maintenance_windows m WHERE m.resource_id = r.id AND m.closed_at IS NULL) AS maintenance
         FROM resources r JOIN resource_types t ON t.code = r.type_code
        WHERE r.active ORDER BY t.is_station DESC, r.code`,
    )
    return rows.map((r) => ({
      code: r.code as string,
      name: r.name as string,
      type: r.type_name as string,
      maxTier: r.max_plan_tier as number | null,
      maintenance: (r.maintenance ?? []) as { startsOn: string; endsOn: string; reason: string }[],
    }))
  })
}
