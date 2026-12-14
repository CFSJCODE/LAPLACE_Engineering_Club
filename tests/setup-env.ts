import path from 'node:path'
import { existsSync } from 'node:fs'

const root = path.resolve(import.meta.dirname, '..')
if (existsSync(path.join(root, '.env.local'))) process.loadEnvFile(path.join(root, '.env.local'))

// Os testes de banco usam sempre o banco laplace_test (nunca o de desenvolvimento).
if (process.env.DATABASE_TEST_URL) process.env.DATABASE_URL = process.env.DATABASE_TEST_URL
process.env.DEMO_MODE = 'true'
