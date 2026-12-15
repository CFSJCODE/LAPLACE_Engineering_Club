import 'server-only'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { db } from './firebase'
import { audit, newId } from './store'
import { nowMs } from './config'
import { requireStaff } from './operations'
import { requireAdmin } from './admin'
import type { SessionUser } from './auth/service'
import { DomainError } from '@/domain/errors'
import {
  DEVICE_KINDS,
  OFFLINE_AFTER_MS,
  READING_SCHEMA,
  nextJob,
  printerAlerts,
  printerView,
  upsAlerts,
  upsView,
  workstationAlerts,
  worst,
  type Alert,
  type DeviceKind,
  type PrintJob,
  type PrinterReading,
  type PrinterView,
  type Severity,
  type UpsReading,
  type UpsView,
  type WorkstationReading,
} from '@/domain/telemetry'
import { simPrinter, simUps, simWorkstation } from '@/domain/telemetry-sim'

const DEVICES = 'devices'
const EVENTS = 'deviceEvents'

export type DeviceDoc = {
  kind: DeviceKind
  name: string
  location: string
  /** Leituras sintéticas geradas no servidor; nunca recebe dados de fora. */
  simulated: boolean
  tokenHash: string | null
  tokenHint: string | null
  lastSeenAt: number | null
  reading: Record<string, unknown> | null
  job: PrintJob | null
  onBatterySince: number | null
  createdAt: number
}

const sha = (v: string) => createHash('sha256').update(v).digest('hex')

/* ---------------------------------- Recebimento ---------------------------------- */

/**
 * Leitura enviada por um coletor. A chave do equipamento vai no cabeçalho Authorization e só o
 * hash dela fica no banco. Quedas e retornos de energia viram eventos.
 */
export async function ingestReading(authorization: string | null, body: unknown): Promise<{ deviceId: string }> {
  const token = authorization?.match(/^Bearer\s+(lpk_[A-Za-z0-9_-]{20,})$/)?.[1]
  if (!token) throw new DomainError('NAO_AUTENTICADO', 'Chave do equipamento ausente.')
  const hash = sha(token)
  const snap = await db().collection(DEVICES).where('tokenHash', '==', hash).limit(1).get()
  const doc = snap.docs[0]
  if (!doc || !timingSafeEqual(Buffer.from(doc.get('tokenHash') as string), Buffer.from(hash))) throw new DomainError('NAO_AUTENTICADO', 'Chave do equipamento inválida.')
  const device = doc.data() as DeviceDoc
  if (device.simulated) throw new DomainError('SEM_PERMISSAO', 'Equipamento simulado não recebe leituras.')
  const parsed = z.object({ reading: READING_SCHEMA[device.kind] }).safeParse(body)
  if (!parsed.success) throw new DomainError('ENTRADA_INVALIDA', parsed.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join('; '))
  const reading = parsed.data.reading
  const now = nowMs()
  const update: Partial<DeviceDoc> = { reading: reading as Record<string, unknown>, lastSeenAt: now }
  const events: { type: string; message: string }[] = []

  if (device.kind === 'impressora') {
    const r = reading as PrinterReading
    const job = nextJob(device.job, r, now)
    update.job = job
    if (device.job && !job) events.push({ type: r.state === 'falhou' ? 'impressao_falhou' : 'impressao_encerrada', message: `${r.state === 'falhou' ? 'Falhou' : 'Encerrou'}: ${device.job.name ?? 'trabalho sem nome'}` })
    if (job && job !== device.job) events.push({ type: 'impressao_iniciada', message: `Começou: ${job.name ?? 'trabalho sem nome'}` })
  }
  if (device.kind === 'nobreak') {
    const v = upsView(reading as UpsReading)
    if (v.onBattery && !device.onBatterySince) {
      update.onBatterySince = now
      events.push({ type: 'queda_energia', message: `Queda de energia: nobreak na bateria (${Math.round((reading as UpsReading).batteryPct)}%)` })
    } else if (!v.onBattery && device.onBatterySince) {
      update.onBatterySince = null
      events.push({ type: 'energia_restabelecida', message: `Energia restabelecida após ${Math.max(1, Math.round((now - device.onBatterySince) / 60_000))} min na bateria` })
    }
  }

  const batch = db().batch()
  batch.update(doc.ref, update)
  for (const e of events) batch.set(db().collection(EVENTS).doc(), { deviceId: doc.id, deviceName: device.name, ...e, createdAt: now })
  await batch.commit()
  return { deviceId: doc.id }
}

/* ------------------------------------- Painel ------------------------------------ */

type Base = { id: string; name: string; location: string; simulated: boolean; online: boolean; lastSeenAt: number | null; alerts: Alert[]; severity: Severity }
export type WorkstationCard = Base & { kind: 'workstation'; reading: WorkstationReading | null }
export type PrinterCard = Base & { kind: 'impressora'; reading: PrinterReading | null; view: PrinterView | null }
export type UpsCard = Base & { kind: 'nobreak'; reading: UpsReading | null; view: UpsView | null; onBatterySince: number | null }
export type DeviceCard = WorkstationCard | PrinterCard | UpsCard

export type TechPanel = { now: number; devices: DeviceCard[]; events: { id: string; deviceName: string; type: string; message: string; createdAt: number }[] }

function card(id: string, d: DeviceDoc, now: number): DeviceCard {
  const online = d.simulated || (d.lastSeenAt !== null && now - d.lastSeenAt <= OFFLINE_AFTER_MS)
  const base = { id, name: d.name, location: d.location, simulated: d.simulated, online, lastSeenAt: d.simulated ? now : d.lastSeenAt }
  const offline: Alert[] = !online ? [{ severity: 'critico', message: d.lastSeenAt ? 'Sem comunicação com o coletor' : 'Ainda não enviou leituras' }] : []
  if (d.kind === 'workstation') {
    const reading = d.simulated ? simWorkstation(id, now) : (d.reading as WorkstationReading | null)
    const alerts = [...offline, ...(reading && online ? workstationAlerts(reading, now) : [])]
    return { ...base, kind: 'workstation', reading, alerts, severity: worst(alerts) }
  }
  if (d.kind === 'impressora') {
    const sim = d.simulated ? simPrinter(id, now) : null
    const reading = sim ? sim.reading : (d.reading as PrinterReading | null)
    const view = reading ? printerView(reading, sim ? sim.job : d.job, now) : null
    const alerts = [...offline, ...(reading && view && online ? printerAlerts(reading, view) : [])]
    return { ...base, kind: 'impressora', reading, view, alerts, severity: worst(alerts) }
  }
  const reading = d.simulated ? simUps(id, now) : (d.reading as UpsReading | null)
  const view = reading ? upsView(reading) : null
  const alerts = [...offline, ...(reading && view && online ? upsAlerts(reading, view) : [])]
  const since = d.simulated && view?.onBattery ? now - (((now / 60_000) % 720) % 6) * 60_000 : d.onBatterySince
  return { ...base, kind: 'nobreak', reading, view, onBatterySince: since, alerts, severity: worst(alerts) }
}

const ORDER: Record<DeviceKind, number> = { nobreak: 0, impressora: 1, workstation: 2 }

export async function loadTechPanel(user: SessionUser): Promise<TechPanel> {
  requireStaff(user, ['operacao'])
  const now = nowMs()
  const [devices, events] = await Promise.all([db().collection(DEVICES).get(), db().collection(EVENTS).orderBy('createdAt', 'desc').limit(20).get()])
  return {
    now,
    devices: devices.docs
      .map((d) => card(d.id, d.data() as DeviceDoc, now))
      .sort((a, z) => ORDER[a.kind] - ORDER[z.kind] || a.name.localeCompare(z.name, 'pt-BR')),
    events: events.docs.map((e) => ({ id: e.id, deviceName: e.get('deviceName'), type: e.get('type'), message: e.get('message'), createdAt: e.get('createdAt') })),
  }
}

/* ------------------------------ Cadastro (administração) -------------------------- */

export const deviceSchema = z.object({
  kind: z.enum(DEVICE_KINDS),
  name: z.string().trim().min(2, 'Dê um nome ao equipamento.').max(60),
  location: z.string().trim().max(60).default(''),
})

export type DeviceAdminRow = { id: string; kind: DeviceKind; name: string; location: string; simulated: boolean; tokenHint: string | null; lastSeenAt: number | null }

export async function listDevices(user: SessionUser): Promise<DeviceAdminRow[]> {
  requireAdmin(user)
  const snap = await db().collection(DEVICES).get()
  return snap.docs
    .map((d) => {
      const x = d.data() as DeviceDoc
      return { id: d.id, kind: x.kind, name: x.name, location: x.location, simulated: x.simulated, tokenHint: x.tokenHint, lastSeenAt: x.lastSeenAt }
    })
    .sort((a, z) => ORDER[a.kind] - ORDER[z.kind] || a.name.localeCompare(z.name, 'pt-BR'))
}

function newToken() {
  const token = `lpk_${randomBytes(24).toString('base64url')}`
  return { token, tokenHash: sha(token), tokenHint: `…${token.slice(-4)}` }
}

/** Cadastra um equipamento real e devolve a chave uma única vez (no banco fica só o hash). */
export async function createDevice(user: SessionUser, raw: z.input<typeof deviceSchema>): Promise<{ id: string; token: string }> {
  requireAdmin(user)
  const input = deviceSchema.parse(raw)
  const id = newId('dev')
  const { token, tokenHash, tokenHint } = newToken()
  const doc: DeviceDoc = { ...input, simulated: false, tokenHash, tokenHint, lastSeenAt: null, reading: null, job: null, onBatterySince: null, createdAt: nowMs() }
  await db().collection(DEVICES).doc(id).set(doc)
  await audit({ actorId: user.id, actorRole: user.role, action: 'equipamento_cadastrado', entity: DEVICES, entityId: id, data: { kind: input.kind, name: input.name } })
  return { id, token }
}

/** Troca a chave: a anterior para de valer na hora. Um equipamento simulado vira real ao receber chave. */
export async function rotateDeviceToken(user: SessionUser, id: string): Promise<{ token: string }> {
  requireAdmin(user)
  const ref = db().collection(DEVICES).doc(id)
  if (!(await ref.get()).exists) throw new DomainError('NAO_ENCONTRADO', 'Equipamento não encontrado.')
  const { token, tokenHash, tokenHint } = newToken()
  await ref.update({ tokenHash, tokenHint, simulated: false, reading: null, lastSeenAt: null, job: null, onBatterySince: null })
  await audit({ actorId: user.id, actorRole: user.role, action: 'chave_equipamento_trocada', entity: DEVICES, entityId: id })
  return { token }
}

export async function removeDevice(user: SessionUser, id: string) {
  requireAdmin(user)
  await db().collection(DEVICES).doc(id).delete()
  await audit({ actorId: user.id, actorRole: user.role, action: 'equipamento_removido', entity: DEVICES, entityId: id })
}
