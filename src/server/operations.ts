import 'server-only'
import { db } from './firebase'
import { C, auditTx, audit, assertTransition } from './store'
import { loadSettings, nowMs } from './config'
import { activeResources, maintenanceOn, liveAllocationsOn, type MaintenanceDoc } from './catalog'
import { releaseExpiredHolds } from './sweeper'
import type { SessionUser } from './auth/service'
import type { BookingDoc } from './model'
import { DomainError } from '@/domain/errors'
import { isIsoDate, businessToday } from '@/domain/dates'
import type { BookingStatus, VisitStatus } from '@/domain/states'
import type { PlanCode } from '@/domain/plans'

export function requireStaff(user: SessionUser | null, roles: ('operacao' | 'financeiro')[]): asserts user is SessionUser {
  if (!user) throw new DomainError('NAO_AUTENTICADO', 'Entre para continuar.')
  if (user.role !== 'admin' && !roles.includes(user.role as 'operacao' | 'financeiro')) {
    throw new DomainError('SEM_PERMISSAO', 'Seu perfil não tem acesso a esta área.')
  }
}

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

const AGENDA_STATUS: BookingStatus[] = ['aguardando_pagamento', 'confirmada', 'em_uso', 'concluida']

export async function loadAgenda(user: SessionUser, date: string): Promise<Agenda> {
  requireStaff(user, ['operacao', 'financeiro'])
  if (!isIsoDate(date)) throw new DomainError('DATA_INVALIDA', 'Data inválida.')
  await releaseExpiredHolds()
  const [resources, maint, live, bookingsSnap] = await Promise.all([
    activeResources(),
    maintenanceOn(date),
    liveAllocationsOn(date),
    db().collection(C.bookings).where('date', '==', date).get(),
  ])
  const byStation = new Map<string, BookingDoc>()
  for (const b of bookingsSnap.docs.map((d) => d.data() as BookingDoc).sort((a, z) => z.createdAt - a.createdAt)) {
    if (AGENDA_STATUS.includes(b.status) && !byStation.has(b.stationCode)) byStation.set(b.stationCode, b)
  }
  const codeOf = new Map(bookingsSnap.docs.map((d) => [d.id, d.get('code') as string]))
  const rows: AgendaRow[] = resources
    .filter((r) => r.isStation)
    .map((s) => {
      const b = byStation.get(s.code)
      return {
        stationId: s.code,
        stationCode: s.code,
        stationName: s.name,
        maxTier: s.maxTier ?? 0,
        maintenance: maint.get(s.code) ?? null,
        booking: b
          ? {
              id: b.id,
              code: b.code,
              status: b.status,
              plan: b.plan,
              customerName: b.customerName,
              holdExpiresAt: new Date(b.holdExpiresAt).toISOString(),
              resources: b.resources.filter((r) => r.status !== 'liberada').map((r) => r.code).sort(),
              visitStatus: b.visit?.status ?? null,
              equipmentChecked: Boolean(b.visit?.equipmentCheckedAt),
              alert: b.maintenanceAlert,
            }
          : null,
      }
    })
  const counts = { emUso: 0, confirmadas: 0, aguardando: 0, livres: 0, manutencao: 0 }
  for (const r of rows) {
    if (r.maintenance) counts.manutencao++
    else if (!r.booking || r.booking.status === 'concluida') counts.livres++
    else if (r.booking.status === 'em_uso') counts.emUso++
    else if (r.booking.status === 'confirmada') counts.confirmadas++
    else counts.aguardando++
  }
  return {
    date,
    rows,
    instruments: resources
      .filter((r) => !r.isStation)
      .sort((a, z) => a.type.localeCompare(z.type) || a.code.localeCompare(z.code))
      .map((i) => {
        const a = live.get(i.code)
        return { code: i.code, name: i.name, type: i.type, maintenance: maint.get(i.code) ?? null, bookingCode: a ? (codeOf.get(a.bookingId) ?? null) : null, status: a?.status ?? null }
      }),
    counts,
  }
}

async function bookingTx<T>(bookingId: string, fn: (tx: FirebaseFirestore.Transaction, b: BookingDoc, ref: FirebaseFirestore.DocumentReference) => Promise<T>) {
  return db().runTransaction(async (tx) => {
    const ref = db().collection(C.bookings).doc(bookingId)
    const b = (await tx.get(ref)).data() as BookingDoc | undefined
    if (!b) throw new DomainError('NAO_ENCONTRADO', 'Reserva não encontrada.')
    return fn(tx, b, ref)
  })
}

/** Conferência dos equipamentos antes da entrada. */
export async function checkEquipment(user: SessionUser, bookingId: string) {
  requireStaff(user, ['operacao'])
  await bookingTx(bookingId, async (tx, b, ref) => {
    if (b.status !== 'confirmada' || !b.visit) throw new DomainError('ESTADO_INVALIDO', 'Só reservas confirmadas passam pela conferência.')
    const maint = await tx.get(db().collection(C.maintenance).where('closedAt', '==', null))
    const codes = new Set(b.resources.filter((r) => r.status === 'ativa').map((r) => r.code))
    const blocked = maint.docs.map((d) => d.data() as MaintenanceDoc).some((m) => codes.has(m.resourceCode) && m.startsOn <= b.date && b.date <= m.endsOn)
    if (blocked) throw new DomainError('RECURSO_EM_MANUTENCAO', 'Um equipamento reservado está em manutenção. Resolva o alerta antes da entrada.')
    tx.update(ref, { visit: { ...b.visit, equipmentCheckedAt: nowMs(), equipmentCheckedBy: user.id }, updatedAt: nowMs() })
    auditTx(tx, { actorId: user.id, actorRole: user.role, action: 'equipamentos_conferidos', entity: 'bookings', entityId: bookingId })
  })
}

export async function checkIn(user: SessionUser, bookingId: string) {
  requireStaff(user, ['operacao'])
  const settings = await loadSettings()
  const today = businessToday(new Date(nowMs()), settings)
  await bookingTx(bookingId, async (tx, b, ref) => {
    if (b.status !== 'confirmada' || b.visit?.status !== 'agendada') throw new DomainError('ESTADO_INVALIDO', 'A visita não pode ser iniciada neste estado.')
    if (b.date !== today) throw new DomainError('ESTADO_INVALIDO', 'A entrada só pode ser registrada na data da reserva.')
    if (!b.visit.equipmentCheckedAt) throw new DomainError('ESTADO_INVALIDO', 'Confira os equipamentos antes de registrar a entrada.')
    assertTransition('visita', b.visit.status, 'em_andamento')
    assertTransition('reserva', b.status, 'em_uso')
    tx.update(ref, {
      status: 'em_uso',
      updatedAt: nowMs(),
      visit: { ...b.visit, status: 'em_andamento', checkedInAt: nowMs(), checkedInBy: user.id },
    })
    auditTx(tx, { actorId: user.id, actorRole: user.role, action: 'visita_iniciada', entity: 'bookings', entityId: bookingId })
  })
}

export async function checkOut(user: SessionUser, bookingId: string, notes: string) {
  requireStaff(user, ['operacao'])
  const clean = notes.trim().slice(0, 500)
  await bookingTx(bookingId, async (tx, b, ref) => {
    if (b.status !== 'em_uso' || b.visit?.status !== 'em_andamento') throw new DomainError('ESTADO_INVALIDO', 'A visita não está em andamento.')
    assertTransition('visita', b.visit.status, 'encerrada')
    assertTransition('reserva', b.status, 'concluida')
    // Devolução: a trava do dia permanece (a diária foi usada) e perde efeito com a data.
    tx.update(ref, {
      status: 'concluida',
      updatedAt: nowMs(),
      visit: { ...b.visit, status: 'encerrada', checkedOutAt: nowMs(), checkedOutBy: user.id, notes: clean || null },
    })
    auditTx(tx, { actorId: user.id, actorRole: user.role, action: 'visita_encerrada', entity: 'bookings', entityId: bookingId, data: { notes: clean } })
  })
}

/**
 * Abre manutenção. As reservas vivas que usam o recurso no período recebem alerta
 * (o cliente vê na reserva; a recepção vê na agenda). Nada é cancelado automaticamente.
 */
export async function openMaintenance(user: SessionUser, input: { resourceCode: string; startsOn: string; endsOn: string; reason: string }) {
  requireStaff(user, ['operacao'])
  if (!isIsoDate(input.startsOn) || !isIsoDate(input.endsOn) || input.startsOn > input.endsOn) {
    throw new DomainError('DATA_INVALIDA', 'Período de manutenção inválido.')
  }
  const reason = input.reason.trim().slice(0, 200)
  if (reason.length < 3) throw new DomainError('ENTRADA_INVALIDA', 'Descreva o motivo da manutenção.', { field: 'reason' })
  const res = await db().collection(C.resources).doc(input.resourceCode).get()
  if (!res.exists) throw new DomainError('NAO_ENCONTRADO', 'Recurso não encontrado.')

  const locks = await db().collection(C.allocations).where('resourceCode', '==', input.resourceCode).get()
  const bookingIds = [...new Set(locks.docs.map((d) => d.get('bookingId') as string).filter(Boolean))]
  const affected = await db().runTransaction(async (tx) => {
    const snaps = bookingIds.length ? await tx.getAll(...bookingIds.map((id) => db().collection(C.bookings).doc(id))) : []
    const mRef = db().collection(C.maintenance).doc()
    const m: MaintenanceDoc = { resourceCode: input.resourceCode, startsOn: input.startsOn, endsOn: input.endsOn, reason, closedAt: null, createdBy: user.id, createdAt: nowMs() }
    tx.set(mRef, m)
    const hit: string[] = []
    for (const s of snaps) {
      const b = s.data() as BookingDoc | undefined
      if (!b || !['aguardando_pagamento', 'confirmada'].includes(b.status) || b.date < input.startsOn || b.date > input.endsOn) continue
      tx.update(s.ref, { maintenanceAlert: true, updatedAt: nowMs() })
      tx.set(db().collection(C.alerts).doc(), {
        bookingId: b.id,
        maintenanceId: mRef.id,
        message: `${input.resourceCode} entrou em manutenção (${reason}). A equipe vai propor troca de recurso, nova data ou estorno.`,
        createdAt: nowMs(),
        resolvedAt: null,
      })
      hit.push(b.code)
    }
    auditTx(tx, { actorId: user.id, actorRole: user.role, action: 'manutencao_aberta', entity: 'resources', entityId: input.resourceCode, data: { ...input, affected: hit } })
    return hit
  })
  return { affected }
}

export async function closeMaintenance(user: SessionUser, resourceCode: string) {
  requireStaff(user, ['operacao'])
  const open = await db().collection(C.maintenance).where('resourceCode', '==', resourceCode).where('closedAt', '==', null).get()
  if (open.empty) return { closed: 0 }
  const alerts = await db().collection(C.alerts).where('maintenanceId', 'in', open.docs.map((d) => d.id).slice(0, 30)).where('resolvedAt', '==', null).get()
  const touched = [...new Set(alerts.docs.map((a) => a.get('bookingId') as string))]
  const batch = db().batch()
  for (const m of open.docs) batch.update(m.ref, { closedAt: nowMs() })
  for (const a of alerts.docs) batch.update(a.ref, { resolvedAt: nowMs() })
  await batch.commit()
  // Reserva sem alertas pendentes deixa de exibir o aviso.
  for (const id of touched) {
    const rest = await db().collection(C.alerts).where('bookingId', '==', id).where('resolvedAt', '==', null).limit(1).get()
    if (rest.empty) await db().collection(C.bookings).doc(id).update({ maintenanceAlert: false })
  }
  await audit({ actorId: user.id, actorRole: user.role, action: 'manutencao_encerrada', entity: 'resources', entityId: resourceCode })
  return { closed: open.size }
}

export async function listResources(user: SessionUser) {
  requireStaff(user, ['operacao', 'financeiro'])
  const [resources, open] = await Promise.all([activeResources(), db().collection(C.maintenance).where('closedAt', '==', null).get()])
  const byRes = new Map<string, { startsOn: string; endsOn: string; reason: string }[]>()
  for (const d of open.docs) {
    const m = d.data() as MaintenanceDoc
    byRes.set(m.resourceCode, [...(byRes.get(m.resourceCode) ?? []), { startsOn: m.startsOn, endsOn: m.endsOn, reason: m.reason }])
  }
  return resources
    .sort((a, z) => Number(z.isStation) - Number(a.isStation) || a.code.localeCompare(z.code))
    .map((r) => ({
      code: r.code,
      name: r.name,
      type: r.typeName,
      maxTier: r.maxTier,
      maintenance: (byRes.get(r.code) ?? []).sort((a, z) => a.startsOn.localeCompare(z.startsOn)),
    }))
}
