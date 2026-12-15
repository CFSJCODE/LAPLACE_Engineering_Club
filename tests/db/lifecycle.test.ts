import { describe, it, expect, beforeAll } from 'vitest'
import { resetTestDb, userByEmail, futureDates, docs, browserGet, browserPatch } from './helpers'
import { createHold, cancelBooking, getBooking, listMyBookings } from '@/server/bookings'
import { startBookingCharge, processWebhook, simulateProviderEvent, demoExpireHold, simulateLatePayment, simulateRefundConfirmation } from '@/server/payments/service'
import { signPayload } from '@/server/payments/provider'
import { requestUpgrade } from '@/server/upgrades'
import { openMaintenance, closeMaintenance, checkEquipment } from '@/server/operations'
import { loadCatalog } from '@/server/catalog'
import { financeOverview } from '@/server/finance'
import { releaseExpiredHolds } from '@/server/sweeper'
import { db } from '@/server/firebase'
import type { SessionUser } from '@/server/auth/service'

let ana: SessionUser
let bruno: SessionUser
let recepcao: SessionUser
let financeiro: SessionUser
let dates: string[]

beforeAll(async () => {
  await resetTestDb()
  ana = await userByEmail('ana@demo.laplace.test')
  bruno = await userByEmail('bruno@demo.laplace.test')
  recepcao = await userByEmail('recepcao@demo.laplace.test')
  financeiro = await userByEmail('financeiro@demo.laplace.test')
  dates = futureDates(12)
})

const st = (code: string) => code

async function holdAndPay(user: SessionUser, station: string, date: string, plan: 'projeto' | 'bancada' | 'instrumentacao') {
  const { bookingId } = await createHold(user, { stationId: st(station), date, plan, policyAccepted: true })
  const charge = await startBookingCharge(user, bookingId, 'pix')
  const res = await simulateProviderEvent(user, charge.chargeId, 'aprovar')
  return { bookingId, chargeId: charge.chargeId, res }
}

describe('pagamento e confirmação', () => {
  it('confirma a reserva somente pelo evento assinado e ativa as alocações', async () => {
    const date = dates[1]!
    const { bookingId } = await createHold(ana, { stationId: st('BC-02'), date, plan: 'bancada', policyAccepted: true })
    let b = (await getBooking(ana, bookingId))!
    expect(b.status).toBe('aguardando_pagamento')
    expect(b.baseAmount).toBe(39900)
    expect(new Date(b.holdExpiresAt).getTime() - new Date(b.createdAt).getTime()).toBeCloseTo(10 * 60_000, -4)

    const charge = await startBookingCharge(ana, bookingId, 'pix')
    expect(charge.amount).toBe(39900)
    expect(charge.pixCopyPaste).toContain('SIMULADO')
    // Mesmo pedido repetido reaproveita a cobrança pendente.
    expect((await startBookingCharge(ana, bookingId, 'pix')).chargeId).toBe(charge.chargeId)

    const r = await simulateProviderEvent(ana, charge.chargeId, 'aprovar')
    expect(r.outcome).toBe('confirmada')
    b = (await getBooking(ana, bookingId))!
    expect(b.status).toBe('confirmada')
    expect(b.resources.every((x) => x.status === 'ativa')).toBe(true)
    expect(b.visit?.status).toBe('agendada')

    // Evento duplicado (mesmo id) e novo evento pago para a mesma cobrança: nenhum lançamento extra.
    expect((await simulateProviderEvent(ana, charge.chargeId, 'reenviar')).outcome).toBe('duplicado')
    expect((await simulateProviderEvent(ana, charge.chargeId, 'aprovar')).outcome).toBe('ja_processada')
    const paid = (await docs<{ status: string }>('charges', ['bookingId', '==', bookingId])).filter((c) => c.status === 'paga')
    expect(paid).toHaveLength(1)
  })

  it('rejeita evento sem assinatura válida', async () => {
    const raw = JSON.stringify({ id: 'sim_evt_forjado_1', type: 'charge.paid', created: Math.floor(Date.now() / 1000), data: { charge_id: 'x', amount_cents: 1, currency: 'BRL' } })
    await expect(processWebhook(raw, 't=1,v1=00')).rejects.toMatchObject({ code: 'ASSINATURA_INVALIDA' })
    await expect(processWebhook(raw, null)).rejects.toMatchObject({ code: 'ASSINATURA_INVALIDA' })
    const tampered = raw.replace('"amount_cents":1', '"amount_cents":2')
    await expect(processWebhook(tampered, signPayload(raw))).rejects.toMatchObject({ code: 'ASSINATURA_INVALIDA' })
  })

  it('valor divergente vai para conciliação e não confirma', async () => {
    const date = dates[2]!
    const { bookingId } = await createHold(ana, { stationId: st('PC-02'), date, plan: 'projeto', policyAccepted: true })
    const charge = await startBookingCharge(ana, bookingId, 'cartao')
    expect((await simulateProviderEvent(ana, charge.chargeId, 'valor_errado')).outcome).toBe('valor_divergente')
    const b = (await getBooking(ana, bookingId))!
    expect(b.status).toBe('aguardando_pagamento')
    expect(b.charges[0]!.status).toBe('em_conciliacao')
  })

  it('recusa mantém o bloqueio e permite nova tentativa', async () => {
    const date = dates[3]!
    const { bookingId } = await createHold(ana, { stationId: st('PC-02'), date, plan: 'projeto', policyAccepted: true })
    const c1 = await startBookingCharge(ana, bookingId, 'cartao')
    expect((await simulateProviderEvent(ana, c1.chargeId, 'recusar')).outcome).toBe('recusada')
    const c2 = await startBookingCharge(ana, bookingId, 'pix')
    expect(c2.chargeId).not.toBe(c1.chargeId)
    expect((await simulateProviderEvent(ana, c2.chargeId, 'aprovar')).outcome).toBe('confirmada')
  })
})

describe('expiração e pagamento tardio', () => {
  it('libera os recursos ao expirar e não reativa a vaga com pagamento tardio', async () => {
    const date = dates[4]!
    const { bookingId } = await createHold(ana, { stationId: st('BC-02'), date, plan: 'instrumentacao', policyAccepted: true })
    const charge = await startBookingCharge(ana, bookingId, 'pix')
    await demoExpireHold(ana, bookingId)

    let b = (await getBooking(ana, bookingId))!
    expect(b.status).toBe('expirada')
    expect(b.resources.every((r) => r.status === 'liberada')).toBe(true)

    // Outra pessoa obtém o osciloscópio liberado.
    const other = await createHold(bruno, { stationId: st('BC-03'), date, plan: 'instrumentacao', policyAccepted: true })
    expect(other.bookingId).toBeTruthy()

    const late = await simulateLatePayment(ana, charge.chargeId)
    expect(late.outcome).toBe('conciliacao')
    b = (await getBooking(ana, bookingId))!
    expect(b.status).toBe('expirada')
    expect(b.charges[0]!.status).toBe('em_conciliacao')
    const cases = await docs<{ reason: string }>('reconciliationCases', ['chargeId', '==', charge.chargeId])
    expect(cases.map((c) => c.reason)).toEqual(['pagamento_tardio'])
    const osc = (await db().doc(`allocations/OSC-01__${date}`).get()).data()
    expect(osc?.bookingId).toBe(other.bookingId)
  })

  it('expira bloqueios vencidos pela varredura do servidor, sem navegador', async () => {
    const date = dates[5]!
    const { bookingId } = await createHold(ana, { stationId: st('PC-02'), date, plan: 'projeto', policyAccepted: true })
    await db().doc(`bookings/${bookingId}`).update({ holdExpiresAt: Date.now() - 1000 })
    await db().doc(`allocations/PC-02__${date}`).update({ expiresAt: Date.now() - 1000 })
    expect(await releaseExpiredHolds()).toBeGreaterThanOrEqual(1)
    const b = (await db().doc(`bookings/${bookingId}`).get()).data()!
    expect(b.status).toBe('expirada')
    expect((await db().doc(`allocations/PC-02__${date}`).get()).exists).toBe(false)
  })

  it('a máquina de estados recusa transição inválida (reserva expirada não volta a confirmar)', async () => {
    const [expired] = await docs('bookings', ['status', '==', 'expirada'])
    await expect(cancelBooking(ana, expired!._id, 'tentativa')).rejects.toMatchObject({ code: 'ESTADO_INVALIDO' })
    await expect(startBookingCharge(ana, expired!._id, 'pix')).rejects.toMatchObject({ code: 'BLOQUEIO_EXPIRADO' })
  })
})

describe('cancelamento', () => {
  it('registra motivo, libera a agenda e acompanha o estorno até a confirmação', async () => {
    const date = dates[6]!
    const { bookingId, chargeId } = await holdAndPay(ana, 'BC-02', date, 'bancada')
    const r = await cancelBooking(ana, bookingId, 'Mudança de cronograma')
    expect(r.refund?.amount).toBe(39900)
    let b = (await getBooking(ana, bookingId))!
    expect(b.status).toBe('cancelada')
    expect(b.cancelReason).toBe('Mudança de cronograma')
    expect(b.resources.every((x) => x.status === 'liberada')).toBe(true)
    expect(b.charges[0]!.status).toBe('estorno_pendente')
    expect(b.visit?.status).toBe('nao_realizada')

    expect((await simulateRefundConfirmation(financeiro, chargeId)).outcome).toBe('estorno_confirmado')
    b = (await getBooking(ana, bookingId))!
    expect(b.charges[0]!.status).toBe('estornada')
    expect(b.refunds[0]!.status).toBe('confirmado')
    await expect(cancelBooking(ana, bookingId, 'de novo')).rejects.toMatchObject({ code: 'ESTADO_INVALIDO' })
  })
})

describe('manutenção', () => {
  it('sinaliza reservas afetadas e retira o instrumento da disponibilidade', async () => {
    const date = dates[7]!
    const { bookingId } = await holdAndPay(ana, 'BC-02', date, 'instrumentacao')
    const r = await openMaintenance(recepcao, { resourceCode: 'OSC-01', startsOn: date, endsOn: date, reason: 'Ponta de prova danificada' })
    const b = (await getBooking(ana, bookingId))!
    expect(r.affected).toEqual([b.code])
    expect(b.maintenanceAlert).toBe(true)
    expect(b.alerts[0]!.message).toMatch(/OSC-01/)
    await expect(checkEquipment(recepcao, bookingId)).rejects.toMatchObject({ code: 'RECURSO_EM_MANUTENCAO' })

    const nextDate = dates[8]!
    await openMaintenance(recepcao, { resourceCode: 'OSC-01', startsOn: nextDate, endsOn: nextDate, reason: 'Calibração' })
    const cat = await loadCatalog(nextDate, 'osciloscopio')
    expect(cat.stations.every((s) => s.plans.every((p) => p.status !== 'disponivel'))).toBe(true)
    await closeMaintenance(recepcao, 'OSC-01')
    expect((await getBooking(ana, bookingId))!.maintenanceAlert).toBe(false)
  })
})

describe('upgrades (cenário obrigatório)', () => {
  it('Projeto R$ 369 → Bancada +R$ 30 → Instrumentação +R$ 60; reenvio não lança duas vezes', async () => {
    const date = dates[9]!
    const { bookingId } = await holdAndPay(ana, 'BC-02', date, 'projeto')

    const u1 = await requestUpgrade(ana, { bookingId, toPlan: 'bancada', method: 'pix', idempotencyKey: 'up-ana-bancada-1' })
    expect(u1.additional).toBe(3000)
    const again = await requestUpgrade(ana, { bookingId, toPlan: 'bancada', method: 'pix', idempotencyKey: 'up-ana-bancada-1' })
    expect(again.reused).toBe(true)
    await expect(requestUpgrade(ana, { bookingId, toPlan: 'bancada', method: 'pix', idempotencyKey: 'up-ana-bancada-2' }))
      .rejects.toMatchObject({ code: 'COBRANCA_DUPLICADA' })
    let charges = await docs<{ purpose: string; status: string }>('charges', ['bookingId', '==', bookingId], ['purpose', '==', 'upgrade'])
    expect(charges).toHaveLength(1)
    expect((await simulateProviderEvent(ana, charges[0]!._id, 'aprovar')).outcome).toBe('upgrade_aplicado')

    const u2 = await requestUpgrade(ana, { bookingId, toPlan: 'instrumentacao', method: 'pix', idempotencyKey: 'up-ana-instr-1' })
    expect(u2.additional).toBe(6000)
    charges = (await docs<{ purpose: string; status: string }>('charges', ['bookingId', '==', bookingId], ['purpose', '==', 'upgrade'])).filter((c) => c.status === 'pendente')
    expect((await simulateProviderEvent(ana, charges[0]!._id, 'aprovar')).outcome).toBe('upgrade_aplicado')

    const b = (await getBooking(ana, bookingId))!
    expect(b.plan).toBe('instrumentacao')
    expect(b.originalPlan).toBe('projeto')
    const paid = b.charges.filter((c) => c.status === 'paga').reduce((s, c) => s + c.amount, 0)
    expect(paid).toBe(45900)
    expect(b.resources.filter((r) => r.status === 'ativa').map((r) => r.code).sort()).toEqual(['BC-02', 'MIC-01', 'OSC-01'])
    const mine = await listMyBookings(ana)
    expect(mine.find((x) => x.id === bookingId)!.amount).toBe(45900)
  })

  it('upgrade recusado mantém o plano original e libera os recursos extras', async () => {
    const date = dates[10]!
    const { bookingId } = await holdAndPay(ana, 'BC-02', date, 'bancada')
    await requestUpgrade(ana, { bookingId, toPlan: 'instrumentacao', method: 'cartao', idempotencyKey: 'up-ana-recusa-1' })
    const charges = await docs('charges', ['bookingId', '==', bookingId], ['purpose', '==', 'upgrade'])
    expect((await simulateProviderEvent(ana, charges[0]!._id, 'recusar')).outcome).toBe('recusada')
    const b = (await getBooking(ana, bookingId))!
    expect(b.plan).toBe('bancada')
    expect(b.resources.filter((r) => r.status === 'ativa').map((r) => r.code)).toEqual(['BC-02'])
  })

  it('sem instrumento livre, o upgrade é negado e nada muda', async () => {
    const date = dates[11]!
    await holdAndPay(bruno, 'BC-03', date, 'instrumentacao')
    const { bookingId } = await holdAndPay(ana, 'BC-02', date, 'bancada')
    await expect(requestUpgrade(ana, { bookingId, toPlan: 'instrumentacao', method: 'pix', idempotencyKey: 'up-ana-sem-osc' }))
      .rejects.toMatchObject({ code: 'INDISPONIVEL' })
    const b = (await getBooking(ana, bookingId))!
    expect(b.plan).toBe('bancada')
    expect(await docs('upgrades', ['bookingId', '==', bookingId])).toHaveLength(0)
  })
})

describe('isolamento entre contas', () => {
  it('um cliente não vê nem paga a reserva de outro', async () => {
    const [anaBooking] = await docs('bookings', ['customerId', '==', ana.id])
    expect(await getBooking(bruno, anaBooking!._id)).toBeNull()
    expect((await listMyBookings(bruno)).some((b) => b.id === anaBooking!._id)).toBe(false)
    await expect(startBookingCharge(bruno, anaBooking!._id, 'pix')).rejects.toMatchObject({ code: 'NAO_ENCONTRADO' })
    await expect(cancelBooking(bruno, anaBooking!._id, 'não é minha')).rejects.toMatchObject({ code: 'NAO_ENCONTRADO' })
    const [anaCharge] = await docs('charges', ['customerId', '==', ana.id])
    await expect(simulateProviderEvent(bruno, anaCharge!._id, 'aprovar')).rejects.toMatchObject({ code: 'NAO_ENCONTRADO' })
  })

  it('o navegador não lê nem grava o banco diretamente: as regras negam tudo', async () => {
    const [anaBooking] = await docs('bookings', ['customerId', '==', ana.id])
    expect(await browserGet(`bookings/${anaBooking!._id}`)).toBe(403)
    expect(await browserGet(`users/${ana.id}`)).toBe(403)
    expect(await browserGet('charges')).toBe(403)
    expect(await browserPatch(`bookings/${anaBooking!._id}`, { status: { stringValue: 'confirmada' } })).toBe(403)
    expect(await browserPatch(`users/${ana.id}`, { role: { stringValue: 'admin' } })).toBe(403)
  })

  it('cliente sem e-mail verificado não bloqueia recursos', async () => {
    await expect(createHold({ ...ana, emailVerified: false }, { stationId: st('PC-02'), date: dates[0]!, plan: 'projeto', policyAccepted: true }))
      .rejects.toMatchObject({ code: 'EMAIL_NAO_VERIFICADO' })
  })

  it('financeiro vê todas as cobranças; cliente não abre o financeiro nem o simulador de estorno', async () => {
    const overview = await financeOverview(financeiro, dates[0]!, dates[11]!)
    expect(overview.charges.length).toBeGreaterThan(3)
    await expect(financeOverview(ana, dates[0]!, dates[11]!)).rejects.toMatchObject({ code: 'SEM_PERMISSAO' })
    const [c] = await docs('charges')
    await expect(simulateRefundConfirmation(ana, c!._id)).rejects.toMatchObject({ code: 'SEM_PERMISSAO' })
  })
})
