import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import type pg from 'pg'
import { resetTestDb, appPool, ownerPool, userByEmail, futureDates, q } from './helpers'
import { createHold } from '@/server/bookings'
import { loadCatalog } from '@/server/catalog'
import { DomainError } from '@/domain/errors'
import type { SessionUser } from '@/server/auth/service'

let seedInfo: Awaited<ReturnType<typeof resetTestDb>>
let ana: SessionUser
let bruno: SessionUser
let poolA: pg.Pool
let poolB: pg.Pool

beforeAll(async () => {
  seedInfo = await resetTestDb()
  ana = await userByEmail('ana@demo.laplace.test')
  bruno = await userByEmail('bruno@demo.laplace.test')
  // Duas conexões independentes ao PostgreSQL, como duas sessões de navegador distintas.
  poolA = appPool()
  poolB = appPool()
})

afterAll(async () => {
  await poolA.end()
  await poolB.end()
})

describe('disputa pelo último osciloscópio', () => {
  it('em várias rodadas, só uma sessão obtém a reserva e a perdedora não deixa recursos presos', async () => {
    const dates = futureDates(5)
    for (const date of dates) {
      const results = await Promise.allSettled([
        createHold(ana, { stationId: seedInfo.resources['BC-02']!, date, plan: 'instrumentacao', policyAccepted: true }, poolA),
        createHold(bruno, { stationId: seedInfo.resources['BC-03']!, date, plan: 'instrumentacao', policyAccepted: true }, poolB),
      ])
      const ok = results.filter((r) => r.status === 'fulfilled')
      const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected')
      expect(ok).toHaveLength(1)
      expect(failed).toHaveLength(1)
      expect(failed[0]!.reason).toBeInstanceOf(DomainError)
      expect((failed[0]!.reason as DomainError).code).toBe('INDISPONIVEL')

      // Exatamente uma alocação viva do osciloscópio na data.
      const osc = await q<{ n: number }>(
        `SELECT count(*)::int AS n FROM allocations WHERE resource_id = $1 AND business_date = $2 AND status IN ('bloqueada','ativa')`,
        [seedInfo.resources['OSC-01'], date],
      )
      expect(osc[0]!.n).toBe(1)

      // Nada ficou preso da transação perdedora: só uma reserva na data, e todas as alocações pertencem a ela.
      // (os dados de demonstração já têm uma reserva confirmada de Bruno no próximo dia útil, fora da disputa)
      const bookings = await q<{ id: string }>(
        `SELECT id FROM bookings WHERE business_date = $1 AND status = 'aguardando_pagamento'`,
        [date],
      )
      expect(bookings).toHaveLength(1)
      const orphan = await q<{ n: number }>(
        `SELECT count(*)::int AS n FROM allocations WHERE business_date = $1 AND status = 'bloqueada' AND booking_id <> $2`,
        [date, bookings[0]!.id],
      )
      expect(orphan[0]!.n).toBe(0)

      // A estação da sessão perdedora continua livre: o catálogo a oferece em Bancada (sem osciloscópio)
      // e informa a falta do instrumento em Instrumentação.
      const loserStation = results[0]!.status === 'rejected' ? 'BC-02' : 'BC-03'
      const catalog = await loadCatalog(date)
      const st = catalog.stations.find((s) => s.code === loserStation)!
      expect(st.occupied).toBe(false)
      expect(st.plans.find((p) => p.plan === 'bancada')!.status).toBe('disponivel')
      expect(st.plans.find((p) => p.plan === 'instrumentacao')!.status).toBe('sem_instrumento')
    }
  })

  it('nenhum bloqueio de linha permanece após as disputas', async () => {
    const locks = await q<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid
        WHERE a.datname = current_database() AND l.locktype = 'tuple' AND a.pid <> pg_backend_pid()`,
    )
    expect(locks[0]!.n).toBe(0)
  })

  it('garantia do banco: a segunda conexão espera a primeira e recebe violação de unicidade', async () => {
    const [date] = futureDates(6).slice(5)
    const a = ownerPool()
    const b = ownerPool()
    const ca = await a.connect()
    const cb = await b.connect()
    try {
      const { rows: bk } = await ca.query(`SELECT id FROM bookings LIMIT 2`)
      await ca.query('BEGIN')
      await cb.query('BEGIN')
      await ca.query(
        `INSERT INTO allocations (booking_id, resource_id, business_date, status, expires_at) VALUES ($1, $2, $3, 'bloqueada', now() + interval '10 min')`,
        [bk[0].id, seedInfo.resources['OSC-01'], date],
      )
      const pending = cb.query(
        `INSERT INTO allocations (booking_id, resource_id, business_date, status, expires_at) VALUES ($1, $2, $3, 'bloqueada', now() + interval '10 min')`,
        [bk[1].id, seedInfo.resources['OSC-01'], date],
      )
      await ca.query('COMMIT')
      await expect(pending).rejects.toMatchObject({ code: '23505', constraint: 'allocations_one_live_per_resource_day' })
      await cb.query('ROLLBACK')
    } finally {
      ca.release()
      cb.release()
      await a.end()
      await b.end()
    }
  })

  it('reenvio do mesmo pedido (mesma chave) não cria segunda reserva', async () => {
    const [date] = futureDates(7).slice(6)
    const input = { stationId: seedInfo.resources['PC-02']!, date: date!, plan: 'projeto' as const, policyAccepted: true, requestKey: 'pedido-teste-1' }
    const [r1, r2] = await Promise.all([createHold(ana, input, poolA), createHold(ana, input, poolB)].map((p) => p.catch((e) => e)))
    const ids = [r1, r2].filter((r) => !(r instanceof Error)).map((r) => (r as { bookingId: string }).bookingId)
    expect(new Set(ids).size).toBe(1)
    const rows = await q(`SELECT id FROM bookings WHERE customer_id = $1 AND business_date = $2`, [ana.id, date])
    expect(rows).toHaveLength(1)
  })
})
