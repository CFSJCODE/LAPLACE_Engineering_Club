import 'server-only'
import { withTx, type Tx } from './db'
import { loadSettings, dbNow, type Settings } from './config'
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
  plans: PlanInfo[]
  stations: StationAvailability[]
  pools: InstrumentPool[]
}

export async function currentPrices(tx: Tx) {
  const { rows } = await tx.query(
    `SELECT v.id AS version_id, v.label, p.code, p.name, p.tier, p.purpose, p.includes, i.amount_cents
       FROM price_table_versions v
       JOIN price_items i ON i.version_id = v.id
       JOIN plans p ON p.code = i.plan_code
      WHERE v.id = (SELECT id FROM price_table_versions WHERE valid_from <= now() ORDER BY valid_from DESC LIMIT 1)
      ORDER BY p.tier`,
  )
  if (rows.length !== PLAN_CODES.length) throw new Error('Tabela de preços vigente incompleta.')
  return {
    versionId: rows[0].version_id as string,
    label: rows[0].label as string,
    plans: rows.map((r) => ({
      code: r.code,
      name: r.name,
      tier: r.tier,
      purpose: r.purpose,
      includes: r.includes,
      price: r.amount_cents,
    })) as PlanInfo[],
  }
}

/** Instrumentos exigidos por plano (ex.: instrumentação = 1 osciloscópio + 1 microscópio). */
export async function planRequirements(tx: Tx): Promise<Map<PlanCode, { type: string; quantity: number }[]>> {
  const { rows } = await tx.query('SELECT plan_code, resource_type_code, quantity FROM plan_requirements')
  const map = new Map<PlanCode, { type: string; quantity: number }[]>()
  for (const r of rows) {
    const list = map.get(r.plan_code) ?? []
    list.push({ type: r.resource_type_code, quantity: r.quantity })
    map.set(r.plan_code, list)
  }
  return map
}

export async function instrumentPools(tx: Tx, date: string): Promise<InstrumentPool[]> {
  const { rows } = await tx.query(
    `SELECT t.code AS type, t.name,
            count(r.id)::int AS total,
            count(r.id) FILTER (WHERE m.id IS NOT NULL)::int AS in_maintenance,
            count(r.id) FILTER (WHERE a.id IS NOT NULL)::int AS allocated
       FROM resource_types t
       JOIN resources r ON r.type_code = t.code AND r.active
       LEFT JOIN LATERAL (
         SELECT id FROM maintenance_windows mw
          WHERE mw.resource_id = r.id AND mw.closed_at IS NULL AND $1::date BETWEEN mw.starts_on AND mw.ends_on LIMIT 1
       ) m ON true
       LEFT JOIN allocations a ON a.resource_id = r.id AND a.business_date = $1 AND a.status IN ('bloqueada', 'ativa')
      WHERE NOT t.is_station
      GROUP BY t.code, t.name ORDER BY t.code`,
    [date],
  )
  return rows.map((r) => ({
    type: r.type,
    name: r.name,
    total: r.total,
    inMaintenance: r.in_maintenance,
    allocated: r.allocated,
    // Um instrumento em manutenção pode ter alocação antiga sinalizada; não conta como livre.
    free: Math.max(0, r.total - r.in_maintenance - r.allocated),
  }))
}

const POOL_REASON: Record<string, string> = {
  osciloscopio: 'O osciloscópio já está reservado ou em manutenção nessa data.',
  microscopio: 'O microscópio já está reservado ou em manutenção nessa data.',
}

export async function loadCatalog(date: string, equipment?: EquipmentFilter | null): Promise<CatalogResult> {
  return withTx({ kind: 'sistema' }, async (tx) => {
    await tx.query('SELECT app.release_expired_holds()')
    const settings = await loadSettings(tx)
    const now = await dbNow(tx)
    const dateCheck = checkBookableDate(date, now, settings)
    const prices = await currentPrices(tx)
    const reqs = await planRequirements(tx)
    const pools = await instrumentPools(tx, date)
    const poolFree = new Map(pools.map((p) => [p.type, p.free]))

    const { rows } = await tx.query(
      `SELECT r.id, r.code, r.name, r.description, r.max_plan_tier, r.authorized_software, r.restrictions,
              m.reason AS maintenance_reason,
              EXISTS (SELECT 1 FROM allocations a WHERE a.resource_id = r.id AND a.business_date = $1
                       AND a.status IN ('bloqueada', 'ativa')) AS occupied
         FROM resources r
         JOIN resource_types t ON t.code = r.type_code AND t.is_station
         LEFT JOIN LATERAL (
           SELECT reason FROM maintenance_windows mw
            WHERE mw.resource_id = r.id AND mw.closed_at IS NULL AND $1::date BETWEEN mw.starts_on AND mw.ends_on LIMIT 1
         ) m ON true
        WHERE r.active
        ORDER BY r.code`,
      [date],
    )

    const minTier = equipment ? EQUIPMENT_FILTERS[equipment].minTier : 1
    const stations: StationAvailability[] = rows
      .filter((r) => r.max_plan_tier >= minTier)
      .map((r) => {
        const plans: PlanAvailability[] = PLAN_CODES.filter((p) => PLAN_TIER[p] >= minTier).map((plan) => {
          if (PLAN_TIER[plan] > r.max_plan_tier) {
            return { plan, status: 'incompativel', reason: 'Esta estação não comporta este plano.' }
          }
          if (r.maintenance_reason) return { plan, status: 'manutencao', reason: `Estação em manutenção: ${r.maintenance_reason}` }
          if (r.occupied) return { plan, status: 'ocupada', reason: 'Estação já reservada nessa data.' }
          for (const need of reqs.get(plan) ?? []) {
            if ((poolFree.get(need.type) ?? 0) < need.quantity) {
              return { plan, status: 'sem_instrumento', reason: POOL_REASON[need.type] ?? 'Instrumento indisponível nessa data.' }
            }
          }
          return { plan, status: 'disponivel' }
        })
        return {
          id: r.id,
          code: r.code,
          name: r.name,
          description: r.description,
          maxTier: r.max_plan_tier,
          software: r.authorized_software,
          restrictions: r.restrictions,
          inMaintenance: Boolean(r.maintenance_reason),
          maintenanceReason: r.maintenance_reason,
          occupied: r.occupied,
          plans,
        }
      })

    return {
      date,
      dateCheck,
      settings,
      serverNow: now.toISOString(),
      priceVersionLabel: prices.label,
      plans: prices.plans,
      stations,
      pools,
    }
  })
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
