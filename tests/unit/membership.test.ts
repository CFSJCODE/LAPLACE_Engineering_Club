import { describe, expect, it } from 'vitest'
import { addMonths, vipCycle, vipEndDate, vipQuote, effectiveDailyPrice, type VipTerms } from '@/domain/membership'

const prices = { projeto: 36900, bancada: 39900, instrumentacao: 45900 }
const mensal: VipTerms = { name: 'VIP Mensal', price: 199000, months: 1, creditsPerCycle: 6, creditPlan: 'bancada', discount: 0.15, horizonDays: 90 }

describe('VIP', () => {
  it('ciclos mensais presos ao fim do mês', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28')
    expect(addMonths('2026-12-15', 12)).toBe('2027-12-15')
    expect(vipEndDate('2026-12-15', 1)).toBe('2027-01-15')
    expect(vipCycle('2026-12-15', '2026-12-15')).toBe(0)
    expect(vipCycle('2026-12-15', '2027-01-14')).toBe(0)
    expect(vipCycle('2026-12-15', '2027-01-15')).toBe(1)
    expect(vipCycle('2026-12-15', '2027-11-20')).toBe(11)
  })
  it('crédito cobre até Bancada; Instrumentação paga a diferença com desconto', () => {
    expect(vipQuote(prices, 'bancada', mensal, 3)).toEqual({ amount: 0, usesCredit: true, creditValue: 39900, discountAmount: 0 })
    expect(vipQuote(prices, 'projeto', mensal, 1)).toMatchObject({ amount: 0, creditValue: 36900 })
    expect(vipQuote(prices, 'instrumentacao', mensal, 1)).toEqual({ amount: 5100, usesCredit: true, creditValue: 39900, discountAmount: 900 })
  })
  it('sem crédito, desconto na diária', () => {
    expect(vipQuote(prices, 'bancada', mensal, 0)).toEqual({ amount: 33915, usesCredit: false, creditValue: 0, discountAmount: 5985 })
  })
  it('custo por diária inclusa', () => {
    expect(effectiveDailyPrice(mensal)).toBe(33167)
    expect(effectiveDailyPrice({ ...mensal, price: 1990000, months: 12 })).toBe(27639)
  })
})
