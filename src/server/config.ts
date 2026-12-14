import 'server-only'
import type { BusinessCalendar } from '@/domain/dates'
import type { Tx } from './db'

export const isDemoMode = () => process.env.DEMO_MODE === 'true'
export const appUrl = () => process.env.APP_URL ?? 'http://localhost:3000'

export type Settings = BusinessCalendar & { holdMinutes: number }

export async function loadSettings(tx: Tx): Promise<Settings> {
  const { rows } = await tx.query(
    `SELECT timezone, to_char(opens_at, 'HH24:MI') AS opens_at, to_char(closes_at, 'HH24:MI') AS closes_at,
            open_weekdays, hold_minutes, booking_horizon_days FROM business_settings`,
  )
  const r = rows[0]
  if (!r) throw new Error('business_settings ausente: rode a carga de dados (npm run db:seed).')
  return {
    timezone: r.timezone,
    opensAt: r.opens_at,
    closesAt: r.closes_at,
    openWeekdays: r.open_weekdays.map(Number),
    horizonDays: r.booking_horizon_days,
    holdMinutes: r.hold_minutes,
  }
}

/** Relógio do banco: a mesma fonte usada para expirar bloqueios. */
export async function dbNow(tx: Tx): Promise<Date> {
  const { rows } = await tx.query('SELECT now() AS now')
  return rows[0].now as Date
}
