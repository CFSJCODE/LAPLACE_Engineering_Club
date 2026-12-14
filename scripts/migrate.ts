// Aplica migrações SQL versionadas (db/migrations/NNNN_nome.sql) em ordem, uma vez cada.
// Uso: tsx scripts/migrate.ts [--reset] [--test]
//   --reset  remove todos os objetos do proprietário antes de migrar (somente banco local)
//   --test   usa DATABASE_TEST_OWNER_URL (banco laplace_test)
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import pg from 'pg'

const root = path.resolve(import.meta.dirname, '..')
if (existsSync(path.join(root, '.env.local'))) process.loadEnvFile(path.join(root, '.env.local'))

export async function migrate(connectionString: string, opts: { reset?: boolean; quiet?: boolean } = {}) {
  const url = new URL(connectionString)
  if (!['127.0.0.1', 'localhost', '::1'].includes(url.hostname)) {
    throw new Error(`Recusado: migrações deste script só rodam em banco local (host ${url.hostname}).`)
  }
  const client = new pg.Client({ connectionString })
  await client.connect()
  const log = (m: string) => !opts.quiet && console.log(m)
  try {
    if (opts.reset) {
      log(`Removendo objetos existentes em ${url.pathname.slice(1)}...`)
      await client.query('DROP OWNED BY laplace_owner CASCADE')
    }
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`)
    const dir = path.join(root, 'db', 'migrations')
    const files = readdirSync(dir).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort()
    const applied = new Map<string, string>(
      (await client.query('SELECT version, checksum FROM schema_migrations')).rows.map((r) => [r.version, r.checksum]),
    )
    for (const file of files) {
      const sql = readFileSync(path.join(dir, file), 'utf8')
      const checksum = createHash('sha256').update(sql).digest('hex')
      const prev = applied.get(file)
      if (prev) {
        if (prev !== checksum) throw new Error(`Migração ${file} foi alterada depois de aplicada. Crie uma nova migração.`)
        continue
      }
      await client.query('BEGIN')
      try {
        await client.query(sql)
        await client.query('INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)', [file, checksum])
        await client.query('COMMIT')
        log(`aplicada ${file}`)
      } catch (err) {
        await client.query('ROLLBACK')
        throw new Error(`Falha em ${file}: ${(err as Error).message}`)
      }
    }
    log('Migrações em dia.')
  } finally {
    await client.end()
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)
if (isMain) {
  const test = process.argv.includes('--test')
  const url = test ? process.env.DATABASE_TEST_OWNER_URL : process.env.DATABASE_OWNER_URL
  if (!url) {
    console.error('Defina DATABASE_OWNER_URL (rode `npm run db:init` para gerar .env.local).')
    process.exit(1)
  }
  migrate(url, { reset: process.argv.includes('--reset') }).catch((err) => {
    console.error(err.message)
    process.exit(1)
  })
}
