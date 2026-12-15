import { describe, it, expect, beforeAll } from 'vitest'
import { resetTestDb, userByEmail, futureDates } from './helpers'
import { createHold } from '@/server/bookings'
import { simulateProviderEvent, startBookingCharge } from '@/server/payments/service'
import { bookingPass, checkPass, checkInByPass, parsePass } from '@/server/access-pass'
import { loadSettings } from '@/server/config'
import { db } from '@/server/firebase'
import { businessToday } from '@/domain/dates'
import type { SessionUser } from '@/server/auth/service'

let ana: SessionUser
let bruno: SessionUser
let operacao: SessionUser
let bookingId: string

/** Conteúdo do QR, tirado do SVG não dá; o segredo fica no documento da reserva. */
async function rawPass(id: string) {
  const b = (await db().collection('bookings').doc(id).get()).data()!
  return `LAPLACE:${b.code}:${b.accessSecret}`
}

beforeAll(async () => {
  await resetTestDb()
  ana = await userByEmail('ana@demo.laplace.test')
  bruno = await userByEmail('bruno@demo.laplace.test')
  operacao = await userByEmail('recepcao@demo.laplace.test')
  const date = futureDates(12)[10]!
  bookingId = (await createHold(ana, { stationId: 'PC-01', date, plan: 'projeto', policyAccepted: true })).bookingId
  const ch = await startBookingCharge(ana, bookingId, 'pix')
  await simulateProviderEvent(ana, ch.chargeId, 'aprovar')
})

describe('passe de entrada por QR code', () => {
  it('só o dono da reserva confirmada recebe o passe, e ele é sempre o mesmo', async () => {
    expect(await bookingPass(bruno, bookingId)).toBeNull()
    const first = await bookingPass(ana, bookingId)
    expect(first?.svg).toContain('<svg')
    const raw = await rawPass(bookingId)
    expect(parsePass(raw)?.code).toBe(first!.code)
    await bookingPass(ana, bookingId)
    expect(await rawPass(bookingId)).toBe(raw)
  })

  it('recusa passe adulterado, cliente comum e data errada', async () => {
    const raw = await rawPass(bookingId)
    await expect(checkPass(operacao, raw.slice(0, -2) + 'xx')).rejects.toMatchObject({ code: 'NAO_ENCONTRADO' })
    await expect(checkPass(operacao, 'qualquer coisa')).rejects.toMatchObject({ code: 'ENTRADA_INVALIDA' })
    await expect(checkPass(ana, raw)).rejects.toBeTruthy()
    await expect(checkPass(operacao, raw)).rejects.toMatchObject({ code: 'DATA_INVALIDA' })
  })

  it('no dia, libera a entrada num passo só e não registra duas vezes', async () => {
    const today = businessToday(new Date(), await loadSettings())
    await db().collection('bookings').doc(bookingId).update({ date: today })
    const raw = await rawPass(bookingId)
    expect((await checkPass(operacao, raw)).status).toBe('pronta')
    const done = await checkInByPass(operacao, raw)
    expect(done.stationCode).toBe('PC-01')
    const b = (await db().collection('bookings').doc(bookingId).get()).data()!
    expect(b.status).toBe('em_uso')
    expect(b.visit.status).toBe('em_andamento')
    expect(b.visit.equipmentCheckedAt).toBeTruthy()
    expect((await checkInByPass(operacao, raw)).status).toBe('ja_entrou')
  })
})
