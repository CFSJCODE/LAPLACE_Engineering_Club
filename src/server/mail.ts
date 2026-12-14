import 'server-only'
import { withTx, type Tx } from './db'
import { isDemoMode } from './config'

// Envio de e-mail. Na demonstração, as mensagens ficam numa caixa local visível em /demo/emails.
// Para produção, trocar por um provedor transacional mantendo esta assinatura.
export async function sendMail(tx: Tx, msg: { to: string; subject: string; body: string; actionUrl?: string }) {
  await tx.query('INSERT INTO demo_mailbox (to_email, subject, body, action_url) VALUES ($1, $2, $3, $4)', [
    msg.to,
    msg.subject,
    msg.body,
    msg.actionUrl ?? null,
  ])
}

export type DemoMail = { id: number; to: string; subject: string; body: string; actionUrl: string | null; createdAt: string }

/** Caixa de saída simulada. Só existe no ambiente de demonstração (DEMO_MODE=true). */
export async function listDemoMailbox(filterEmail?: string | null): Promise<DemoMail[]> {
  if (!isDemoMode()) return []
  return withTx({ kind: 'sistema' }, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, to_email, subject, body, action_url, created_at FROM demo_mailbox
        WHERE ($1::text IS NULL OR to_email = lower($1)) ORDER BY created_at DESC LIMIT 30`,
      [filterEmail?.trim() || null],
    )
    return rows.map((r) => ({
      id: Number(r.id),
      to: r.to_email,
      subject: r.subject,
      body: r.body,
      actionUrl: r.action_url,
      createdAt: r.created_at.toISOString(),
    }))
  })
}
