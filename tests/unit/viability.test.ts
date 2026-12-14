import { describe, it, expect } from 'vitest'
import { computeViability, formatPercent } from '@/domain/viability'

describe('viabilidade (cenário independente da proposta, página 7)', () => {
  const base = {
    stations: 8,
    operatingDays: 22,
    soldDailies: 100,
    averageRevenue: 10900,
    averageVariableCost: 2000,
    monthlyFixedCosts: 890000,
  }

  it('capacidade 176, ocupação 56,8%, contribuição R$ 89 e saldo zero', () => {
    const r = computeViability(base)
    expect(r.capacity).toBe(176)
    expect(formatPercent(r.occupancy)).toBe('56,8%')
    expect(r.contributionPerDaily).toBe(8900)
    expect(r.operatingResult).toBe(0)
    expect(r.breakEvenDailies).toBe(100)
    expect(r.coversFixedCosts).toBe(true)
  })

  it('com 150 diárias ofertadas a ocupação passa a 66,7%', () => {
    const r = computeViability({ ...base, offeredDailies: 150 })
    expect(formatPercent(r.occupancy)).toBe('66,7%')
    expect(formatPercent(r.breakEvenOccupancy)).toBe('66,7%')
  })

  it('70 e 130 diárias geram −R$ 2.670 e +R$ 2.670', () => {
    expect(computeViability({ ...base, soldDailies: 70 }).operatingResult).toBe(-267000)
    expect(computeViability({ ...base, soldDailies: 130 }).operatingResult).toBe(267000)
  })

  it('evita divisão por zero quando não há oferta', () => {
    const r = computeViability({ ...base, stations: 0, soldDailies: 0 })
    expect(r.occupancy).toBeNull()
    expect(r.breakEvenOccupancy).toBeNull()
    expect(r.warnings.join(' ')).toMatch(/ocupação indefinida/)
  })

  it('indica margem insuficiente quando a contribuição não é positiva', () => {
    const r = computeViability({ ...base, averageVariableCost: 10900 })
    expect(r.breakEvenDailies).toBeNull()
    expect(r.coversFixedCosts).toBe(false)
    expect(r.warnings.join(' ')).toMatch(/nenhum volume cobre/)
  })

  it('indica quando nem a ocupação total cobre os fixos', () => {
    const r = computeViability({ ...base, offeredDailies: 80, soldDailies: 80 })
    expect(r.warnings.join(' ')).toMatch(/mesmo com ocupação total/)
  })
})
