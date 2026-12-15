// Cria no projeto real os equipamentos simulados do painel técnico, sem tocar nos que já existem.
// Uso: $env:GOOGLE_OAUTH_ACCESS_TOKEN = gcloud auth print-access-token; npx tsx scripts/seed-equipamentos.ts laplace-engineering-club
import { Firestore } from '@google-cloud/firestore'
import { OAuth2Client } from 'google-auth-library'
import { SIMULATED_DEVICES, simulatedDeviceDoc } from './catalog-data'

const projectId = process.argv[2]
const token = process.env.GOOGLE_OAUTH_ACCESS_TOKEN
if (!projectId || projectId.startsWith('demo-')) throw new Error('Informe o id do projeto real.')
if (!token) throw new Error('Defina GOOGLE_OAUTH_ACCESS_TOKEN com o token do gcloud.')
if (process.env.FIRESTORE_EMULATOR_HOST) delete process.env.FIRESTORE_EMULATOR_HOST

const authClient = new OAuth2Client()
authClient.setCredentials({ access_token: token })
const db = new Firestore({ projectId, authClient, preferRest: true })
let created = 0
for (const d of SIMULATED_DEVICES) {
  const ref = db.doc(`devices/${d.id}`)
  if ((await ref.get()).exists) continue
  await ref.set(simulatedDeviceDoc(d))
  created++
}
console.log(`${created} equipamentos simulados criados em ${projectId}.`)
