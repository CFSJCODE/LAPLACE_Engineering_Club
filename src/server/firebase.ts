import 'server-only'
import { initializeApp, getApps, applicationDefault, type App, type Credential } from 'firebase-admin/app'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { getAuth, type Auth } from 'firebase-admin/auth'
import { Firestore as FirestoreClient } from '@google-cloud/firestore'
import { ExternalAccountClient, OAuth2Client, type AuthClient } from 'google-auth-library'
import { getVercelOidcToken } from '@vercel/oidc'

// Firebase Admin: único caminho de acesso aos dados. O navegador nunca fala com o Firestore
// (firestore.rules nega tudo); o servidor aplica as regras de negócio e a separação por cliente.
//
// Credenciais, sem chave privada em lugar nenhum:
// - emulador local: sem credencial;
// - Vercel: federação de identidade (o token OIDC da Vercel vira um token curto da conta de serviço);
// - scripts locais contra o projeto real: token do gcloud do responsável (GOOGLE_OAUTH_ACCESS_TOKEN);
// - outros ambientes Google: credencial padrão do ambiente.

export const projectId = () => process.env.FIREBASE_PROJECT_ID ?? 'demo-laplace'
export const usingEmulator = () => Boolean(process.env.FIRESTORE_EMULATOR_HOST)

type Global = typeof globalThis & { __laplaceDb?: Firestore; __laplaceAuthClient?: AuthClient | null }
const g = globalThis as Global

/** Cliente de autenticação explícito (Vercel ou script local), ou null para a credencial padrão. */
function authClient(): AuthClient | null {
  if (g.__laplaceAuthClient !== undefined) return g.__laplaceAuthClient
  let client: AuthClient | null = null
  const { GCP_PROJECT_NUMBER, GCP_WORKLOAD_IDENTITY_POOL_ID, GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID, GCP_SERVICE_ACCOUNT_EMAIL } = process.env
  if (!usingEmulator() && GCP_PROJECT_NUMBER && GCP_WORKLOAD_IDENTITY_POOL_ID && GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID && GCP_SERVICE_ACCOUNT_EMAIL) {
    client = ExternalAccountClient.fromJSON({
      type: 'external_account',
      audience: `//iam.googleapis.com/projects/${GCP_PROJECT_NUMBER}/locations/global/workloadIdentityPools/${GCP_WORKLOAD_IDENTITY_POOL_ID}/providers/${GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID}`,
      subject_token_type: 'urn:ietf:params:oauth:token-type:jwt',
      token_url: 'https://sts.googleapis.com/v1/token',
      service_account_impersonation_url: `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${GCP_SERVICE_ACCOUNT_EMAIL}:generateAccessToken`,
      // O token OIDC vem do cabeçalho da requisição na Vercel; por isso é lido só quando o token do Google vence.
      subject_token_supplier: { getSubjectToken: () => getVercelOidcToken() },
    })
  } else if (!usingEmulator() && process.env.GOOGLE_OAUTH_ACCESS_TOKEN) {
    const oauth = new OAuth2Client()
    oauth.setCredentials({ access_token: process.env.GOOGLE_OAUTH_ACCESS_TOKEN })
    client = oauth
  }
  g.__laplaceAuthClient = client
  return client
}

/** Token de acesso do servidor para chamadas administrativas às APIs do Google. */
export async function serverAccessToken(): Promise<{ token: string; expiresAt: number }> {
  const client = authClient()
  if (client) {
    const { token } = await client.getAccessToken()
    if (!token) throw new Error('Sem token de acesso do Google.')
    return { token, expiresAt: client.credentials.expiry_date ?? Date.now() + 30 * 60_000 }
  }
  const t = await applicationDefault().getAccessToken()
  return { token: t.access_token, expiresAt: Date.now() + t.expires_in * 1000 }
}

function credential(): Credential | undefined {
  if (usingEmulator()) return undefined
  if (!authClient()) return applicationDefault()
  return {
    getAccessToken: async () => {
      const t = await serverAccessToken()
      return { access_token: t.token, expires_in: Math.max(60, Math.floor((t.expiresAt - Date.now()) / 1000)) }
    },
  }
}

function app(): App {
  const existing = getApps().find((a) => a.name === '[DEFAULT]')
  if (existing) return existing
  const cred = credential()
  return initializeApp(cred ? { projectId: projectId(), credential: cred } : { projectId: projectId() })
}

export function db(): Firestore {
  if (!g.__laplaceDb) {
    const client = authClient()
    if (client) {
      // O Admin SDK só aceita chave ou credencial padrão para o Firestore; com federação,
      // o cliente do Firestore recebe o cliente de autenticação diretamente (REST, bom para funções).
      g.__laplaceDb = new FirestoreClient({ projectId: projectId(), authClient: client, preferRest: true, ignoreUndefinedProperties: true }) as unknown as Firestore
    } else {
      g.__laplaceDb = getFirestore(app())
      g.__laplaceDb.settings({ ignoreUndefinedProperties: true })
    }
  }
  return g.__laplaceDb
}

/** Troca a instância (os testes usam duas conexões independentes para disputar a mesma vaga). */
export function setDb(next: Firestore | undefined) {
  g.__laplaceDb = next
}

export function adminAuth(): Auth {
  return getAuth(app())
}
