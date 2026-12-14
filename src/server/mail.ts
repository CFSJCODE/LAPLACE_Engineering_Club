import 'server-only'
import type { Tx } from './db'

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
