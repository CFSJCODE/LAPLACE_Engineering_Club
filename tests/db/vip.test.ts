import { describe, it, expect, beforeAll } from 'vitest'
import { resetTestDb, userByEmail, futureDates } from './helpers'
import { subscribeVip, vipStatus, activeMembership } from '@/server/memberships'
import { simulateProviderEvent } from '@/server/payments/service'
import { createHold } from '@/server/bookings'
import { financeReport } from '@/server/finance'
import { db } from '@/server/firebase'
import { businessToday } from '@/domain/dates'
import type { SessionUser } from '@/server/auth/service'

let bruno: SessionUser
let financeiro: SessionUser
let dates: string[]

beforeAll(async () => {
  await resetTestDb()
  bruno = await userByEmail('bruno@demo.laplace.test')
  financeiro = await userByEmail('financeiro@demo.laplace.test')
  dates = futureDates(9)
})

describe('assinatura VIP', () => {
  it('só ativa com o pagamento confirmado pelo provedor', async () => {
    const co = await subscribeVip(bruno, 'vip-mensal', 'pix')
    expect(co.amount).toBe(219000)
    expect(await activeMembership(bruno.id)).toBeNull()
    await simulateProviderEvent(bruno, co.chargeId, 'aprovar')
    const st = await vipStatus(bruno)
    expect(st?.membership.status).toBe('ativa')
    expect(st?.creditsLeft).toBe(6)
    await expect(subscribeVip(bruno, 'vip-anual', 'pix')).rejects.toMatchObject({ code: 'ESTADO_INVALIDO' })
  })

  it('crédito confirma a diária sem cobrança, em qualquer plano', async () => {
    const { bookingId } = await createHold(bruno, { stationId: 'BC-02', date: dates[4]!, plan: 'bancada', policyAccepted: true })
    const b = (await db().collection('bookings').doc(bookingId).get()).data()!
    expect(b.status).toBe('confirmada')
    expect(b.baseAmount).toBe(0)
    expect(b.vipCreditValue).toBe(43900)

    const { bookingId: proj } = await createHold(bruno, { stationId: 'PC-01', date: dates[5]!, plan: 'projeto', policyAccepted: true })
    const p = (await db().collection('bookings').doc(proj).get()).data()!
    expect(p.status).toBe('confirmada')
    expect(p.vipCreditValue).toBe(36900)
  })

  it('depois dos créditos do ciclo, desconto; e quem escolhe pagar guarda o crédito', async () => {
    const m = await activeMembership(bruno.id)
    const sameCycle = dates.filter((d) => d < m!.endDate!)
    const used = (await vipStatus(bruno))!.creditsUsed
    const paid = await createHold(bruno, { stationId: 'PC-02', date: sameCycle[6]!, plan: 'projeto', policyAccepted: true, useCredit: false })
    expect((await db().collection('bookings').doc(paid.bookingId).get()).get('baseAmount')).toBe(31365)
    expect((await vipStatus(bruno))!.creditsUsed).toBe(used)
  })

  it('faturamento reconhece a parcela da assinatura e o custo das diárias por crédito', async () => {
    const today = businessToday(new Date())
    const { report } = await financeReport(financeiro, today, dates[8]!)
    expect(report.assinaturas).toBe(219000)
    expect(report.diarias).toBeGreaterThanOrEqual(2)
  })
})
