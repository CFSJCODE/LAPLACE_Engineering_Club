import 'server-only'
import { initializeApp, getApps, applicationDefault, type App } from 'firebase-admin/app'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { getAuth, type Auth } from 'firebase-admin/auth'

// Firebase Admin: único caminho de acesso aos dados. O navegador nunca fala com o Firestore
// (firestore.rules nega tudo); o servidor aplica as regras de negócio e a separação por cliente.

export const projectId = () => process.env.FIREBASE_PROJECT_ID ?? 'demo-laplace'
export const usingEmulator = () => Boolean(process.env.FIRESTORE_EMULATOR_HOST)

type Global = typeof globalThis & { __laplaceDb?: Firestore }
const g = globalThis as Global

function app(): App {
  const existing = getApps().find((a) => a.name === '[DEFAULT]')
  if (existing) return existing
  // No emulador não há credencial; em produção usa a conta de serviço do ambiente.
  return usingEmulator() ? initializeApp({ projectId: projectId() }) : initializeApp({ projectId: projectId(), credential: applicationDefault() })
}

export function db(): Firestore {
  if (!g.__laplaceDb) {
    g.__laplaceDb = getFirestore(app())
    g.__laplaceDb.settings({ ignoreUndefinedProperties: true })
  }
  return g.__laplaceDb
}

/** Troca a instância (os testes usam duas conexões independentes para disputar a mesma vaga). */
export function setDb(next: Firestore | undefined) {
  g.__laplaceDb = next
}

export function adminAuth(): Auth {
  return getAuth(app())
}
