import 'server-only'
import type { Transaction } from 'firebase-admin/firestore'
import { db } from './firebase'
import { C, lockId, auditTx, assertTransition, type AllocationDoc } from './store'
import { nowMs } from './config'
import type { BookingDoc, ChargeDoc, UpgradeDoc } from './model'

/**
 * Libera recursos de uma reserva (ou só de um upgrade). Apaga a trava apenas se ela ainda pertence
 * à reserva: depois do vencimento, outra pessoa pode já ter ocupado o recurso.
 * Precisa receber as travas já lidas (no Firestore toda leitura vem antes das escritas).
 */
export function releaseLocks(
  tx: Transaction,
  booking: BookingDoc,
  locks: Map<string, AllocationDoc | undefined>,
  opts: { upgradeId?: string; onlyBlocked?: boolean } = {},
) {
  const resources = booking.resources.map((r) => {
    const matches = opts.upgradeId ? r.upgradeId === opts.upgradeId : true
    if (!matches || r.status === 'liberada' || (opts.onlyBlocked && r.status !== 'bloqueada')) return r
    const lock = locks.get(r.code)
    if (lock && lock.bookingId === booking.id) tx.delete(db().collection(C.allocations).doc(lockId(r.code, booking.date)))
    return { ...r, status: 'liberada' as const }
  })
  return resources
}

export async function readLocks(tx: Transaction, booking: BookingDoc, codes?: string[]) {
  const list = codes ?? booking.resources.map((r) => r.code)
  const refs = list.map((c) => db().collection(C.allocations).doc(lockId(c, booking.date)))
  const snaps = refs.length ? await tx.getAll(...refs) : []
  return new Map(list.map((c, i) => [c, snaps[i]?.exists ? (snaps[i]!.data() as AllocationDoc) : undefined]))
}

/** Expira um bloqueio vencido: reserva expirada, recursos liberados e cobranças pendentes encerradas. */
async function expireBooking(bookingId: string) {
  await db().runTransaction(async (tx) => {
    const ref = db().collection(C.bookings).doc(bookingId)
    const snap = await tx.get(ref)
    const b = snap.data() as BookingDoc | undefined
    const now = nowMs()
    if (!b || b.status !== 'aguardando_pagamento' || b.holdExpiresAt > now) return
    const locks = await readLocks(tx, b)
    const pending = await tx.get(db().collection(C.charges).where('bookingId', '==', b.id).where('status', '==', 'pendente'))
    const dayRef = db().collection(C.customerDays).doc(lockId(b.customerId, b.date))
    const day = await tx.get(dayRef)

    assertTransition('reserva', b.status, 'expirada')
    tx.update(ref, { status: 'expirada', updatedAt: now, resources: releaseLocks(tx, b, locks) })
    for (const c of pending.docs) tx.update(c.ref, { status: 'expirada', updatedAt: now })
    if (day.exists && day.get('bookingId') === b.id) tx.delete(dayRef)
    auditTx(tx, { actorId: null, actorRole: 'sistema', action: 'bloqueio_expirado', entity: 'bookings', entityId: b.id })
  })
}

/** Upgrade não pago no prazo: mantém o plano anterior e libera os recursos extras. */
export function failUpgradeTx(tx: Transaction, upgrade: UpgradeDoc, booking: BookingDoc, locks: Map<string, AllocationDoc | undefined>) {
  tx.update(db().collection(C.upgrades).doc(upgrade.id), { status: 'recusado' })
  return releaseLocks(tx, booking, locks, { upgradeId: upgrade.id, onlyBlocked: true })
}

async function expireUpgrade(upgradeId: string) {
  await db().runTransaction(async (tx) => {
    const uRef = db().collection(C.upgrades).doc(upgradeId)
    const u = (await tx.get(uRef)).data() as UpgradeDoc | undefined
    if (!u || u.status !== 'pendente' || u.expiresAt > nowMs()) return
    const bRef = db().collection(C.bookings).doc(u.bookingId)
    const b = (await tx.get(bRef)).data() as BookingDoc
    const codes = b.resources.filter((r) => r.upgradeId === u.id).map((r) => r.code)
    const locks = await readLocks(tx, b, codes)
    const pending = await tx.get(db().collection(C.charges).where('upgradeId', '==', u.id).where('status', '==', 'pendente'))
    const resources = failUpgradeTx(tx, u, b, locks)
    tx.update(bRef, { resources, updatedAt: nowMs() })
    for (const c of pending.docs) tx.update(c.ref, { status: 'expirada', updatedAt: nowMs() } satisfies Partial<ChargeDoc>)
  })
}

/**
 * Varredura de bloqueios vencidos. Roda antes de leituras e operações (e periodicamente pelo
 * instrumentation.ts). Mesmo sem ela a disponibilidade já é correta: trava vencida não ocupa recurso.
 */
export async function releaseExpiredHolds() {
  const now = nowMs()
  const [holds, ups] = await Promise.all([
    db().collection(C.bookings).where('status', '==', 'aguardando_pagamento').where('holdExpiresAt', '<=', now).get(),
    db().collection(C.upgrades).where('status', '==', 'pendente').where('expiresAt', '<=', now).get(),
  ])
  for (const d of holds.docs) await expireBooking(d.id)
  for (const d of ups.docs) await expireUpgrade(d.id)
  return holds.size + ups.size
}
