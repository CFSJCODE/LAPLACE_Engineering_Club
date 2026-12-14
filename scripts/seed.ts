// Dados sintéticos e reproduzíveis para a demonstração. Datas relativas ao dia da execução.
// Uso: tsx scripts/seed.ts [--test]
// Recusa rodar fora de banco local ou sem DEMO_MODE=true.
import path from 'node:path'
import { existsSync } from 'node:fs'
import pg from 'pg'
import { hashPassword } from '../src/server/auth/password'
import { businessToday, upcomingBookableDates, addDays } from '../src/domain/dates'

const root = path.resolve(import.meta.dirname, '..')
if (existsSync(path.join(root, '.env.local'))) process.loadEnvFile(path.join(root, '.env.local'))

export const DEMO_PASSWORD = 'laplace-demo-2026'

export const DEMO_USERS = [
  { key: 'ana', email: 'ana@demo.laplace.test', name: 'Ana Demonstração', role: 'cliente' },
  { key: 'bruno', email: 'bruno@demo.laplace.test', name: 'Bruno Demonstração', role: 'cliente' },
  { key: 'recepcao', email: 'recepcao@demo.laplace.test', name: 'Recepção (demo)', role: 'operacao' },
  { key: 'financeiro', email: 'financeiro@demo.laplace.test', name: 'Financeiro (demo)', role: 'financeiro' },
  { key: 'admin', email: 'admin@demo.laplace.test', name: 'Administração (demo)', role: 'admin' },
] as const

const SOFTWARE = ['KiCad', 'FreeCAD', 'LTspice', 'Python', 'Arduino IDE']

export async function seed(connectionString: string, opts: { quiet?: boolean; now?: Date } = {}) {
  const url = new URL(connectionString)
  if (!['127.0.0.1', 'localhost', '::1'].includes(url.hostname)) throw new Error('Carga de dados recusada: banco não é local.')
  if (process.env.DEMO_MODE !== 'true') throw new Error('Carga de dados recusada: DEMO_MODE precisa ser true.')
  const log = (m: string) => !opts.quiet && console.log(m)
  const client = new pg.Client({ connectionString })
  await client.connect()
  const now = opts.now ?? new Date()
  try {
    await client.query('BEGIN')
    await client.query(`TRUNCATE booking_alerts, refunds, reconciliation_cases, payment_events, charges, visits, allocations,
      booking_upgrades, bookings, maintenance_windows, price_items, price_table_versions, cancellation_policies,
      plan_requirements, resources, resource_types, plans, business_settings, demo_mailbox, audit_log,
      auth_tokens, sessions, users RESTART IDENTITY CASCADE`)
    await client.query('ALTER SEQUENCE booking_code_seq RESTART WITH 1001')

    await client.query(`INSERT INTO business_settings DEFAULT VALUES`)

    await client.query(
      `INSERT INTO plans (code, name, tier, purpose, includes) VALUES
        ('projeto', 'Projeto', 1, 'Planejar e modelar', $1),
        ('bancada', 'Bancada', 2, 'Montar e testar', $2),
        ('instrumentacao', 'Instrumentação', 3, 'Medir e inspecionar', $3)`,
      [
        ['Workstation', 'Monitor', 'Área de projeto', 'Programas autorizados da estação'],
        ['Tudo de Projeto', 'Ferro de solda com suporte', 'Ferramentas manuais', 'Fonte de bancada', 'Multímetro'],
        ['Tudo de Bancada', 'Osciloscópio reservado', 'Microscópio reservado'],
      ],
    )
    await client.query(`INSERT INTO resource_types (code, name, is_station) VALUES
      ('estacao', 'Estação', true), ('osciloscopio', 'Osciloscópio', false), ('microscopio', 'Microscópio', false)`)
    await client.query(`INSERT INTO plan_requirements (plan_code, resource_type_code, quantity) VALUES
      ('instrumentacao', 'osciloscopio', 1), ('instrumentacao', 'microscopio', 1)`)

    const resources: [string, string, string, string, number | null, string][] = [
      ['BC-01', 'estacao', 'Bancada 01', 'Workstation, monitor 27", bancada antiestática, ferro de solda, fonte e multímetro.', 3, ''],
      ['BC-02', 'estacao', 'Bancada 02', 'Workstation, monitor 27", bancada antiestática, ferro de solda, fonte e multímetro.', 3, ''],
      ['BC-03', 'estacao', 'Bancada 03', 'Workstation, monitor 24", bancada antiestática, ferro de solda, fonte e multímetro.', 3, 'Sem exaustão dedicada: solda com fluxo sem chumbo apenas.'],
      ['PC-01', 'estacao', 'Projeto 01', 'Workstation e monitor 27" para modelagem e simulação. Sem bancada.', 1, 'Não comporta solda nem instrumentos.'],
      ['PC-02', 'estacao', 'Projeto 02', 'Workstation e monitor 24" para modelagem e simulação. Sem bancada.', 1, 'Não comporta solda nem instrumentos.'],
      ['OSC-01', 'osciloscopio', 'Osciloscópio 01', 'Osciloscópio digital de 4 canais (único da unidade, compartilhado entre as bancadas).', null, 'Uso exclusivo por diária.'],
      ['MIC-01', 'microscopio', 'Microscópio 01', 'Microscópio estéreo para inspeção de solda.', null, ''],
      ['MIC-02', 'microscopio', 'Microscópio 02', 'Microscópio estéreo para inspeção de solda.', null, ''],
    ]
    const ids: Record<string, string> = {}
    for (const [code, type, name, description, tier, restrictions] of resources) {
      const { rows } = await client.query(
        `INSERT INTO resources (code, type_code, name, description, max_plan_tier, authorized_software, restrictions)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [code, type, name, description, tier, type === 'estacao' ? SOFTWARE : [], restrictions],
      )
      ids[code] = rows[0].id
    }

    const today = businessToday(now)
    const open = upcomingBookableDates(now, 10)
    const nextDay = open.find((d) => d > today) ?? addDays(today, 1)

    // Recurso em manutenção (requisito da demonstração).
    await client.query(
      `INSERT INTO maintenance_windows (resource_id, starts_on, ends_on, reason) VALUES ($1, $2, $3, $4)`,
      [ids['MIC-02'], today, addDays(today, 30), 'Troca da lâmpada de anel e recalibração'],
    )

    const { rows: pv } = await client.query(
      `INSERT INTO price_table_versions (label, valid_from, note) VALUES
         ('Hipóteses v1 · dez/2026', now() - interval '1 day', 'Valores de teste da proposta. Editáveis.') RETURNING id`,
    )
    await client.query(`INSERT INTO price_items (version_id, plan_code, amount_cents) VALUES
      ($1, 'projeto', 6900), ($1, 'bancada', 10900), ($1, 'instrumentacao', 15900)`, [pv[0].id])

    const { rows: pol } = await client.query(
      `INSERT INTO cancellation_policies (version, summary, full_refund_hours_before, valid_from) VALUES
        ('v1-demo', 'Política de demonstração: cancelando até 24 horas antes da abertura do dia, o valor é estornado integralmente. Depois disso, a diária não é reembolsada. Bloqueios não pagos podem ser cancelados a qualquer momento, sem custo.', 24, now() - interval '1 day')
       RETURNING id`,
    )

    const hash = await hashPassword(DEMO_PASSWORD)
    const users: Record<string, string> = {}
    for (const u of DEMO_USERS) {
      const { rows } = await client.query(
        `INSERT INTO users (email, full_name, password_hash, role, email_verified_at, mfa_required, is_demo)
         VALUES ($1, $2, $3, $4, now(), $5, true) RETURNING id`,
        [u.email, u.name, hash, u.role, u.role === 'admin'],
      )
      users[u.key] = rows[0].id
    }

    // Reservas já confirmadas para a agenda: hoje (Bruno, BC-01 Bancada) e próximo dia útil (Bruno, PC-01 Projeto).
    async function confirmed(customer: string, station: string, date: string, plan: string, cents: number) {
      const { rows } = await client.query(
        `INSERT INTO bookings (customer_id, station_id, business_date, plan_code, original_plan_code, price_version_id,
                               base_amount_cents, status, hold_expires_at, policy_id, policy_accepted_at, confirmed_at, created_at)
         VALUES ($1, $2, $3, $4, $4, $5, $6, 'confirmada', now() - interval '1 hour', $7, now() - interval '70 minutes',
                 now() - interval '65 minutes', now() - interval '70 minutes')
         RETURNING id, code`,
        [customer, ids[station], date, plan, pv[0].id, cents, pol[0].id],
      )
      const b = rows[0]
      await client.query(
        `INSERT INTO allocations (booking_id, resource_id, business_date, status) VALUES ($1, $2, $3, 'ativa')`,
        [b.id, ids[station], date],
      )
      const pcid = `sim_ch_seed_${b.code}`
      const { rows: ch } = await client.query(
        `INSERT INTO charges (booking_id, purpose, method, amount_cents, status, provider, provider_charge_id, idempotency_key,
                              expires_at, paid_at, created_at)
         VALUES ($1, 'diaria', 'pix', $2, 'paga', 'simulador', $3, $4, now() - interval '1 hour', now() - interval '65 minutes',
                 now() - interval '69 minutes') RETURNING id`,
        [b.id, cents, pcid, `diaria:${b.id}:1`],
      )
      await client.query(
        `INSERT INTO payment_events (provider, provider_event_id, event_type, charge_id, payload, outcome, received_at)
         VALUES ('simulador', $1, 'charge.paid', $2, $3, 'confirmada', now() - interval '65 minutes')`,
        [`sim_evt_seed_${b.code}`, ch[0].id, JSON.stringify({ id: `sim_evt_seed_${b.code}`, type: 'charge.paid', data: { charge_id: pcid, amount_cents: cents, currency: 'BRL' } })],
      )
      await client.query(`INSERT INTO visits (booking_id) VALUES ($1)`, [b.id])
      return b.code as string
    }
    const c1 = await confirmed(users.bruno!, 'BC-01', today, 'bancada', 10900)
    const c2 = await confirmed(users.bruno!, 'PC-01', nextDay, 'projeto', 6900)

    await client.query('COMMIT')
    log(`Dados de demonstração carregados (hoje em BH: ${today}; próximo dia útil: ${nextDay}).`)
    log(`Reservas confirmadas de exemplo: ${c1} (hoje, BC-01) e ${c2} (${nextDay}, PC-01).`)
    log(`Contas de teste (senha de demonstração: ${DEMO_PASSWORD}):`)
    for (const u of DEMO_USERS) log(`  ${u.role.padEnd(11)} ${u.email}`)
    return { users, resources: ids, today, nextDay, priceVersionId: pv[0].id as string }
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    await client.end()
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)
if (isMain) {
  const url = process.argv.includes('--test') ? process.env.DATABASE_TEST_OWNER_URL : process.env.DATABASE_OWNER_URL
  if (!url) {
    console.error('Defina DATABASE_OWNER_URL (rode `npm run db:init`).')
    process.exit(1)
  }
  seed(url).catch((err) => {
    console.error(err.message)
    process.exit(1)
  })
}
