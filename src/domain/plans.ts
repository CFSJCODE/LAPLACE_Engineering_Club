export const PLAN_CODES = ['projeto', 'bancada', 'instrumentacao'] as const
export type PlanCode = (typeof PLAN_CODES)[number]

export const PLAN_TIER: Record<PlanCode, 1 | 2 | 3> = { projeto: 1, bancada: 2, instrumentacao: 3 }

export const PLAN_LABEL: Record<PlanCode, string> = {
  projeto: 'Projeto',
  bancada: 'Bancada',
  instrumentacao: 'Instrumentação',
}

export function isPlanCode(v: unknown): v is PlanCode {
  return typeof v === 'string' && (PLAN_CODES as readonly string[]).includes(v)
}

/** Equipamentos pesquisáveis no catálogo e o plano mínimo que os inclui. */
export const EQUIPMENT_FILTERS = {
  workstation: { label: 'Workstation e monitor', minTier: 1 },
  'ferro-de-solda': { label: 'Ferro de solda', minTier: 2 },
  fonte: { label: 'Fonte de bancada', minTier: 2 },
  multimetro: { label: 'Multímetro', minTier: 2 },
  osciloscopio: { label: 'Osciloscópio', minTier: 3 },
  microscopio: { label: 'Microscópio', minTier: 3 },
} as const

export type EquipmentFilter = keyof typeof EQUIPMENT_FILTERS

export function isEquipmentFilter(v: unknown): v is EquipmentFilter {
  return typeof v === 'string' && v in EQUIPMENT_FILTERS
}

/** Plano mais barato que inclui o equipamento pedido. */
export function minimumPlanFor(equipment: EquipmentFilter): PlanCode {
  const tier = EQUIPMENT_FILTERS[equipment].minTier
  return PLAN_CODES[tier - 1]!
}
