import { describe, it, expect, beforeAll } from 'vitest'
import { resetTestDb, userByEmail, futureDates, docs } from './helpers'
import { createHold } from '@/server/bookings'
import { startBookingCharge, simulateProviderEvent } from '@/server/payments/service'
import { adminOverview, createPriceVersion, listAudit, listBookings, listUsers, saveFinanceParams, setUserRole, loadFinanceParams } from '@/server/admin'
import { financeReport } from '@/server/finance'
import { currentPriceVersion } from '@/server/catalog'
import { db } from '@/server/firebase'
import { addDays, businessToday } from '@/domain/dates'
import type { SessionUser } from '@/server/auth/service'

let admin: SessionUser
let ana: SessionUser
let financeiro: SessionUser
let recepcao: SessionUser
let dates: string[]

beforeAll(async () => {
  await resetTestDb()
  admin = await userByEmail('admin@demo.laplace.test')
  ana = await userByEmail('ana@demo.laplace.test')
  financeiro = await userByEmail('financeiro@demo.laplace.test')
  recepcao = await userByEmail('recepcao@demo.laplace.test')
  dates = futureDates(3)
})

describe('painel de administração', () => {
  it('só a administração abre as áreas de admin', async () => {
    await expect(adminOverview(financeiro)).rejects.toMatchObject({ code: 'SEM_PERMISSAO' })
    await expect(listUsers(recepcao)).rejects.toMatchObject({ code: 'SEM_PERMISSAO' })
    await expect(listAudit(ana)).rejects.toMatchObject({ code: 'SEM_PERMISSAO' })
    const o = await adminOverview(admin)
    expect(o.stations).toBeGreaterThan(0)
    expect(o.customers).toBeGreaterThan(0)
  })

  it('troca papel com registro e nunca o da própria conta', async () => {
    await expect(setUserRole(admin, admin.id, 'cliente')).rejects.toMatchObject({ code: 'SEM_PERMISSAO' })
    await expect(setUserRole(admin, ana.id, 'dono')).rejects.toMatchObject({ code: 'ENTRADA_INVALIDA' })
    await setUserRole(admin, ana.id, 'operacao')
    expect((await db().collection('users').doc(ana.id).get()).get('role')).toBe('operacao')
    const log = await docs<{ data: { de: string; para: string } }>('auditLog', ['action', '==', 'papel_alterado'], ['entityId', '==', ana.id])
    expect(log.at(-1)?.data).toMatchObject({ de: 'cliente', para: 'operacao' })
    await setUserRole(admin, ana.id, 'cliente')
  })

  it('nova tabela de preços: não começa no passado, mantém a ordem dos planos e vale na data', async () => {
    const today = businessToday(new Date())
    const base = { label: 'Teste', note: '', projeto: '380,00', bancada: '400,00', instrumentacao: '420,00' }
    await expect(createPriceVersion(admin, { ...base, validFrom: addDays(today, -1) })).rejects.toMatchObject({ code: 'DATA_INVALIDA' })
    await expect(createPriceVersion(admin, { ...base, validFrom: today, bancada: '300,00' })).rejects.toMatchObject({ code: 'ENTRADA_INVALIDA' })
    await expect(createPriceVersion(financeiro, { ...base, validFrom: today })).rejects.toMatchObject({ code: 'SEM_PERMISSAO' })

    const before = await currentPriceVersion()
    await createPriceVersion(admin, { ...base, validFrom: addDays(today, 30) })
    expect((await currentPriceVersion()).id).toBe(before.id) // programada, ainda não vale
    const id = await createPriceVersion(admin, { ...base, validFrom: today })
    const now = await currentPriceVersion()
    expect(now.id).toBe(id)
    expect(now.prices).toEqual({ projeto: 38000, bancada: 40000, instrumentacao: 42000 })
  })

  it('lista reservas com busca e faturamento usa os parâmetros de custo salvos', async () => {
    const date = dates[2]!
    const { bookingId } = await createHold(ana, { stationId: 'PC-02', date, plan: 'projeto', policyAccepted: true })
    const charge = await startBookingCharge(ana, bookingId, 'pix')
    await simulateProviderEvent(ana, charge.chargeId, 'aprovar')

    const found = await listBookings(admin, { from: date, to: date, q: 'ana@demo' })
    expect(found.map((b) => b.id)).toContain(bookingId)

    await saveFinanceParams(admin, { taxRate: '10', feePix: '0', feeCartao: '5', fixedMonthly: '0,01', var_projeto: '10,00', var_bancada: '20,00', var_instrumentacao: '30,00' })
    expect((await loadFinanceParams()).taxRate).toBeCloseTo(0.1)
    const { report } = await financeReport(financeiro, date, date)
    const amount = report.porPlano.find((p) => p.plan === 'projeto')!.receita
    expect(amount).toBeGreaterThan(0)
    expect(report.impostos).toBe(Math.round(report.receitaBruta * 0.1))
    expect(report.taxas).toBe(0)
    expect(report.custoVariavel).toBe(report.porPlano.reduce((s, p) => s + p.diarias * ({ projeto: 1000, bancada: 2000, instrumentacao: 3000 } as const)[p.plan], 0))
    await expect(financeReport(recepcao, date, date)).rejects.toMatchObject({ code: 'SEM_PERMISSAO' })
  })
})
