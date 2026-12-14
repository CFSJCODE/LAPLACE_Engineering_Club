// Define o papel de uma conta já criada no site (cliente, operacao, financeiro, admin).
// Uso: $env:GOOGLE_OAUTH_ACCESS_TOKEN = gcloud auth print-access-token; npx tsx scripts/definir-papel.ts laplace-engineering-club pessoa@exemplo.com admin
import { Firestore } from '@google-cloud/firestore'
import { OAuth2Client } from 'google-auth-library'

const [projectId, email, role] = process.argv.slice(2)
const ROLES = ['cliente', 'operacao', 'financeiro', 'admin']
if (!projectId || !email || !role || !ROLES.includes(role)) throw new Error(`Uso: definir-papel.ts <projeto> <email> <${ROLES.join('|')}>`)
const token = process.env.GOOGLE_OAUTH_ACCESS_TOKEN
if (!token) throw new Error('Defina GOOGLE_OAUTH_ACCESS_TOKEN com o token do gcloud.')
if (process.env.FIRESTORE_EMULATOR_HOST) delete process.env.FIRESTORE_EMULATOR_HOST

const authClient = new OAuth2Client()
authClient.setCredentials({ access_token: token })
const db = new Firestore({ projectId, authClient, preferRest: true })
const snap = await db.collection('users').where('email', '==', email.trim().toLowerCase()).limit(1).get()
if (snap.empty) throw new Error('Conta não encontrada. A pessoa precisa criar a conta no site primeiro.')
const doc = snap.docs[0]!
await doc.ref.update({ role })
await db.collection('auditLog').add({ actorId: null, actorRole: 'script', action: 'papel_definido', entity: 'users', entityId: doc.id, data: { role }, createdAt: Date.now() })
console.log(`Papel de ${email}: ${role}.`)
