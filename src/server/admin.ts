import 'server-only'
import { z } from 'zod'
import { db } from './firebase'
import { C, audit, newId } from './store'
import { loadSettings, nowMs } from './config'
import { activeResources, maintenanceOn, liveAllocationsOn } from './catalog'
import { releaseExpiredHolds } from './sweeper'
import type { SessionUser } from './auth/service'
import type { BookingDoc } from './model'
import type { Role } from './roles'
import { DomainError } from '@/domain/errors'
import { addDays, businessToday, isIsoDate, zonedInstant } from '@/domain/dates'
import { PLAN_CODES, type PlanCode } from '@/domain/plans'
import { DEFAULT_FINANCE_PARAMS, type FinanceParams } from '@/domain/finance-report'
import type { BookingStatus } from '@/domain/states'

export function requireAdmin(user: SessionUser | null): asserts user is SessionUser {
  if (!user) throw new DomainError('NAO_AUTENTICADO', 'Entre para continuar.')
  if (user.role !== 'admin') throw new DomainError('SEM_PERMISSAO', 'Só a administração acessa esta área.')
}

const ROLES: Role[] = ['cliente', 'operacao', 'financeiro', 'admin']
const LIVE: BookingStatus[] = ['aguardando_pagamento', 'confirmada', 'em_uso']

/* ---------------------------------- Visão geral ---------------------------------- */

export type AdminOverview = {
  today: string
  stations: number
  todayCounts: { confirmadas: number; emUso: number; aguardando: number; concluidas: number; livres: number; manutencao: number }
  week: { date: string; reservadas: number }[]
  monthSold: number
  monthRevenue: number
  aReceber: number
  openCases: number
  activeMaintenance: number
  customers: number
  recent: AuditRow[]
}

export async function adminOverview(user: SessionUser): Promise<AdminOverview> {
  requireAdmin(user)
  await releaseExpiredHolds()
  const settings = await loadSettings()
  const today = businessToday(new Date(nowMs()), settings)
  const monthStart = `${today.slice(0, 8)}01`
  const weekEnd = addDays(today, 6)
  const [resources, maint, live, monthBookings, weekBookings, cases, maintOpen, customers, recent] = await Promise.all([
    activeResources(),
    maintenanceOn(today),
    liveAllocationsOn(today),
    db().collection(C.bookings).where('date', '>=', monthStart).where('date', '<=', addDays(monthStart, 31)).get(),
    db().collection(C.bookings).where('date', '>=', today).where('date', '<=', weekEnd).get(),
    db().collection(C.cases).where('status', '==', 'aberto').get(),
    db().collection(C.maintenance).where('closedAt', '==', null).get(),
    db().collection(C.users).where('role', '==', 'cliente').count().get(),
    listAudit(user, { limit: 8 }),
  ])
  const stations = resources.filter((r) => r.isStation)
  const todays = weekBookings.docs.map((d) => d.data() as BookingDoc).filter((b) => b.date === today)
  const occupied = stations.filter((s) => live.has(s.code)).length
  const inMaint = stations.filter((s) => maint.has(s.code)).length
  const monthDocs = monthBookings.docs.map((d) => d.data() as BookingDoc).filter((b) => b.date.slice(0, 7) === today.slice(0, 7))
  const sold = monthDocs.filter((b) => ['confirmada', 'em_uso', 'concluida'].includes(b.status))

  // Receita do mês e a receber vêm das cobranças (o upgrade pago entra na receita).
  const charges = await db().collection(C.charges).where('businessDate', '>=', monthStart).where('businessDate', '<=', addDays(monthStart, 31)).get()
  let monthRevenue = 0
  let aReceber = 0
  const status = new Map(monthDocs.map((b) => [b.id, b.status]))
  for (const c of charges.docs) {
    const s = c.get('status') as string
    const bs = c.get('purpose') === 'assinatura' ? (s === 'pendente' ? 'aguardando_pagamento' : 'confirmada') : status.get(c.get('bookingId'))
    if (String(c.get('businessDate')).slice(0, 7) !== today.slice(0, 7)) continue
    if (['paga', 'estorno_pendente'].includes(s) && bs && ['confirmada', 'em_uso', 'concluida'].includes(bs)) monthRevenue += c.get('amount')
    if (s === 'pendente' && bs && LIVE.includes(bs)) aReceber += c.get('amount')
  }

  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((date) => ({
    date,
    reservadas: weekBookings.docs.filter((d) => d.get('date') === date && [...LIVE, 'concluida'].includes(d.get('status'))).length,
  }))

  return {
    today,
    stations: stations.length,
    todayCounts: {
      confirmadas: todays.filter((b) => b.status === 'confirmada').length,
      emUso: todays.filter((b) => b.status === 'em_uso').length,
      aguardando: todays.filter((b) => b.status === 'aguardando_pagamento').length,
      concluidas: todays.filter((b) => b.status === 'concluida').length,
      livres: Math.max(0, stations.length - occupied - inMaint),
      manutencao: inMaint,
    },
    week,
    monthSold: sold.length,
    monthRevenue,
    aReceber,
    openCases: cases.size,
    activeMaintenance: maintOpen.size,
    customers: customers.data().count,
    recent,
  }
}

/* ------------------------------------ Reservas ----------------------------------- */

export type AdminBookingRow = {
  id: string
  code: string
  date: string
  status: BookingStatus
  plan: PlanCode
  stationCode: string
  customerName: string
  customerEmail: string
  baseAmount: number
  createdAt: string
}

export async function listBookings(user: SessionUser, f: { from: string; to: string; status?: string | null; q?: string | null }): Promise<AdminBookingRow[]> {
  requireAdmin(user)
  if (!isIsoDate(f.from) || !isIsoDate(f.to) || f.from > f.to) throw new DomainError('DATA_INVALIDA', 'Período inválido.')
  await releaseExpiredHolds()
  const snap = await db().collection(C.bookings).where('date', '>=', f.from).where('date', '<=', f.to).get()
  const q = f.q?.trim().toLowerCase()
  return snap.docs
    .map((d) => d.data() as BookingDoc)
    .filter((b) => !f.status || b.status === f.status)
    .filter((b) => !q || [b.code, b.customerName, b.customerEmail, b.stationCode].some((v) => v.toLowerCase().includes(q)))
    .sort((a, z) => a.date.localeCompare(z.date) || a.code.localeCompare(z.code))
    .map((b) => ({
      id: b.id,
      code: b.code,
      date: b.date,
      status: b.status,
      plan: b.plan,
      stationCode: b.stationCode,
      customerName: b.customerName,
      customerEmail: b.customerEmail,
      baseAmount: b.baseAmount,
      createdAt: new Date(b.createdAt).toISOString(),
    }))
}

/* ------------------------------------ Pessoas ------------------------------------ */

export type AdminUserRow = { id: string; fullName: string; email: string; role: Role; emailVerified: boolean; createdAt: string; bookings: number }

export async function listUsers(user: SessionUser, q?: string | null): Promise<AdminUserRow[]> {
  requireAdmin(user)
  const [users, bookings] = await Promise.all([db().collection(C.users).get(), db().collection(C.bookings).select('customerId', 'status').get()])
  const count = new Map<string, number>()
  for (const b of bookings.docs) if (b.get('status') !== 'expirada') count.set(b.get('customerId'), (count.get(b.get('customerId')) ?? 0) + 1)
  const term = q?.trim().toLowerCase()
  return users.docs
    .map((d) => ({
      id: d.id,
      fullName: String(d.get('fullName') ?? ''),
      email: String(d.get('email') ?? ''),
      role: (d.get('role') ?? 'cliente') as Role,
      emailVerified: Boolean(d.get('emailVerified')),
      createdAt: new Date(Number(d.get('createdAt') ?? 0)).toISOString(),
      bookings: count.get(d.id) ?? 0,
    }))
    .filter((u) => !term || u.fullName.toLowerCase().includes(term) || u.email.includes(term))
    .sort((a, z) => ROLES.indexOf(z.role) - ROLES.indexOf(a.role) || a.fullName.localeCompare(z.fullName, 'pt-BR'))
}

/** Troca de papel: só a administração, nunca a própria conta (evita ficar sem nenhum admin). */
export async function setUserRole(user: SessionUser, targetId: string, role: string) {
  requireAdmin(user)
  if (!ROLES.includes(role as Role)) throw new DomainError('ENTRADA_INVALIDA', 'Papel inválido.')
  if (targetId === user.id) throw new DomainError('SEM_PERMISSAO', 'Você não pode mudar o próprio papel.')
  await db().runTransaction(async (tx) => {
    const ref = db().collection(C.users).doc(targetId)
    const snap = await tx.get(ref)
    if (!snap.exists) throw new DomainError('NAO_ENCONTRADO', 'Conta não encontrada.')
    const from = snap.get('role')
    if (from === role) return
    tx.update(ref, { role })
    tx.set(db().collection(C.audit).doc(), {
      actorId: user.id,
      actorRole: user.role,
      action: 'papel_alterado',
      entity: 'users',
      entityId: targetId,
      data: { de: from, para: role, email: snap.get('email') },
      createdAt: Date.now(),
    })
  })
}

/* ------------------------------------- Preços ------------------------------------ */

export type PriceVersionRow = { id: string; label: string; note: string; validFrom: string; prices: Record<PlanCode, number>; current: boolean; future: boolean; bookings: number }

export async function listPriceVersions(user: SessionUser): Promise<PriceVersionRow[]> {
  requireAdmin(user)
  const [snap, bookings] = await Promise.all([db().collection(C.prices).orderBy('validFrom', 'desc').get(), db().collection(C.bookings).select('priceVersionId').get()])
  const used = new Map<string, number>()
  for (const b of bookings.docs) used.set(b.get('priceVersionId'), (used.get(b.get('priceVersionId')) ?? 0) + 1)
  const now = nowMs()
  const currentId = snap.docs.find((d) => (d.get('validFrom') as number) <= now)?.id
  return snap.docs.map((d) => ({
    id: d.id,
    label: d.get('label'),
    note: d.get('note') ?? '',
    validFrom: new Date(d.get('validFrom') as number).toISOString(),
    prices: d.get('prices'),
    current: d.id === currentId,
    future: (d.get('validFrom') as number) > now,
    bookings: used.get(d.id) ?? 0,
  }))
}

const reaisToCents = z
  .string()
  .trim()
  .transform((v) => Number(v.replace(/\./g, '').replace(',', '.')))
  .pipe(z.number({ message: 'Valor inválido.' }).positive('Informe um valor maior que zero.').max(100_000))
  .transform((v) => Math.round(v * 100))

export const priceVersionSchema = z.object({
  label: z.string().trim().min(3, 'Dê um nome à tabela.').max(60),
  note: z.string().trim().max(300).default(''),
  validFrom: z.string().refine(isIsoDate, 'Data inválida.'),
  projeto: reaisToCents,
  bancada: reaisToCents,
  instrumentacao: reaisToCents,
})

/**
 * Nova tabela de preços. Versões não são editadas nem apagadas: cada reserva guarda a versão
 * com que foi feita, e a nova só passa a valer na data escolhida (nunca no passado).
 */
export async function createPriceVersion(user: SessionUser, raw: z.input<typeof priceVersionSchema>) {
  requireAdmin(user)
  const input = priceVersionSchema.parse(raw)
  const settings = await loadSettings()
  const today = businessToday(new Date(nowMs()), settings)
  if (input.validFrom < today) throw new DomainError('DATA_INVALIDA', 'A tabela não pode começar no passado.')
  if (!(input.projeto <= input.bancada && input.bancada <= input.instrumentacao)) {
    throw new DomainError('ENTRADA_INVALIDA', 'Cada diária deve custar pelo menos o mesmo que a anterior, para o upgrade nunca ficar negativo.')
  }
  const validFrom = input.validFrom === today ? nowMs() : zonedInstant(input.validFrom, '00:00', settings.timezone)
  const current = await db().collection(C.prices).where('validFrom', '<=', nowMs()).orderBy('validFrom', 'desc').limit(1).get()
  const id = newId('pv')
  await db().collection(C.prices).doc(id).set({
    label: input.label,
    note: input.note,
    validFrom,
    prices: { projeto: input.projeto, bancada: input.bancada, instrumentacao: input.instrumentacao },
    impressao3d: current.docs[0]?.get('impressao3d') ?? null,
    vip: current.docs[0]?.get('vip') ?? null,
    createdBy: user.id,
    createdAt: nowMs(),
  })
  await audit({ actorId: user.id, actorRole: user.role, action: 'tabela_precos_criada', entity: 'priceVersions', entityId: id, data: { label: input.label, validFrom: input.validFrom } })
  return id
}

/* ------------------------------ Parâmetros de custo ------------------------------ */

export async function loadFinanceParams(): Promise<FinanceParams> {
  const d = (await db().collection(C.settings).doc('financeiro').get()).data()
  if (!d) return DEFAULT_FINANCE_PARAMS
  return {
    taxRate: d.taxRate ?? DEFAULT_FINANCE_PARAMS.taxRate,
    feeRate: { ...DEFAULT_FINANCE_PARAMS.feeRate, ...(d.feeRate ?? {}) },
    variableCost: { ...DEFAULT_FINANCE_PARAMS.variableCost, ...(d.variableCost ?? {}) },
    fixedMonthly: d.fixedMonthly ?? DEFAULT_FINANCE_PARAMS.fixedMonthly,
  }
}

const percent = z
  .string()
  .trim()
  .transform((v) => Number(v.replace(',', '.')))
  .pipe(z.number({ message: 'Percentual inválido.' }).min(0).max(50))
  .transform((v) => v / 100)

export const financeParamsSchema = z.object({
  taxRate: percent,
  feePix: percent,
  feeCartao: percent,
  fixedMonthly: reaisToCents,
  var_projeto: reaisToCents,
  var_bancada: reaisToCents,
  var_instrumentacao: reaisToCents,
})

export async function saveFinanceParams(user: SessionUser, raw: Record<string, string>) {
  requireAdmin(user)
  const v = financeParamsSchema.parse(raw)
  const params: FinanceParams = {
    taxRate: v.taxRate,
    feeRate: { pix: v.feePix, cartao: v.feeCartao },
    fixedMonthly: v.fixedMonthly,
    variableCost: Object.fromEntries(PLAN_CODES.map((p) => [p, v[`var_${p}`]])) as Record<PlanCode, number>,
  }
  await db().collection(C.settings).doc('financeiro').set({ ...params, updatedAt: nowMs(), updatedBy: user.id })
  await audit({ actorId: user.id, actorRole: user.role, action: 'parametros_custo_alterados', entity: 'settings', entityId: 'financeiro', data: params })
}

/* ------------------------------------ Registro ----------------------------------- */

export type AuditRow = { id: string; action: string; entity: string; entityId: string | null; actorRole: string; actorName: string; createdAt: string; data: string }

export async function listAudit(user: SessionUser, f: { limit?: number; action?: string | null } = {}): Promise<AuditRow[]> {
  requireAdmin(user)
  let q = db().collection(C.audit).orderBy('createdAt', 'desc').limit(Math.min(f.limit ?? 100, 300))
  if (f.action) q = db().collection(C.audit).where('action', '==', f.action).limit(Math.min(f.limit ?? 100, 300))
  const snap = await q.get()
  const actorIds = [...new Set(snap.docs.map((d) => d.get('actorId')).filter(Boolean) as string[])]
  const names = new Map<string, string>()
  if (actorIds.length) {
    const docs = await db().getAll(...actorIds.map((id) => db().collection(C.users).doc(id)))
    for (const d of docs) if (d.exists) names.set(d.id, d.get('fullName'))
  }
  return snap.docs
    .map((d) => ({
      id: d.id,
      action: d.get('action'),
      entity: d.get('entity'),
      entityId: d.get('entityId') ?? null,
      actorRole: d.get('actorRole'),
      actorName: names.get(d.get('actorId')) ?? (d.get('actorRole') === 'sistema' || !d.get('actorId') ? 'Sistema' : 'Conta removida'),
      createdAt: new Date(d.get('createdAt') as number).toISOString(),
      data: JSON.stringify(d.get('data') ?? {}),
      _t: d.get('createdAt') as number,
    }))
    .sort((a, z) => z._t - a._t)
    .map((r) => ({ id: r.id, action: r.action, entity: r.entity, entityId: r.entityId, actorRole: r.actorRole, actorName: r.actorName, createdAt: r.createdAt, data: r.data }))
}
