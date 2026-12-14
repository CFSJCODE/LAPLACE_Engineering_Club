import { describe, it, expect } from 'vitest'
import { buildVisitStatement, upgradeAdditional, outstandingBalance, markupPrice, type PriceTable } from '@/domain/pricing'
import { formatBRL } from '@/domain/money'

const prices: PriceTable = { projeto: 6900, bancada: 10900, instrumentacao: 15900 }

describe('upgradeAdditional', () => {
  it('cobra apenas a diferença entre destino e créditos reconhecidos', () => {
    expect(upgradeAdditional(10900, 6900)).toBe(4000)
    expect(upgradeAdditional(15900, 10900)).toBe(5000)
  })
  it('nunca fica negativo', () => {
    expect(upgradeAdditional(10900, 15900)).toBe(0)
  })
  it('rejeita valores fracionários', () => {
    expect(() => upgradeAdditional(109.5, 69)).toThrow(RangeError)
  })
})

describe('cenário obrigatório da proposta (página 6)', () => {
  const statement = buildVisitStatement({
    prices,
    originalPlan: 'projeto',
    upgrades: ['bancada', 'instrumentacao'],
    extras: [
      { kind: 'componentes', label: 'Componentes retirados', amount: markupPrice(1000, 10) },
      { kind: 'fabricacao', label: 'Impressão 3D aprovada', amount: 3800 },
    ],
  })

  it('Projeto R$ 69 + upgrade R$ 40 + upgrade R$ 50 = diária final R$ 159', () => {
    expect(statement.lines.slice(0, 3).map((l) => l.amount)).toEqual([6900, 4000, 5000])
    expect(statement.dailySubtotal).toBe(15900)
    expect(statement.dailySubtotal).toBe(prices.instrumentacao)
  })

  it('componentes R$ 11 (lote de R$ 10 com 10%) e impressão R$ 38 somam R$ 208', () => {
    expect(markupPrice(1000, 10)).toBe(1100)
    expect(statement.extrasSubtotal).toBe(4900)
    expect(statement.total).toBe(20800)
    expect(formatBRL(statement.total)).toBe('R$ 208,00')
  })

  it('cenário A: com R$ 69 pagos restam R$ 139', () => {
    expect(outstandingBalance(statement.total, 6900)).toBe(13900)
  })

  it('cenário B: com a diária inteira quitada restam R$ 49', () => {
    expect(outstandingBalance(statement.total, statement.dailySubtotal)).toBe(4900)
  })

  it('upgrade para nível igual ou inferior é recusado', () => {
    expect(() => buildVisitStatement({ prices, originalPlan: 'bancada', upgrades: ['projeto'] })).toThrow(/subir de nível/)
  })
})
