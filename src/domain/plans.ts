export const PLAN_CODES = ['projeto', 'bancada'] as const
export type PlanCode = (typeof PLAN_CODES)[number]

export const PLAN_TIER: Record<PlanCode, 1 | 2> = { projeto: 1, bancada: 2 }

export const PLAN_LABEL: Record<PlanCode, string> = {
  projeto: 'Projeto',
  bancada: 'Execução e Testes',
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
  osciloscopio: { label: 'Osciloscópio', minTier: 2 },
  gerador: { label: 'Gerador de funções', minTier: 2 },
  'ar-quente': { label: 'Estação de ar quente', minTier: 2 },
  microscopio: { label: 'Microscópio', minTier: 2 },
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
