import { type Cents, assertCents } from './money'

export type ViabilityInput = {
  stations: number
  operatingDays: number
  soldDailies: number
  averageRevenue: Cents
  averageVariableCost: Cents
  monthlyFixedCosts: Cents
  /** Diárias efetivamente ofertadas (quando menor que a capacidade teórica). */
  offeredDailies?: number
}

export type ViabilityResult = {
  capacity: number
  offered: number
  occupancy: number | null           // 0..1; null se não houver oferta
  contributionPerDaily: Cents
  totalContribution: Cents
  operatingResult: Cents
  breakEvenDailies: number | null     // null se a contribuição não for positiva
  breakEvenOccupancy: number | null
  coversFixedCosts: boolean
  warnings: string[]
}

function nonNegInt(n: number, label: string) {
  if (!Number.isInteger(n) || n < 0) throw new RangeError(`${label} deve ser inteiro não negativo`)
}

export function computeViability(i: ViabilityInput): ViabilityResult {
  nonNegInt(i.stations, 'estações')
  nonNegInt(i.operatingDays, 'dias')
  nonNegInt(i.soldDailies, 'diárias vendidas')
  assertCents(i.averageRevenue)
  assertCents(i.averageVariableCost)
  assertCents(i.monthlyFixedCosts)

  const warnings: string[] = []
  const capacity = i.stations * i.operatingDays
  const offered = i.offeredDailies ?? capacity
  nonNegInt(offered, 'diárias ofertadas')
  if (offered > capacity) warnings.push('A oferta informada excede a capacidade teórica.')
  if (i.soldDailies > offered) warnings.push('Há mais diárias vendidas do que ofertadas.')

  const occupancy = offered > 0 ? i.soldDailies / offered : null
  if (occupancy === null) warnings.push('Sem diárias ofertadas: ocupação indefinida.')

  const contributionPerDaily = i.averageRevenue - i.averageVariableCost
  const totalContribution = contributionPerDaily * i.soldDailies
  const operatingResult = totalContribution - i.monthlyFixedCosts

  let breakEvenDailies: number | null = null
  if (contributionPerDaily > 0) {
    breakEvenDailies = Math.ceil(i.monthlyFixedCosts / contributionPerDaily)
  } else {
    warnings.push('A margem por diária é zero ou negativa: nenhum volume cobre os custos fixos.')
  }
  const breakEvenOccupancy = breakEvenDailies !== null && offered > 0 ? breakEvenDailies / offered : null
  if (breakEvenDailies !== null && breakEvenDailies > offered) {
    warnings.push('A margem é insuficiente para cobrir os fixos mesmo com ocupação total.')
  }

  return {
    capacity,
    offered,
    occupancy,
    contributionPerDaily,
    totalContribution,
    operatingResult,
    breakEvenDailies,
    breakEvenOccupancy,
    coversFixedCosts: operatingResult >= 0,
    warnings,
  }
}

const pct = new Intl.NumberFormat('pt-BR', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 })
export function formatPercent(ratio: number | null): string {
  return ratio === null ? '—' : pct.format(ratio)
}
