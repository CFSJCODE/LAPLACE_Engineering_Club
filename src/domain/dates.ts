// Data comercial em America/Sao_Paulo e regras de calendário.
// Datas comerciais trafegam como 'AAAA-MM-DD'; instantes como Date/ISO absolutos.

export type BusinessCalendar = {
  timezone: string
  opensAt: string // 'HH:MM'
  closesAt: string // 'HH:MM'
  openWeekdays: readonly number[] // ISO 1 = segunda ... 7 = domingo
  horizonDays: number
}

export const DEFAULT_CALENDAR: BusinessCalendar = {
  timezone: 'America/Sao_Paulo',
  opensAt: '09:00',
  closesAt: '18:00',
  openWeekdays: [1, 2, 3, 4, 5],
  horizonDays: 60,
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export function isIsoDate(v: unknown): v is string {
  if (typeof v !== 'string' || !ISO_DATE.test(v)) return false
  const d = new Date(`${v}T12:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v
}

/** Data e hora locais (no fuso informado) de um instante. */
export function localParts(instant: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` }
}

export function businessToday(now: Date, cal: BusinessCalendar = DEFAULT_CALENDAR): string {
  return localParts(now, cal.timezone).date
}

export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export function isoWeekday(isoDate: string): number {
  const wd = new Date(`${isoDate}T12:00:00Z`).getUTCDay()
  return wd === 0 ? 7 : wd
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000)
}

export type DateCheck =
  | { ok: true }
  | { ok: false; reason: 'formato' | 'passado' | 'fechado' | 'encerrado_hoje' | 'alem_do_horizonte'; message: string }

/** Uma data pode ser reservada agora? Considera expediente, dias de funcionamento e horizonte. */
export function checkBookableDate(isoDate: string, now: Date, cal: BusinessCalendar = DEFAULT_CALENDAR): DateCheck {
  if (!isIsoDate(isoDate)) return { ok: false, reason: 'formato', message: 'Data inválida.' }
  const { date: today, time } = localParts(now, cal.timezone)
  if (isoDate < today) return { ok: false, reason: 'passado', message: 'Essa data já passou.' }
  if (!cal.openWeekdays.includes(isoWeekday(isoDate))) {
    return { ok: false, reason: 'fechado', message: 'O laboratório não abre nesse dia.' }
  }
  if (isoDate === today && time >= cal.closesAt) {
    return { ok: false, reason: 'encerrado_hoje', message: `O expediente de hoje terminou às ${cal.closesAt.replace(':', 'h')}.` }
  }
  if (daysBetween(today, isoDate) > cal.horizonDays) {
    return { ok: false, reason: 'alem_do_horizonte', message: `Reservas abrem com até ${cal.horizonDays} dias de antecedência.` }
  }
  return { ok: true }
}

/** Próximas datas reserváveis a partir de agora (para o seletor de datas). */
export function upcomingBookableDates(now: Date, count: number, cal: BusinessCalendar = DEFAULT_CALENDAR): string[] {
  const out: string[] = []
  let d = businessToday(now, cal)
  for (let i = 0; out.length < count && i <= cal.horizonDays; i++) {
    if (checkBookableDate(d, now, cal).ok) out.push(d)
    d = addDays(d, 1)
  }
  return out
}

const longFmt = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const shortFmt = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', day: '2-digit', month: 'short' })
const weekdayFmt = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'short' })

export function formatBusinessDate(isoDate: string, style: 'long' | 'short' | 'weekday' | 'numeric' = 'long'): string {
  const d = new Date(`${isoDate}T12:00:00Z`)
  if (style === 'numeric') return `${isoDate.slice(8, 10)}/${isoDate.slice(5, 7)}/${isoDate.slice(0, 4)}`
  if (style === 'short') return shortFmt.format(d).replace('.', '')
  if (style === 'weekday') return weekdayFmt.format(d).replace('.', '')
  return longFmt.format(d)
}

export function formatHours(opensAt: string, closesAt: string): string {
  const h = (t: string) => t.replace(/^0/, '').replace(':00', 'h').replace(':', 'h')
  return `${h(opensAt)} às ${h(closesAt)}`
}

/** Instante (ms) em que um horário local 'HH:MM' acontece numa data comercial do fuso informado. */
export function zonedInstant(isoDate: string, time: string, timezone: string): number {
  const [y, m, d] = isoDate.split('-').map(Number) as [number, number, number]
  const [hh, mm] = time.split(':').map(Number) as [number, number]
  const guess = Date.UTC(y, m - 1, d, hh, mm)
  // Diferença entre o relógio local do fuso e o UTC naquele instante.
  const local = localParts(new Date(guess), timezone)
  const [ly, lm, ld] = local.date.split('-').map(Number) as [number, number, number]
  const [lh, lmin] = local.time.split(':').map(Number) as [number, number]
  const offset = Date.UTC(ly, lm - 1, ld, lh, lmin) - guess
  return guess - offset
}
