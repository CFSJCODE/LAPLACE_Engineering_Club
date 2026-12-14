import pg from 'pg'
import { migrate } from '../../scripts/migrate'
import { seed } from '../../scripts/seed'
import type { SessionUser } from '@/server/auth/service'
import { upcomingBookableDates, businessToday } from '@/domain/dates'
import { setPool } from '@/server/db'

export async function resetTestDb() {
  const owner = process.env.DATABASE_TEST_OWNER_URL
  if (!owner) throw new Error('DATABASE_TEST_OWNER_URL ausente (rode npm run db:init).')
  await migrate(owner, { reset: true, quiet: true })
  const s = await seed(owner, { quiet: true })
  setPool(undefined)
  return s
}

export function ownerPool() {
  return new pg.Pool({ connectionString: process.env.DATABASE_TEST_OWNER_URL, max: 2 })
}

export function appPool() {
  return new pg.Pool({ connectionString: process.env.DATABASE_TEST_URL, max: 3 })
}

export async function userByEmail(email: string): Promise<SessionUser> {
  const p = ownerPool()
  try {
    const { rows } = await p.query('SELECT * FROM users WHERE email = $1', [email])
    const r = rows[0]
    return { id: r.id, email: r.email, fullName: r.full_name, role: r.role, emailVerified: true, mfaRequired: r.mfa_required }
  } finally {
    await p.end()
  }
}

/** Datas úteis futuras (exclui hoje para não depender do horário de execução). */
export function futureDates(n: number): string[] {
  const now = new Date()
  const today = businessToday(now)
  return upcomingBookableDates(now, n + 1).filter((d) => d > today).slice(0, n)
}

export async function q<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  const p = ownerPool()
  try {
    return (await p.query(sql, params)).rows as T[]
  } finally {
    await p.end()
  }
}
