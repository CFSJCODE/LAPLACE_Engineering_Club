import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import type { Firestore } from 'firebase-admin/firestore'
import { resetTestDb, secondStore, userByEmail, futureDates, docs } from './helpers'
import { createHold } from '@/server/bookings'
import { loadCatalog } from '@/server/catalog'
import { DomainError } from '@/domain/errors'
import type { SessionUser } from '@/server/auth/service'

let ana: SessionUser
let bruno: SessionUser
let a: { store: Firestore; close: () => Promise<void> }
let b: { store: Firestore; close: () => Promise<void> }

beforeAll(async () => {
  await resetTestDb()
  ana = await userByEmail('ana@demo.laplace.test')
  bruno = await userByEmail('bruno@demo.laplace.test')
  // Duas instâncias independentes do Firestore, como duas sessões de navegador distintas.
  a = secondStore('sessao-a')
  b = secondStore('sessao-b')
})

afterAll(async () => {
  await a.close()
  await b.close()
})

const liveLocks = async (resource: string, date: string) =>
  (await docs<{ status: string; expiresAt: number | null; bookingId: string }>('allocations', ['resourceCode', '==', resource], ['date', '==', date]))
    .filter((l) => l.status === 'ativa' || (l.expiresAt ?? 0) > Date.now())

describe('disputa pelo último osciloscópio', () => {
  it('em várias rodadas, só uma sessão obtém a reserva e a perdedora não deixa recursos presos', async () => {
    for (const date of futureDates(5)) {
      const results = await Promise.allSettled([
        createHold(ana, { stationId: 'BC-02', date, plan: 'instrumentacao', policyAccepted: true }, a.store),
        createHold(bruno, { stationId: 'BC-03', date, plan: 'instrumentacao', policyAccepted: true }, b.store),
      ])
      const ok = results.filter((r) => r.status === 'fulfilled')
      const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected')
      expect(ok).toHaveLength(1)
      expect(failed).toHaveLength(1)
      expect(failed[0]!.reason).toBeInstanceOf(DomainError)
      expect((failed[0]!.reason as DomainError).code).toBe('INDISPONIVEL')

      // Exatamente uma trava viva do osciloscópio na data.
      expect(await liveLocks('OSC-01', date)).toHaveLength(1)

      // Nada ficou preso da transação perdedora: uma reserva aguardando na data, e todas as travas são dela.
      const waiting = (await docs<{ status: string }>('bookings', ['date', '==', date])).filter((x) => x.status === 'aguardando_pagamento')
      expect(waiting).toHaveLength(1)
      // (os dados de demonstração têm uma reserva confirmada de Bruno no próximo dia útil, fora da disputa)
      const all = await docs<{ bookingId: string }>('allocations', ['date', '==', date], ['status', '==', 'bloqueada'])
      expect(all.every((l) => l.bookingId === waiting[0]!._id)).toBe(true)

      // A estação da perdedora continua livre: o catálogo oferece Bancada e informa a falta do instrumento.
      const loserStation = results[0]!.status === 'rejected' ? 'BC-02' : 'BC-03'
      const catalog = await loadCatalog(date)
      const st = catalog.stations.find((s) => s.code === loserStation)!
      expect(st.occupied).toBe(false)
      expect(st.plans.find((p) => p.plan === 'bancada')!.status).toBe('disponivel')
      expect(st.plans.find((p) => p.plan === 'instrumentacao')!.status).toBe('sem_instrumento')
    }
  })

  it('quatro sessões ao mesmo tempo pela mesma estação: uma vence', async () => {
    const [date] = futureDates(6).slice(5)
    const c = secondStore('sessao-c')
    const d = secondStore('sessao-d')
    try {
      const users = [ana, bruno, await userByEmail('recepcao@demo.laplace.test'), await userByEmail('financeiro@demo.laplace.test')]
      const stores = [a.store, b.store, c.store, d.store]
      const results = await Promise.allSettled(
        users.map((u, i) => createHold(u, { stationId: 'PC-02', date: date!, plan: 'projeto', policyAccepted: true }, stores[i])),
      )
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
      expect(await liveLocks('PC-02', date!)).toHaveLength(1)
    } finally {
      await c.close()
      await d.close()
    }
  })

  it('reenvio do mesmo pedido (mesma chave) não cria segunda reserva', async () => {
    const [date] = futureDates(7).slice(6)
    const input = { stationId: 'PC-01', date: date!, plan: 'projeto' as const, policyAccepted: true, requestKey: 'pedido-teste-1' }
    const [r1, r2] = await Promise.all([createHold(ana, input, a.store), createHold(ana, input, b.store)].map((p) => p.catch((e) => e)))
    const ids = [r1, r2].filter((r) => !(r instanceof Error)).map((r) => (r as { bookingId: string }).bookingId)
    expect(ids.length).toBeGreaterThanOrEqual(1)
    expect(new Set(ids).size).toBe(1)
    const rows = (await docs<{ customerId: string }>('bookings', ['date', '==', date])).filter((x) => x.customerId === ana.id)
    expect(rows).toHaveLength(1)
  })

  it('uma pessoa não segura duas estações no mesmo dia', async () => {
    const [date] = futureDates(8).slice(7)
    await createHold(ana, { stationId: 'PC-01', date: date!, plan: 'projeto', policyAccepted: true })
    await expect(createHold(ana, { stationId: 'PC-02', date: date!, plan: 'projeto', policyAccepted: true }))
      .rejects.toMatchObject({ code: 'INDISPONIVEL', details: { resource: 'cliente' } })
  })
})
