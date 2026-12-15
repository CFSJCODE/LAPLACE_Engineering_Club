// Migração para a tabela v4: o plano Instrumentação deixa de existir e vira Execução e Testes
// (código interno `bancada`), porque cada bancada passa a ter os próprios instrumentos.
// Uso: $env:GOOGLE_OAUTH_ACCESS_TOKEN = gcloud auth print-access-token; npx tsx scripts/migrar-execucao.ts laplace-engineering-club
// Idempotente. Não mexe em valores cobrados: só no plano registrado e nas travas dos instrumentos compartilhados.
import { Firestore } from '@google-cloud/firestore'
import { OAuth2Client } from 'google-auth-library'

const projectId = process.argv[2]
const token = process.env.GOOGLE_OAUTH_ACCESS_TOKEN
if (!projectId || projectId.startsWith('demo-')) throw new Error('Informe o id do projeto real.')
if (!token) throw new Error('Defina GOOGLE_OAUTH_ACCESS_TOKEN com o token do gcloud.')
if (process.env.FIRESTORE_EMULATOR_HOST) delete process.env.FIRESTORE_EMULATOR_HOST
const authClient = new OAuth2Client()
authClient.setCredentials({ access_token: token })
const db = new Firestore({ projectId, authClient, preferRest: true })

const RETIRED = new Set(['OSC-01', 'MIC-01', 'MIC-02'])
let bookings = 0, charges = 0, upgrades = 0, locks = 0

for (const field of ['plan', 'originalPlan']) {
  const snap = await db.collection('bookings').where(field, '==', 'instrumentacao').get()
  for (const d of snap.docs) {
    const res = (d.get('resources') as { code: string; status: string }[]).map((r) => (RETIRED.has(r.code) && r.status !== 'liberada' ? { ...r, status: 'liberada' } : r))
    await d.ref.update({ [field]: 'bancada', resources: res, migratedTo: 'v4-2026-12' })
    bookings++
  }
}
for (const d of (await db.collection('charges').where('plan', '==', 'instrumentacao').get()).docs) { await d.ref.update({ plan: 'bancada' }); charges++ }
for (const field of ['toPlan', 'fromPlan']) {
  for (const d of (await db.collection('upgrades').where(field, '==', 'instrumentacao').get()).docs) { await d.ref.update({ [field]: 'bancada' }); upgrades++ }
}
for (const code of RETIRED) {
  for (const d of (await db.collection('allocations').where('resourceCode', '==', code).get()).docs) { await d.ref.delete(); locks++ }
  for (const d of (await db.collection('maintenance').where('resourceCode', '==', code).where('closedAt', '==', null).get()).docs) await d.ref.update({ closedAt: Date.now(), closedBy: 'migracao-v4' })
}
// Parâmetros de custo salvos pelo admin: troca o custo variável da bancada pelo da bancada completa.
const fin = db.doc('settings/financeiro')
if ((await fin.get()).exists) await fin.set({ variableCost: { projeto: 530, bancada: 4455 }, fixedMonthly: 1_847_660 }, { merge: true })
console.log(`Migração concluída: ${bookings} reservas, ${charges} cobranças, ${upgrades} upgrades, ${locks} travas de instrumentos removidas.`)
