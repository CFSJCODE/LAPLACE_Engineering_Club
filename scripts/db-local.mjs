#!/usr/bin/env node
// Cluster PostgreSQL próprio do projeto, isolado de qualquer outro cluster da máquina.
// Uso: node scripts/db-local.mjs init | start | stop | status
// - init: cria .data/pg, papéis, bancos (laplace e laplace_test) e .env.local com senhas aleatórias.
// - Só escuta em 127.0.0.1, na porta PGPORT_LOCAL (padrão 54329).
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const dataDir = path.join(root, '.data', 'pg')
const logFile = path.join(root, '.data', 'pg.log')
const envFile = path.join(root, '.env.local')

function readEnv() {
  if (!existsSync(envFile)) return {}
  const out = {}
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m) out[m[1]] = m[2]
  }
  return out
}

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', stdio: opts.stdio ?? 'pipe', env: { ...process.env, ...opts.env } })
  if (r.error) throw r.error
  if (r.status !== 0 && !opts.allowFail) {
    throw new Error(`${cmd} ${args.join(' ')} falhou (${r.status}):\n${r.stdout ?? ''}\n${r.stderr ?? ''}`)
  }
  return r
}

const secret = () => randomBytes(18).toString('base64url')

function port() {
  return readEnv().PGPORT_LOCAL ?? '54329'
}

function start() {
  if (!existsSync(dataDir)) throw new Error('Cluster inexistente. Rode `npm run db:init` primeiro.')
  const st = run('pg_ctl', ['-D', dataDir, 'status'], { allowFail: true })
  if (st.status === 0) {
    console.log('PostgreSQL do projeto já está em execução.')
    return
  }
  run('pg_ctl', ['-D', dataDir, '-l', logFile, '-w', '-t', '60', '-o', `-p ${port()} -c listen_addresses=127.0.0.1`, 'start'], { stdio: 'ignore' })
  console.log(`PostgreSQL do projeto em execução: 127.0.0.1:${port()}`)
}

function stop() {
  if (!existsSync(dataDir)) return console.log('Nada a parar.')
  run('pg_ctl', ['-D', dataDir, '-m', 'fast', 'stop'], { allowFail: true, stdio: 'ignore' })
  console.log('PostgreSQL do projeto parado.')
}

function psqlSuper(sql, db = 'postgres') {
  const env = readEnv()
  run('psql', ['-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-p', port(), '-U', 'laplace_super', '-d', db, '-c', sql], {
    env: { PGPASSWORD: env.PG_SUPER_PASSWORD },
  })
}

function init() {
  if (existsSync(dataDir)) {
    console.log('Cluster já existe em .data/pg. Use `npm run db:start`.')
    return start()
  }
  mkdirSync(path.dirname(dataDir), { recursive: true })
  const env = readEnv()
  const superPw = env.PG_SUPER_PASSWORD ?? secret()
  const ownerPw = secret()
  const appPw = secret()
  const p = env.PGPORT_LOCAL ?? '54329'

  const pwFile = path.join(root, '.data', 'pwfile')
  writeFileSync(pwFile, superPw)
  try {
    run('initdb', ['-D', dataDir, '-U', 'laplace_super', `--pwfile=${pwFile}`, '--auth=scram-sha-256', '-E', 'UTF8', '--locale=C', '--no-instructions'])
  } finally {
    rmSync(pwFile, { force: true })
  }

  if (!existsSync(envFile)) {
    const example = readFileSync(path.join(root, '.env.example'), 'utf8')
    const content = example
      .replace('postgres://laplace_owner:troque-esta-senha@', `postgres://laplace_owner:${ownerPw}@`)
      .replace('postgres://laplace_app:troque-esta-senha-app@', `postgres://laplace_app:${appPw}@`)
      .replace('PAYMENT_WEBHOOK_SECRET=gere-um-valor-aleatorio', `PAYMENT_WEBHOOK_SECRET=${randomBytes(32).toString('hex')}`)
      .replace(/127\.0\.0\.1:54329/g, `127.0.0.1:${p}`)
    writeFileSync(
      envFile,
      `${content}\n# Gerado por db-local.mjs. Uso local apenas.\nPG_SUPER_PASSWORD=${superPw}\nDATABASE_TEST_OWNER_URL=postgres://laplace_owner:${ownerPw}@127.0.0.1:${p}/laplace_test\nDATABASE_TEST_URL=postgres://laplace_app:${appPw}@127.0.0.1:${p}/laplace_test\n`,
    )
  } else if (!env.PG_SUPER_PASSWORD) {
    throw new Error('.env.local já existe sem PG_SUPER_PASSWORD. Remova-o ou acrescente a variável antes do init.')
  }

  start()
  const e = readEnv()
  const ownerUrl = new URL(e.DATABASE_OWNER_URL)
  const appUrl = new URL(e.DATABASE_URL)
  psqlSuper(`CREATE ROLE laplace_owner LOGIN PASSWORD '${decodeURIComponent(ownerUrl.password)}' NOSUPERUSER NOBYPASSRLS CREATEROLE`)
  psqlSuper(`CREATE ROLE laplace_app LOGIN PASSWORD '${decodeURIComponent(appUrl.password)}' NOSUPERUSER NOBYPASSRLS`)
  psqlSuper(`GRANT laplace_app TO laplace_owner WITH ADMIN OPTION`)
  for (const db of ['laplace', 'laplace_test']) {
    psqlSuper(`CREATE DATABASE ${db} OWNER laplace_owner ENCODING 'UTF8'`)
    psqlSuper(`REVOKE ALL ON DATABASE ${db} FROM PUBLIC; GRANT CONNECT ON DATABASE ${db} TO laplace_app`)
    psqlSuper(`CREATE EXTENSION IF NOT EXISTS btree_gist`, db)
  }
  console.log('Cluster, papéis e bancos criados. Próximo passo: npm run db:migrate && npm run db:seed')
}

const cmd = process.argv[2]
try {
  if (cmd === 'init') init()
  else if (cmd === 'start') start()
  else if (cmd === 'stop') stop()
  else if (cmd === 'status') console.log(run('pg_ctl', ['-D', dataDir, 'status'], { allowFail: true }).stdout)
  else console.log('Uso: node scripts/db-local.mjs init|start|stop|status')
} catch (err) {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
}
