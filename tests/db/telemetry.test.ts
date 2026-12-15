import { describe, it, expect, beforeAll } from 'vitest'
import { resetTestDb, userByEmail } from './helpers'
import { createDevice, ingestReading, loadTechPanel, rotateDeviceToken, listDevices } from '@/server/telemetry'
import { db } from '@/server/firebase'
import type { SessionUser } from '@/server/auth/service'

let admin: SessionUser
let recepcao: SessionUser
let ana: SessionUser

const ups = (status: string, batteryPct: number) => ({ reading: { status, batteryPct, runtimeS: 1200, inputVoltage: status.startsWith('OB') ? 0 : 127, outputVoltage: 120, loadPct: 40, batteryVoltage: 26 } })

beforeAll(async () => {
  await resetTestDb()
  admin = await userByEmail('admin@demo.laplace.test')
  recepcao = await userByEmail('recepcao@demo.laplace.test')
  ana = await userByEmail('ana@demo.laplace.test')
})

describe('telemetria', () => {
  it('cadastro gera chave uma vez e guarda só o hash', async () => {
    await expect(createDevice(recepcao, { kind: 'nobreak', name: 'UPS' })).rejects.toMatchObject({ code: 'SEM_PERMISSAO' })
    const { id, token } = await createDevice(admin, { kind: 'nobreak', name: 'Nobreak teste', location: 'Rack' })
    expect(token).toMatch(/^lpk_/)
    const doc = (await db().collection('devices').doc(id).get()).data()!
    expect(JSON.stringify(doc)).not.toContain(token)
    expect(doc.tokenHint).toBe(`…${token.slice(-4)}`)
    expect((await listDevices(admin)).some((d) => d.id === id)).toBe(true)
  })

  it('recusa chave inválida e leitura fora do contrato', async () => {
    await expect(ingestReading(null, ups('OL', 100))).rejects.toMatchObject({ code: 'NAO_AUTENTICADO' })
    await expect(ingestReading('Bearer lpk_inexistente_aaaaaaaaaaaaaaaaaaaa', ups('OL', 100))).rejects.toMatchObject({ code: 'NAO_AUTENTICADO' })
    const { token } = await createDevice(admin, { kind: 'nobreak', name: 'Outro' })
    await expect(ingestReading(`Bearer ${token}`, { reading: { status: 'OL', batteryPct: 180 } })).rejects.toMatchObject({ code: 'ENTRADA_INVALIDA' })
  })

  it('queda e retorno de energia viram eventos; troca de chave invalida a anterior', async () => {
    const { id, token } = await createDevice(admin, { kind: 'nobreak', name: 'Nobreak sala' })
    await ingestReading(`Bearer ${token}`, ups('OL', 100))
    await ingestReading(`Bearer ${token}`, ups('OB DISCHRG', 92))
    let panel = await loadTechPanel(recepcao)
    const card = panel.devices.find((d) => d.id === id)!
    expect(card.online).toBe(true)
    expect(card.kind === 'nobreak' && card.view?.onBattery).toBe(true)
    expect(card.severity).toBe('critico')
    await ingestReading(`Bearer ${token}`, ups('OL CHRG', 90))
    panel = await loadTechPanel(admin)
    const msgs = panel.events.filter((e) => e.deviceName === 'Nobreak sala').map((e) => e.type)
    expect(msgs).toEqual(expect.arrayContaining(['queda_energia', 'energia_restabelecida']))

    const { token: novo } = await rotateDeviceToken(admin, id)
    await expect(ingestReading(`Bearer ${token}`, ups('OL', 100))).rejects.toMatchObject({ code: 'NAO_AUTENTICADO' })
    await ingestReading(`Bearer ${novo}`, ups('OL', 100))
  })

  it('o painel é só da equipe', async () => {
    await expect(loadTechPanel(ana)).rejects.toMatchObject({ code: 'SEM_PERMISSAO' })
  })
})
