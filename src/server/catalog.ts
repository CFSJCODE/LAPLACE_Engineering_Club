import 'server-only'
import type { VipTable } from '@/domain/membership'
import { db } from './firebase'
import { C, isLive, type AllocationDoc } from './store'
import { loadSettings, nowMs, type Settings } from './config'
import { releaseExpiredHolds } from './sweeper'
import { checkBookableDate, type DateCheck } from '@/domain/dates'
import { type PlanCode, PLAN_CODES, PLAN_TIER, type EquipmentFilter, EQUIPMENT_FILTERS } from '@/domain/plans'
import type { Cents } from '@/domain/money'

export type PlanInfo = { code: PlanCode; name: string; tier: number; purpose: string; includes: string[]; price: Cents }

export type PlanAvailability =
  | { plan: PlanCode; status: 'disponivel' }
  | { plan: PlanCode; status: 'incompativel' | 'ocupada' | 'manutencao' | 'sem_instrumento'; reason: string }

export type StationAvailability = {
  id: string
  code: string
  name: string
  description: string
  maxTier: number
  software: string[]
  restrictions: string
  inMaintenance: boolean
  maintenanceReason: string | null
  occupied: boolean
  plans: PlanAvailability[]
}

export type InstrumentPool = { type: string; name: string; total: number; inMaintenance: number; allocated: number; free: number }

export type CatalogResult = {
  date: string
  dateCheck: DateCheck
  settings: Settings
  serverNow: string
  priceVersionLabel: string
  prices: Record<PlanCode, Cents>
  vip: VipTable | null
  plans: PlanInfo[]
  stations: StationAvailability[]
  pools: InstrumentPool[]
}

export type ResourceDoc = {
  code: string
  name: string
  type: string
  typeName: string
  isStation: boolean
  maxTier: number | null
  description: string
  software: string[]
  restrictions: string
  active: boolean
}

export type MaintenanceDoc = {
  resourceCode: string
  startsOn: string
  endsOn: string
  reason: string
  closedAt: number | null
  createdBy: string
  createdAt: number
}

export type Impressao3D = { preparo: Cents; porGrama: Cents; porHora: Cents; maquina: string; materiais: string }
export type PriceVersion = { id: string; label: string; prices: Record<PlanCode, Cents>; impressao3d: Impressao3D | null; vip: VipTable | null }

/** Versão de preços vigente (a de maior início já alcançado). */
export async function currentPriceVersion(): Promise<PriceVersion> {
  const snap = await db().collection(C.prices).where('validFrom', '<=', nowMs()).orderBy('validFrom', 'desc').limit(1).get()
  const d = snap.docs[0]
  if (!d) throw new Error('Tabela de preços vigente ausente: rode a carga de dados (npm run seed).')
  return { id: d.id, label: d.get('label'), prices: d.get('prices'), impressao3d: d.get('impressao3d') ?? null, vip: d.get('vip') ?? null }
}

export async function priceVersion(id: string): Promise<PriceVersion> {
  const d = await db().collection(C.prices).doc(id).get()
  if (!d.exists) throw new Error(`Versão de preços ${id} ausente.`)
  return { id: d.id, label: d.get('label'), prices: d.get('prices'), impressao3d: d.get('impressao3d') ?? null, vip: d.get('vip') ?? null }
}

type PlanDoc = { code: PlanCode; name: string; tier: number; purpose: string; includes: string[]; requirements: { type: string; quantity: number }[] }

export async function loadPlans(): Promise<PlanDoc[]> {
  const snap = await db().collection(C.plans).get()
  const plans = snap.docs.map((d) => d.data() as PlanDoc).sort((a, b) => a.tier - b.tier)
  if (plans.length !== PLAN_CODES.length) throw new Error('Planos incompletos: rode a carga de dados.')
  return plans
}

export async function currentPrices() {
  const [version, plans] = await Promise.all([currentPriceVersion(), loadPlans()])
  return {
    versionId: version.id,
    label: version.label,
    impressao3d: version.impressao3d,
    vip: version.vip,
    plans: plans.map((p) => ({ code: p.code, name: p.name, tier: p.tier, purpose: p.purpose, includes: p.includes, price: version.prices[p.code] })),
  }
}

/** Instrumentos exigidos por plano (hoje nenhum: cada bancada tem os próprios instrumentos). */
export async function planRequirements(): Promise<Map<PlanCode, { type: string; quantity: number }[]>> {
  const plans = await loadPlans()
  return new Map(plans.map((p) => [p.code, p.requirements]))
}

export async function activeResources(): Promise<ResourceDoc[]> {
  const snap = await db().collection(C.resources).where('active', '==', true).get()
  return snap.docs.map((d) => d.data() as ResourceDoc).sort((a, b) => a.code.localeCompare(b.code))
}

/** Manutenções abertas que cobrem a data. */
export async function maintenanceOn(date: string): Promise<Map<string, string>> {
  const snap = await db().collection(C.maintenance).where('closedAt', '==', null).get()
  const out = new Map<string, string>()
  for (const d of snap.docs) {
    const m = d.data() as MaintenanceDoc
    if (m.startsOn <= date && date <= m.endsOn) out.set(m.resourceCode, m.reason)
  }
  return out
}

export async function liveAllocationsOn(date: string): Promise<Map<string, AllocationDoc>> {
  const snap = await db().collection(C.allocations).where('date', '==', date).get()
  const now = nowMs()
  const out = new Map<string, AllocationDoc>()
  for (const d of snap.docs) {
    const a = d.data() as AllocationDoc
    if (isLive(a, now)) out.set(a.resourceCode, a)
  }
  return out
}

export async function instrumentPools(date: string, resources?: ResourceDoc[]): Promise<InstrumentPool[]> {
  const [all, maint, live] = await Promise.all([resources ?? activeResources(), maintenanceOn(date), liveAllocationsOn(date)])
  const pools = new Map<string, InstrumentPool>()
  for (const r of all.filter((x) => !x.isStation)) {
    const p = pools.get(r.type) ?? { type: r.type, name: r.typeName, total: 0, inMaintenance: 0, allocated: 0, free: 0 }
    p.total++
    if (maint.has(r.code)) p.inMaintenance++
    else if (live.has(r.code)) p.allocated++
    else p.free++
    pools.set(r.type, p)
  }
  return [...pools.values()].sort((a, b) => a.type.localeCompare(b.type))
}

const POOL_REASON: Record<string, string> = {
  osciloscopio: 'O osciloscópio já está reservado ou em manutenção nessa data.',
  microscopio: 'O microscópio já está reservado ou em manutenção nessa data.',
}

/** horizonDays: antecedência maior para quem é VIP. */
export async function loadCatalog(date: string, equipment?: EquipmentFilter | null, horizonDays?: number): Promise<CatalogResult> {
  await releaseExpiredHolds()
  const [settings, prices, reqs, resources, maint, live] = await Promise.all([
    loadSettings(),
    currentPrices(),
    planRequirements(),
    activeResources(),
    maintenanceOn(date),
    liveAllocationsOn(date),
  ])
  const now = nowMs()
  const dateCheck = checkBookableDate(date, new Date(now), { ...settings, horizonDays: Math.max(settings.horizonDays, horizonDays ?? 0) })
  const pools = await instrumentPools(date, resources)
  const poolFree = new Map(pools.map((p) => [p.type, p.free]))

  const minTier = equipment ? EQUIPMENT_FILTERS[equipment].minTier : 1
  const stations: StationAvailability[] = resources
    .filter((r) => r.isStation && (r.maxTier ?? 0) >= minTier)
    .map((r) => {
      const maxTier = r.maxTier ?? 0
      const maintenanceReason = maint.get(r.code) ?? null
      const occupied = live.has(r.code)
      const plans: PlanAvailability[] = PLAN_CODES.filter((p) => PLAN_TIER[p] >= minTier).map((plan) => {
        if (PLAN_TIER[plan] > maxTier) return { plan, status: 'incompativel', reason: 'Esta estação não comporta este plano.' }
        if (maintenanceReason) return { plan, status: 'manutencao', reason: `Estação em manutenção: ${maintenanceReason}` }
        if (occupied) return { plan, status: 'ocupada', reason: 'Estação já reservada nessa data.' }
        for (const need of reqs.get(plan) ?? []) {
          if ((poolFree.get(need.type) ?? 0) < need.quantity) {
            return { plan, status: 'sem_instrumento', reason: POOL_REASON[need.type] ?? 'Instrumento indisponível nessa data.' }
          }
        }
        return { plan, status: 'disponivel' }
      })
      return {
        id: r.code,
        code: r.code,
        name: r.name,
        description: r.description,
        maxTier,
        software: r.software,
        restrictions: r.restrictions,
        inMaintenance: Boolean(maintenanceReason),
        maintenanceReason,
        occupied,
        plans,
      }
    })

  return {
    date,
    dateCheck,
    settings,
    serverNow: new Date(now).toISOString(),
    priceVersionLabel: prices.label,
    prices: Object.fromEntries(prices.plans.map((p) => [p.code, p.price])) as Record<PlanCode, Cents>,
    vip: prices.vip,
    plans: prices.plans,
    stations,
    pools,
  }
}

/** Resumo de disponibilidade em várias datas (para sugerir alternativas). */
export async function alternativeDates(dates: string[], plan: PlanCode): Promise<{ date: string; stations: number }[]> {
  const out: { date: string; stations: number }[] = []
  for (const date of dates) {
    const c = await loadCatalog(date)
    if (!c.dateCheck.ok) continue
    const n = c.stations.filter((s) => s.plans.some((p) => p.plan === plan && p.status === 'disponivel')).length
    if (n > 0) out.push({ date, stations: n })
  }
  return out
}
