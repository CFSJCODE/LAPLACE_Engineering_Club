// Carga do catálogo no projeto Firebase real (sem contas, sem reservas, sem dados de demonstração).
// Uso (PowerShell, com o gcloud do responsável já autenticado):
//   $env:GOOGLE_OAUTH_ACCESS_TOKEN = gcloud auth print-access-token; npx tsx scripts/seed-catalogo.ts laplace-engineering-club
// Idempotente: regrava o catálogo e preserva a data de vigência e o contador de reservas existentes.
import { Firestore } from '@google-cloud/firestore'
import { OAuth2Client } from 'google-auth-library'
import type { Firestore as AdminFirestore } from 'firebase-admin/firestore'
import { writeCatalog, PRICE_VERSION_ID, PRICE_VERSION_V1 } from './catalog-data'

const projectId = process.argv[2]
const token = process.env.GOOGLE_OAUTH_ACCESS_TOKEN
if (!projectId || projectId.startsWith('demo-')) throw new Error('Informe o id do projeto real, por exemplo: laplace-engineering-club')
if (!token) throw new Error('Defina GOOGLE_OAUTH_ACCESS_TOKEN com o token do gcloud.')
if (process.env.FIRESTORE_EMULATOR_HOST) delete process.env.FIRESTORE_EMULATOR_HOST

const authClient = new OAuth2Client()
authClient.setCredentials({ access_token: token })
const db = new Firestore({ projectId, authClient, preferRest: true }) as unknown as AdminFirestore

// Cada versão guarda a própria data de vigência: regravar não muda quando ela começou a valer.
const [v1, v2] = await Promise.all([db.doc(`priceVersions/${PRICE_VERSION_V1}`).get(), db.doc(`priceVersions/${PRICE_VERSION_ID}`).get()])
const validFrom = (v1.get('validFrom') as number | undefined) ?? Date.now() - 60_000
const v2From = (v2.get('validFrom') as number | undefined) ?? Date.now() - 1000
const batch = db.batch()
writeCatalog(db, batch, validFrom, v2From)
const counter = await db.doc('counters/bookings').get()
if (!counter.exists) batch.set(db.doc('counters/bookings'), { next: 1001 })
await batch.commit()
console.log(`Catálogo gravado em ${projectId}.`)
