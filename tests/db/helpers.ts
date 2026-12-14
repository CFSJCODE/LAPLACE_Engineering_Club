import { initializeApp, deleteApp, type App } from 'firebase-admin/app'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { seed } from '../../scripts/seed'
import type { SessionUser } from '@/server/auth/service'
import { upcomingBookableDates, businessToday } from '@/domain/dates'
import { db } from '@/server/firebase'

export async function resetTestDb() {
  return seed({ quiet: true })
}

/** Segunda instância independente do Firestore: outra "sessão" disputando a mesma vaga. */
export function secondStore(name: string): { store: Firestore; close: () => Promise<void> } {
  const app: App = initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID }, name)
  return { store: getFirestore(app), close: () => deleteApp(app) }
}

export async function userByEmail(email: string): Promise<SessionUser> {
  const snap = await db().collection('users').where('email', '==', email).limit(1).get()
  const d = snap.docs[0]!
  const p = d.data()
  return { id: d.id, email: p.email, fullName: p.fullName, role: p.role, emailVerified: true, mfaRequired: p.mfaRequired }
}

/** Datas úteis futuras (exclui hoje para não depender do horário de execução). */
export function futureDates(n: number): string[] {
  const now = new Date()
  const today = businessToday(now)
  return upcomingBookableDates(now, n + 1).filter((d) => d > today).slice(0, n)
}

export async function docs<T = Record<string, unknown>>(collection: string, ...where: [string, FirebaseFirestore.WhereFilterOp, unknown][]): Promise<(T & { _id: string })[]> {
  let q: FirebaseFirestore.Query = db().collection(collection)
  for (const [f, op, v] of where) q = q.where(f, op, v)
  return (await q.get()).docs.map((d) => ({ _id: d.id, ...(d.data() as T) }))
}

/** Acesso como navegador (sem credencial de servidor) direto na API REST do emulador: as regras se aplicam. */
export async function browserGet(pathInDb: string) {
  const host = process.env.FIRESTORE_EMULATOR_HOST
  const res = await fetch(`http://${host}/v1/projects/${process.env.FIREBASE_PROJECT_ID}/databases/(default)/documents/${pathInDb}`)
  return res.status
}

export async function browserPatch(pathInDb: string, fields: Record<string, unknown>) {
  const host = process.env.FIRESTORE_EMULATOR_HOST
  const res = await fetch(`http://${host}/v1/projects/${process.env.FIREBASE_PROJECT_ID}/databases/(default)/documents/${pathInDb}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ fields }),
  })
  return res.status
}
