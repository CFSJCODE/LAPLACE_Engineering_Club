import 'server-only'
import { DEFAULT_CALENDAR, type BusinessCalendar } from '@/domain/dates'
import { db, usingEmulator } from './firebase'
import { C } from './store'

export const isDemoMode = () => process.env.DEMO_MODE === 'true'
/** Caixa de e-mails simulada e contas de demonstração: só no emulador local, nunca num site público. */
export const isLocalDemo = () => isDemoMode() && usingEmulator()
export const appUrl = () => process.env.APP_URL ?? 'http://localhost:3100'

export type Settings = BusinessCalendar & { holdMinutes: number; vipMaxMembers: number }

/** Expediente e regras operacionais (settings/business). Sem documento, valem os padrões do domínio. */
export async function loadSettings(): Promise<Settings> {
  const snap = await db().collection(C.settings).doc('business').get()
  const d = snap.data() ?? {}
  return {
    timezone: d.timezone ?? process.env.BUSINESS_TIMEZONE ?? DEFAULT_CALENDAR.timezone,
    opensAt: d.opensAt ?? DEFAULT_CALENDAR.opensAt,
    closesAt: d.closesAt ?? DEFAULT_CALENDAR.closesAt,
    openWeekdays: d.openWeekdays ?? DEFAULT_CALENDAR.openWeekdays,
    horizonDays: d.horizonDays ?? DEFAULT_CALENDAR.horizonDays,
    holdMinutes: d.holdMinutes ?? Number(process.env.HOLD_MINUTES ?? 10),
    vipMaxMembers: d.vipMaxMembers ?? 8,
  }
}

/** Relógio do servidor da aplicação: a mesma fonte usada para vencer bloqueios. */
export const nowMs = () => Date.now()
