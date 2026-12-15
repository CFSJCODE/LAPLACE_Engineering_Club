import { describe, expect, it } from 'vitest'
import { addMonths, vipCycle, vipEndDate, vipQuote, effectiveDailyPrice, type VipTerms } from '@/domain/membership'

const prices = { projeto: 36900, bancada: 43900 }
const mensal: VipTerms = { name: 'VIP Mensal', price: 219000, months: 1, creditsPerCycle: 6, creditPlan: 'bancada', discount: 0.15, horizonDays: 90 }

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
  it('crédito cobre a diária inteira nos dois planos', () => {
    expect(vipQuote(prices, 'bancada', mensal, 3)).toEqual({ amount: 0, usesCredit: true, creditValue: 43900, discountAmount: 0 })
    expect(vipQuote(prices, 'projeto', mensal, 1)).toMatchObject({ amount: 0, creditValue: 36900 })
  })
  it('sem crédito, desconto na diária', () => {
    expect(vipQuote(prices, 'bancada', mensal, 0)).toEqual({ amount: 37315, usesCredit: false, creditValue: 0, discountAmount: 6585 })
  })
  it('custo por diária inclusa', () => {
    expect(effectiveDailyPrice(mensal)).toBe(36500)
    expect(effectiveDailyPrice({ ...mensal, price: 2190000, months: 12 })).toBe(30417)
  })
})
