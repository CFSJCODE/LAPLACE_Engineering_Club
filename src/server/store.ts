import 'server-only'
import { FieldValue, type Transaction } from 'firebase-admin/firestore'
import { randomBytes } from 'node:crypto'
import { db } from './firebase'
import type { Role } from './roles'

export type { Role }

/** Coleções. Documentos de trava usam id determinístico para que a transação seja a garantia de exclusividade. */
export const C = {
  settings: 'settings',
  plans: 'plans',
  prices: 'priceVersions',
  policies: 'policies',
  resources: 'resources',
  maintenance: 'maintenance',
  /** Trava de recurso por dia: id `${recurso}__${data}`. Existir e estar viva = recurso ocupado. */
  allocations: 'allocations',
  /** Trava de cliente por dia: id `${uid}__${data}` (uma diária cobre uma pessoa). */
  customerDays: 'customerDays',
  /** Repetição de envio do mesmo formulário: id `${uid}__${chave}`. */
  requestKeys: 'requestKeys',
  counters: 'counters',
  bookings: 'bookings',
  charges: 'charges',
  paymentEvents: 'paymentEvents',
  cases: 'reconciliationCases',
  refunds: 'refunds',
  upgrades: 'upgrades',
  alerts: 'bookingAlerts',
  users: 'users',
  audit: 'auditLog',
  mailbox: 'demoMailbox',
  loginFailures: 'loginFailures',
} as const

export const lockId = (a: string, b: string) => `${a}__${b}`
export const newId = (prefix: string) => `${prefix}_${randomBytes(10).toString('base64url')}`

export type AllocationDoc = {
  resourceCode: string
  resourceType: string
  date: string
  bookingId: string
  upgradeId: string | null
  status: 'bloqueada' | 'ativa'
  /** ms desde a época; só para bloqueios */
  expiresAt: number | null
}

/** Uma trava só ocupa o recurso se estiver ativa ou se for um bloqueio ainda dentro do prazo. */
export function isLive(a: AllocationDoc | undefined, now: number): boolean {
  if (!a) return false
  return a.status === 'ativa' || (a.status === 'bloqueada' && (a.expiresAt ?? 0) > now)
}

type AuditEntry = { actorId: string | null; actorRole: string; action: string; entity: string; entityId?: string; data?: unknown }

const auditDoc = (e: AuditEntry) => ({ ...e, entityId: e.entityId ?? null, data: e.data ?? {}, createdAt: Date.now() })

/** Registro de auditoria gravado na mesma transação da operação. */
export function auditTx(tx: Transaction, entry: AuditEntry) {
  tx.set(db().collection(C.audit).doc(), auditDoc(entry))
}

export async function audit(entry: AuditEntry) {
  await db().collection(C.audit).add(auditDoc(entry))
}

export { FieldValue }

import { canTransition, TRANSITIONS } from '@/domain/states'
import { DomainError } from '@/domain/errors'

/** Substitui os gatilhos do banco relacional: nenhuma mudança de estado fora da máquina de estados. */
export function assertTransition<M extends keyof typeof TRANSITIONS>(machine: M, from: string, to: string) {
  if (from === to) return
  if (!canTransition(machine, from as never, to as never)) {
    throw new DomainError('ESTADO_INVALIDO', `Transição inválida (${machine}): ${from} → ${to}.`)
  }
}
