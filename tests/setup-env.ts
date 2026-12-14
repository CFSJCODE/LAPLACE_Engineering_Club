import path from 'node:path'
import { existsSync } from 'node:fs'

const root = path.resolve(import.meta.dirname, '..')
if (existsSync(path.join(root, '.env.local'))) process.loadEnvFile(path.join(root, '.env.local'))

// Os testes usam um projeto próprio no emulador (nunca o da demonstração em uso no navegador).
process.env.FIREBASE_PROJECT_ID = 'demo-laplace-test'
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080'
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099'
process.env.DEMO_MODE = 'true'
