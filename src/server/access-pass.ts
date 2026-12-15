import 'server-only'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import QRCode from 'qrcode'
import { db } from './firebase'
import { C, auditTx, assertTransition } from './store'
import { loadSettings, nowMs } from './config'
import { requireStaff } from './operations'
import type { SessionUser } from './auth/service'
import type { BookingDoc } from './model'
import type { MaintenanceDoc } from './catalog'
import { DomainError } from '@/domain/errors'
import { businessToday } from '@/domain/dates'
import { PLAN_LABEL } from '@/domain/plans'

/**
 * Passe de entrada: QR code com o código da reserva e um segredo aleatório da reserva.
 * Só existe para reserva confirmada; a recepção valida no dia e registra a entrada num passo só.
 */
const PREFIX = 'LAPLACE'

export function parsePass(raw: string): { code: string; secret: string } | null {
  const m = raw.trim().match(/^LAPLACE:(LAP-\d{3,8}):([A-Za-z0-9_-]{16,64})$/)
  return m ? { code: m[1]!, secret: m[2]! } : null
}

/** QR do passe em SVG (gera o segredo na primeira vez). Só o dono da reserva confirmada vê. */
export async function bookingPass(user: SessionUser, bookingId: string): Promise<{ svg: string; code: string } | null> {
  const ref = db().collection(C.bookings).doc(bookingId)
  const secret = await db().runTransaction(async (tx) => {
    const b = (await tx.get(ref)).data() as (BookingDoc & { accessSecret?: string }) | undefined
    if (!b || b.customerId !== user.id) return null
    if (b.status !== 'confirmada' && b.status !== 'em_uso') return null
    if (b.accessSecret) return b.accessSecret
    const s = randomBytes(18).toString('base64url')
    tx.update(ref, { accessSecret: s })
    return s
  })
  if (!secret) return null
  const b = (await ref.get()).data() as BookingDoc
  const svg = await QRCode.toString(`${PREFIX}:${b.code}:${secret}`, { type: 'svg', errorCorrectionLevel: 'M', margin: 1, color: { dark: '#0A1B2C', light: '#F6F4EF' } })
  return { svg, code: b.code }
}

export type PassCheck = {
  bookingId: string
  code: string
  customerName: string
  plan: string
  stationCode: string
  stationName: string
  resources: { code: string; name: string }[]
  status: 'pronta' | 'ja_entrou'
}

async function findByPass(raw: string): Promise<{ ref: FirebaseFirestore.DocumentReference; b: BookingDoc & { accessSecret?: string } }> {
  const p = parsePass(raw)
  if (!p) throw new DomainError('ENTRADA_INVALIDA', 'QR code não reconhecido. Peça para a pessoa abrir o passe na página da reserva.')
  const snap = await db().collection(C.bookings).where('code', '==', p.code).limit(1).get()
  const doc = snap.docs[0]
  const b = doc?.data() as (BookingDoc & { accessSecret?: string }) | undefined
  const ok = !!b?.accessSecret && b.accessSecret.length === p.secret.length && timingSafeEqual(Buffer.from(b.accessSecret), Buffer.from(p.secret))
  if (!doc || !b || !ok) throw new DomainError('NAO_ENCONTRADO', 'Passe inválido para esta reserva.')
  return { ref: doc.ref, b }
}

/** Recepção lê o QR: confere dono, data e situação sem mudar nada. */
export async function checkPass(user: SessionUser, raw: string): Promise<PassCheck> {
  requireStaff(user, ['operacao'])
  const { b } = await findByPass(raw)
  const today = businessToday(new Date(nowMs()), await loadSettings())
  if (b.date !== today) throw new DomainError('DATA_INVALIDA', `Este passe é para ${b.date.split('-').reverse().join('/')}, não para hoje.`)
  if (b.status === 'em_uso') return summary(b, 'ja_entrou')
  if (b.status !== 'confirmada' || b.visit?.status !== 'agendada') throw new DomainError('ESTADO_INVALIDO', 'Esta reserva não está confirmada para entrada.')
  return summary(b, 'pronta')
}

function summary(b: BookingDoc, status: PassCheck['status']): PassCheck {
  return {
    bookingId: b.id,
    code: b.code,
    customerName: b.customerName,
    plan: PLAN_LABEL[b.plan],
    stationCode: b.stationCode,
    stationName: b.stationName,
    resources: b.resources.filter((r) => r.status === 'ativa').map((r) => ({ code: r.code, name: r.name })),
    status,
  }
}

/** Confirma a entrada pelo passe: confere os equipamentos (manutenção) e libera a estação num passo só. */
export async function checkInByPass(user: SessionUser, raw: string): Promise<PassCheck> {
  requireStaff(user, ['operacao'])
  const { ref } = await findByPass(raw)
  const today = businessToday(new Date(nowMs()), await loadSettings())
  return db().runTransaction(async (tx) => {
    const b = (await tx.get(ref)).data() as BookingDoc
    const maint = await tx.get(db().collection(C.maintenance).where('closedAt', '==', null))
    if (b.date !== today) throw new DomainError('DATA_INVALIDA', 'Este passe não é para hoje.')
    if (b.status === 'em_uso') return summary(b, 'ja_entrou')
    if (b.status !== 'confirmada' || b.visit?.status !== 'agendada') throw new DomainError('ESTADO_INVALIDO', 'Esta reserva não está confirmada para entrada.')
    const codes = new Set(b.resources.filter((r) => r.status === 'ativa').map((r) => r.code))
    const blocked = maint.docs.map((d) => d.data() as MaintenanceDoc).some((m) => codes.has(m.resourceCode) && m.startsOn <= b.date && b.date <= m.endsOn)
    if (blocked) throw new DomainError('RECURSO_EM_MANUTENCAO', 'Um equipamento reservado está em manutenção. Resolva o alerta na agenda antes da entrada.')
    assertTransition('visita', b.visit.status, 'em_andamento')
    assertTransition('reserva', b.status, 'em_uso')
    const now = nowMs()
    tx.update(ref, {
      status: 'em_uso',
      updatedAt: now,
      visit: { ...b.visit, status: 'em_andamento', equipmentCheckedAt: b.visit.equipmentCheckedAt ?? now, equipmentCheckedBy: b.visit.equipmentCheckedBy ?? user.id, checkedInAt: now, checkedInBy: user.id },
    })
    auditTx(tx, { actorId: user.id, actorRole: user.role, action: 'entrada_por_qr', entity: 'bookings', entityId: b.id, data: { code: b.code } })
    return summary(b, 'pronta')
  })
}
