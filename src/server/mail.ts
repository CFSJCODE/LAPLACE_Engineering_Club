import 'server-only'
import { db } from './firebase'
import { C } from './store'
import { isLocalDemo } from './config'

// Envio de e-mail. Na demonstração, as mensagens ficam numa caixa local visível em /demo/emails.
// Para produção, trocar por um provedor transacional mantendo esta assinatura.
export async function sendMail(msg: { to: string; subject: string; body: string; actionUrl?: string }) {
  await db().collection(C.mailbox).add({ to: msg.to.toLowerCase(), subject: msg.subject, body: msg.body, actionUrl: msg.actionUrl ?? null, createdAt: Date.now() })
}

export type DemoMail = { id: string; to: string; subject: string; body: string; actionUrl: string | null; createdAt: string }

/** Caixa de saída simulada. Só existe no ambiente de demonstração (DEMO_MODE=true). */
export async function listDemoMailbox(filterEmail?: string | null): Promise<DemoMail[]> {
  if (!isLocalDemo()) return []
  const f = filterEmail?.trim().toLowerCase()
  let q = db().collection(C.mailbox).orderBy('createdAt', 'desc').limit(30)
  if (f) q = db().collection(C.mailbox).where('to', '==', f).orderBy('createdAt', 'desc').limit(30)
  const snap = await q.get()
  return snap.docs.map((d) => ({
    id: d.id,
    to: d.get('to'),
    subject: d.get('subject'),
    body: d.get('body'),
    actionUrl: d.get('actionUrl'),
    createdAt: new Date(d.get('createdAt') as number).toISOString(),
  }))
}
