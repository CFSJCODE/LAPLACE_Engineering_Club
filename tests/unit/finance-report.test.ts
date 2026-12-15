import { describe, expect, it } from 'vitest'
import { computeFinanceReport, DEFAULT_FINANCE_PARAMS, type ReportCharge } from '@/domain/finance-report'

const base: Omit<ReportCharge, 'amount' | 'bookingId' | 'plan' | 'businessDate'> = {
  method: 'pix',
  purpose: 'diaria',
  paid: true,
  refunded: false,
  sold: true,
}

describe('relatório financeiro', () => {
  it('soma receita, deduz imposto, taxa e custo variável uma vez por diária', () => {
    const charges: ReportCharge[] = [
      { ...base, amount: 36900, bookingId: 'a', plan: 'bancada', businessDate: '2026-12-14' },
      // upgrade da mesma reserva: a diária final é Bancada, o custo variável conta uma vez
      { ...base, amount: 2000, purpose: 'upgrade', method: 'cartao', bookingId: 'a', plan: 'bancada', businessDate: '2026-12-14' },
      { ...base, amount: 36900, bookingId: 'b', plan: 'projeto', businessDate: '2026-12-15' },
      // não entra: pendente, reserva não vendida
      { ...base, amount: 40900, paid: false, bookingId: 'c', plan: 'bancada', businessDate: '2026-12-15' },
      { ...base, amount: 36900, sold: false, bookingId: 'd', plan: 'projeto', businessDate: '2026-12-15' },
      // estornada: só aparece no total estornado
      { ...base, amount: 38900, paid: false, refunded: true, sold: false, bookingId: 'e', plan: 'bancada', businessDate: '2026-12-15' },
    ]
    const r = computeFinanceReport(charges, '2026-12-14', '2026-12-15')
    expect(r.receitaBruta).toBe(75800)
    expect(r.impostos).toBe(4548) // 6%
    expect(r.taxas).toBe(Math.round(36900 * 0.0099) * 2 + Math.round(2000 * 0.0498))
    expect(r.custoVariavel).toBe(DEFAULT_FINANCE_PARAMS.variableCost.bancada + DEFAULT_FINANCE_PARAMS.variableCost.projeto)
    expect(r.diarias).toBe(2)
    expect(r.ticketMedio).toBe(37900)
    expect(r.upgrades).toBe(2000)
    expect(r.estornado).toBe(38900)
    expect(r.custoFixo).toBe(Math.round((DEFAULT_FINANCE_PARAMS.fixedMonthly * 2) / 30.4375))
    expect(r.resultado).toBe(r.receitaBruta - r.impostos - r.taxas - r.custoVariavel - r.custoFixo)
    expect(r.serie).toEqual([
      { date: '2026-12-14', receita: 38900, diarias: 1 },
      { date: '2026-12-15', receita: 36900, diarias: 1 },
    ])
    expect(r.porPlano.find((p) => p.plan === 'bancada')).toMatchObject({ diarias: 1, receita: 38900 })
    expect(r.porMetodo.find((m) => m.method === 'cartao')?.receita).toBe(2000)
  })

  it('sem vendas a margem é indefinida e o resultado é o custo fixo negativo', () => {
    const r = computeFinanceReport([], '2026-12-01', '2026-12-31')
    expect(r.margem).toBeNull()
    expect(r.ticketMedio).toBeNull()
    expect(r.resultado).toBe(-r.custoFixo)
    expect(r.serie).toHaveLength(31)
  })
})
