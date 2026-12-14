// Dados sintéticos e reproduzíveis para a demonstração, gravados no emulador do Firebase.
// Uso: tsx scripts/seed.ts
// Recusa rodar fora do emulador (FIRESTORE_EMULATOR_HOST e FIREBASE_AUTH_EMULATOR_HOST) ou sem DEMO_MODE=true.
import path from 'node:path'
import { existsSync } from 'node:fs'
import { initializeApp, getApps, deleteApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { getAuth } from 'firebase-admin/auth'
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
const STATION_DESC = 'Workstation, monitor 27", bancada antiestática, ferro de solda, fonte e multímetro.'

const RESOURCES = [
  { code: 'BC-01', type: 'estacao', name: 'Bancada 01', description: STATION_DESC, maxTier: 3, restrictions: '' },
  { code: 'BC-02', type: 'estacao', name: 'Bancada 02', description: STATION_DESC, maxTier: 3, restrictions: '' },
  { code: 'BC-03', type: 'estacao', name: 'Bancada 03', description: STATION_DESC.replace('27"', '24"'), maxTier: 3, restrictions: 'Sem exaustão dedicada: solda com fluxo sem chumbo apenas.' },
  { code: 'PC-01', type: 'estacao', name: 'Projeto 01', description: 'Workstation e monitor 27" para modelagem e simulação. Sem bancada.', maxTier: 1, restrictions: 'Não comporta solda nem instrumentos.' },
  { code: 'PC-02', type: 'estacao', name: 'Projeto 02', description: 'Workstation e monitor 24" para modelagem e simulação. Sem bancada.', maxTier: 1, restrictions: 'Não comporta solda nem instrumentos.' },
  { code: 'OSC-01', type: 'osciloscopio', name: 'Osciloscópio 01', description: 'Osciloscópio digital de 4 canais (único da unidade, compartilhado entre as bancadas).', maxTier: null, restrictions: 'Uso exclusivo por diária.' },
  { code: 'MIC-01', type: 'microscopio', name: 'Microscópio 01', description: 'Microscópio estéreo para inspeção de solda.', maxTier: null, restrictions: '' },
  { code: 'MIC-02', type: 'microscopio', name: 'Microscópio 02', description: 'Microscópio estéreo para inspeção de solda.', maxTier: null, restrictions: '' },
] as const
const TYPE_NAME: Record<string, string> = { estacao: 'Estação', osciloscopio: 'Osciloscópio', microscopio: 'Microscópio' }

function assertEmulator() {
  const fs = process.env.FIRESTORE_EMULATOR_HOST
  const au = process.env.FIREBASE_AUTH_EMULATOR_HOST
  const local = (h?: string) => !!h && /^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(h)
  if (!local(fs) || !local(au)) throw new Error('Carga de dados recusada: só roda contra o emulador local do Firebase.')
  if (process.env.DEMO_MODE !== 'true') throw new Error('Carga de dados recusada: DEMO_MODE precisa ser true.')
  return { fs: fs!, au: au! }
}

export async function seed(opts: { quiet?: boolean; now?: Date } = {}) {
  const hosts = assertEmulator()
  const projectId = process.env.FIREBASE_PROJECT_ID ?? 'demo-laplace'
  if (!projectId.startsWith('demo-')) throw new Error('Carga de dados recusada: o projeto do emulador precisa começar com "demo-".')
  const log = (m: string) => !opts.quiet && console.log(m)
  const now = opts.now ?? new Date()
  const t = now.getTime()

  // Zera o emulador (endpoints exclusivos do emulador; não existem em produção).
  await fetch(`http://${hosts.fs}/emulator/v1/projects/${projectId}/databases/(default)/documents`, { method: 'DELETE' })
  await fetch(`http://${hosts.au}/emulator/v1/projects/${projectId}/accounts`, { method: 'DELETE' })

  const app = getApps().find((a) => a.name === 'seed') ?? initializeApp({ projectId }, 'seed')
  const db = getFirestore(app)
  const auth = getAuth(app)
  const batch = db.batch()

  batch.set(db.doc('settings/business'), { timezone: 'America/Sao_Paulo', opensAt: '09:00', closesAt: '18:00', openWeekdays: [1, 2, 3, 4, 5], horizonDays: 60, holdMinutes: Number(process.env.HOLD_MINUTES ?? 10) })
  batch.set(db.doc('counters/bookings'), { next: 1001 })
  const plans = [
    { code: 'projeto', name: 'Projeto', tier: 1, purpose: 'Planejar e modelar', includes: ['Workstation', 'Monitor', 'Área de projeto', 'Programas autorizados da estação'], requirements: [] },
    { code: 'bancada', name: 'Bancada', tier: 2, purpose: 'Montar e testar', includes: ['Tudo de Projeto', 'Ferro de solda com suporte', 'Ferramentas manuais', 'Fonte de bancada', 'Multímetro'], requirements: [] },
    { code: 'instrumentacao', name: 'Instrumentação', tier: 3, purpose: 'Medir e inspecionar', includes: ['Tudo de Bancada', 'Osciloscópio reservado', 'Microscópio reservado'], requirements: [{ type: 'osciloscopio', quantity: 1 }, { type: 'microscopio', quantity: 1 }] },
  ]
  for (const p of plans) batch.set(db.doc(`plans/${p.code}`), p)
  for (const r of RESOURCES) {
    batch.set(db.doc(`resources/${r.code}`), {
      ...r,
      typeName: TYPE_NAME[r.type],
      isStation: r.type === 'estacao',
      software: r.type === 'estacao' ? SOFTWARE : [],
      active: true,
    })
  }
  const pvId = 'v1-2026-12'
  batch.set(db.doc(`priceVersions/${pvId}`), { label: 'Hipóteses v1 · dez/2026', validFrom: t - 86_400_000, note: 'Valores de teste da proposta. Editáveis.', prices: { projeto: 6900, bancada: 10900, instrumentacao: 15900 } })
  const policy = {
    version: 'v1-demo',
    summary: 'Política de demonstração: cancelando até 24 horas antes da abertura do dia, o valor é estornado integralmente. Depois disso, a diária não é reembolsada. Bloqueios não pagos podem ser cancelados a qualquer momento, sem custo.',
    fullRefundHoursBefore: 24,
    validFrom: t - 86_400_000,
  }
  batch.set(db.doc('policies/v1-demo'), policy)

  const today = businessToday(now)
  const open = upcomingBookableDates(now, 10)
  const nextDay = open.find((d) => d > today) ?? addDays(today, 1)
  // Recurso em manutenção (requisito da demonstração).
  batch.set(db.collection('maintenance').doc(), { resourceCode: 'MIC-02', startsOn: today, endsOn: addDays(today, 30), reason: 'Troca da lâmpada de anel e recalibração', closedAt: null, createdBy: 'seed', createdAt: t })

  const users: Record<string, string> = {}
  for (const u of DEMO_USERS) {
    const rec = await auth.createUser({ email: u.email, password: DEMO_PASSWORD, displayName: u.name, emailVerified: true })
    users[u.key] = rec.uid
    batch.set(db.doc(`users/${rec.uid}`), { email: u.email, fullName: u.name, role: u.role, emailVerified: true, mfaRequired: u.role === 'admin', createdAt: t, isDemo: true })
  }

  // Reservas confirmadas para a agenda: hoje (Bruno, BC-01 Bancada) e próximo dia útil (Bruno, PC-01 Projeto).
  let seq = 1001
  function confirmed(station: (typeof RESOURCES)[number], date: string, plan: 'projeto' | 'bancada', cents: number) {
    const ref = db.collection('bookings').doc()
    const code = `LAP-${seq++}`
    const chargeId = `sim_ch_seed_${code}`
    batch.set(ref, {
      id: ref.id,
      code,
      customerId: users.bruno,
      customerName: 'Bruno Demonstração',
      customerEmail: 'bruno@demo.laplace.test',
      stationCode: station.code,
      stationName: station.name,
      stationMaxTier: station.maxTier,
      date,
      plan,
      originalPlan: plan,
      priceVersionId: pvId,
      priceVersionLabel: 'Hipóteses v1 · dez/2026',
      baseAmount: cents,
      status: 'confirmada',
      holdExpiresAt: t - 3_600_000,
      createdAt: t - 4_200_000,
      updatedAt: t - 3_900_000,
      confirmedAt: t - 3_900_000,
      cancelledAt: null,
      cancelReason: null,
      maintenanceAlert: false,
      policy: { id: 'v1-demo', version: policy.version, summary: policy.summary, fullRefundHoursBefore: 24 },
      policyAcceptedAt: t - 4_200_000,
      requestKey: null,
      resources: [{ code: station.code, name: station.name, type: 'estacao', status: 'ativa', upgradeId: null }],
      visit: { status: 'agendada', equipmentCheckedAt: null, equipmentCheckedBy: null, checkedInAt: null, checkedInBy: null, checkedOutAt: null, checkedOutBy: null, notes: null },
    })
    batch.set(db.doc(`allocations/${station.code}__${date}`), { resourceCode: station.code, resourceType: 'estacao', date, bookingId: ref.id, upgradeId: null, status: 'ativa', expiresAt: null })
    batch.set(db.doc(`customerDays/${users.bruno}__${date}`), { bookingId: ref.id, customerId: users.bruno, date })
    batch.set(db.doc(`charges/${chargeId}`), {
      id: chargeId, bookingId: ref.id, bookingCode: code, customerId: users.bruno, customerName: 'Bruno Demonstração', businessDate: date,
      upgradeId: null, purpose: 'diaria', method: 'pix', amount: cents, currency: 'BRL', provider: 'simulador', idempotencyKey: `diaria:${ref.id}:1`,
      status: 'paga', createdAt: t - 4_140_000, updatedAt: t - 3_900_000, paidAt: t - 3_900_000, expiresAt: t - 3_600_000,
    })
    const evId = `sim_evt_seed_${code}`
    batch.set(db.doc(`paymentEvents/simulador__${evId}`), {
      provider: 'simulador', eventId: evId, type: 'charge.paid', outcome: 'confirmada', chargeId, bookingCode: code, receivedAt: t - 3_900_000,
      payload: JSON.stringify({ id: evId, type: 'charge.paid', data: { charge_id: chargeId, amount_cents: cents, currency: 'BRL' } }),
    })
    return code
  }
  const c1 = confirmed(RESOURCES[0], today, 'bancada', 10900)
  const c2 = confirmed(RESOURCES[3], nextDay, 'projeto', 6900)
  batch.set(db.doc('counters/bookings'), { next: seq })
  await batch.commit()

  log(`Dados de demonstração carregados no emulador (hoje: ${today}; próximo dia útil: ${nextDay}).`)
  log(`Reservas confirmadas de exemplo: ${c1} (hoje, BC-01) e ${c2} (${nextDay}, PC-01).`)
  log(`Contas de teste (senha de demonstração: ${DEMO_PASSWORD}):`)
  for (const u of DEMO_USERS) log(`  ${u.role.padEnd(11)} ${u.email}`)
  await deleteApp(app)
  return { users, today, nextDay, priceVersionId: pvId }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)
if (isMain) {
  seed().catch((err) => {
    console.error(err.message)
    process.exit(1)
  })
}
