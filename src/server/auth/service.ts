import 'server-only'
import { z } from 'zod'
import { withTx, audit, pgCode, UNIQUE_VIOLATION, type Role, type Tx } from '../db'
import { DomainError } from '@/domain/errors'
import { appUrl } from '../config'
import { hashPassword, verifyPassword, dummyHash, newToken, tokenHash, passwordProblem } from './password'
import { sendMail } from '../mail'

// Serviço de identidade local. Interface pensada para ser trocada pelo Supabase Auth:
// cadastro, verificação de e-mail, entrada, recuperação de acesso e encerramento de sessão.

export const SESSION_DAYS = 7
const VERIFY_HOURS = 24
const RESET_MINUTES = 30
const MAX_FAILED_LOGINS = 5
const FAILED_WINDOW_MINUTES = 15

export type SessionUser = {
  id: string
  email: string
  fullName: string
  role: Role
  emailVerified: boolean
  mfaRequired: boolean
}

const emailSchema = z.string().trim().toLowerCase().pipe(z.email({ message: 'Informe um e-mail válido.' }))

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Informe seu nome.').max(120),
  email: emailSchema,
  password: z.string().superRefine((v, ctx) => {
    const p = passwordProblem(v)
    if (p) ctx.addIssue({ code: 'custom', message: p })
  }),
})

function safeNext(next: string | null | undefined): string {
  // Apenas caminhos internos: evita redirecionamento aberto.
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/minhas-reservas'
}

async function issueToken(tx: Tx, userId: string, kind: 'verificar_email' | 'redefinir_senha', minutes: number) {
  const token = newToken()
  await tx.query(
    `UPDATE auth_tokens SET used_at = now() WHERE user_id = $1 AND kind = $2 AND used_at IS NULL`,
    [userId, kind],
  )
  await tx.query(
    `INSERT INTO auth_tokens (user_id, kind, token_hash, expires_at) VALUES ($1, $2, $3, now() + make_interval(mins => $4))`,
    [userId, kind, tokenHash(token), minutes],
  )
  return token
}

export async function registerUser(input: z.input<typeof registerSchema>, next?: string | null) {
  const data = registerSchema.parse(input)
  const passwordHash = await hashPassword(data.password)
  return withTx({ kind: 'sistema' }, async (tx) => {
    let userId: string
    try {
      const { rows } = await tx.query(
        `INSERT INTO users (email, full_name, password_hash) VALUES ($1, $2, $3) RETURNING id`,
        [data.email, data.fullName, passwordHash],
      )
      userId = rows[0].id
    } catch (err) {
      if (pgCode(err) === UNIQUE_VIOLATION) {
        throw new DomainError('ENTRADA_INVALIDA', 'Já existe uma conta com este e-mail. Entre ou recupere o acesso.', { field: 'email' })
      }
      throw err
    }
    const token = await issueToken(tx, userId, 'verificar_email', VERIFY_HOURS * 60)
    const link = `${appUrl()}/verificar-email?token=${token}&next=${encodeURIComponent(safeNext(next))}`
    await sendMail(tx, {
      to: data.email,
      subject: 'Confirme seu e-mail na Laplace',
      body: `Olá, ${data.fullName}. Confirme seu e-mail para concluir reservas. O link vale por ${VERIFY_HOURS} horas.`,
      actionUrl: link,
    })
    await audit(tx, { actorId: userId, actorRole: 'cliente', action: 'conta_criada', entity: 'users', entityId: userId })
    return { userId }
  })
}

export async function resendVerification(userId: string, next?: string | null) {
  return withTx({ kind: 'sistema' }, async (tx) => {
    const { rows } = await tx.query('SELECT email, full_name, email_verified_at FROM users WHERE id = $1', [userId])
    const u = rows[0]
    if (!u || u.email_verified_at) return
    const token = await issueToken(tx, userId, 'verificar_email', VERIFY_HOURS * 60)
    await sendMail(tx, {
      to: u.email,
      subject: 'Confirme seu e-mail na Laplace',
      body: `Olá, ${u.full_name}. Use o link abaixo para confirmar seu e-mail.`,
      actionUrl: `${appUrl()}/verificar-email?token=${token}&next=${encodeURIComponent(safeNext(next))}`,
    })
  })
}

export async function verifyEmail(token: string): Promise<{ ok: boolean }> {
  return withTx({ kind: 'sistema' }, async (tx) => {
    const { rows } = await tx.query(
      `UPDATE auth_tokens SET used_at = now()
        WHERE token_hash = $1 AND kind = 'verificar_email' AND used_at IS NULL AND expires_at > now()
        RETURNING user_id`,
      [tokenHash(token)],
    )
    if (!rows[0]) return { ok: false }
    await tx.query('UPDATE users SET email_verified_at = coalesce(email_verified_at, now()) WHERE id = $1', [rows[0].user_id])
    await audit(tx, { actorId: rows[0].user_id, actorRole: 'cliente', action: 'email_verificado', entity: 'users', entityId: rows[0].user_id })
    return { ok: true }
  })
}

export async function login(emailRaw: string, password: string, userAgent?: string | null) {
  const email = emailSchema.safeParse(emailRaw)
  const generic = new DomainError('NAO_AUTENTICADO', 'E-mail ou senha incorretos.')
  if (!email.success || !password) throw generic
  // A falha precisa ser gravada (limite de tentativas), então a transação termina antes do erro.
  const result = await withTx({ kind: 'sistema' }, async (tx) => {
    const { rows: fails } = await tx.query(
      `SELECT count(*)::int AS n FROM audit_log
        WHERE action = 'entrada_recusada' AND data->>'email' = $1 AND created_at > now() - make_interval(mins => $2)`,
      [email.data, FAILED_WINDOW_MINUTES],
    )
    if (fails[0].n >= MAX_FAILED_LOGINS) return { kind: 'limite' as const }
    const { rows } = await tx.query('SELECT id, password_hash, role FROM users WHERE email = $1', [email.data])
    const u = rows[0]
    const ok = await verifyPassword(password, u?.password_hash ?? (await dummyHash()))
    if (!u || !ok) {
      await audit(tx, { actorId: u?.id ?? null, actorRole: 'anonimo', action: 'entrada_recusada', entity: 'users', data: { email: email.data } })
      return { kind: 'recusada' as const }
    }
    const token = newToken()
    await tx.query(
      `INSERT INTO sessions (user_id, token_hash, expires_at, user_agent) VALUES ($1, $2, now() + make_interval(days => $3), $4)`,
      [u.id, tokenHash(token), SESSION_DAYS, userAgent?.slice(0, 200) ?? null],
    )
    await audit(tx, { actorId: u.id, actorRole: u.role, action: 'entrada', entity: 'sessions' })
    return { kind: 'ok' as const, token }
  })
  if (result.kind === 'limite') {
    throw new DomainError('LIMITE_DE_TENTATIVAS', `Muitas tentativas. Aguarde ${FAILED_WINDOW_MINUTES} minutos ou recupere o acesso.`)
  }
  if (result.kind === 'recusada') throw generic
  return { token: result.token }
}

export async function sessionUser(token: string | undefined | null): Promise<SessionUser | null> {
  if (!token) return null
  return withTx({ kind: 'sistema' }, async (tx) => {
    const { rows } = await tx.query(
      `SELECT u.id, u.email, u.full_name, u.role, u.email_verified_at IS NOT NULL AS verified, u.mfa_required
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now()`,
      [tokenHash(token)],
    )
    const r = rows[0]
    return r
      ? { id: r.id, email: r.email, fullName: r.full_name, role: r.role, emailVerified: r.verified, mfaRequired: r.mfa_required }
      : null
  })
}

export async function logout(token: string | undefined | null) {
  if (!token) return
  await withTx({ kind: 'sistema' }, (tx) =>
    tx.query('UPDATE sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL', [tokenHash(token)]),
  )
}

/** Sempre responde igual, exista ou não a conta (não revela e-mails cadastrados). */
export async function requestPasswordReset(emailRaw: string) {
  const email = emailSchema.safeParse(emailRaw)
  if (!email.success) return
  await withTx({ kind: 'sistema' }, async (tx) => {
    const { rows } = await tx.query('SELECT id, full_name FROM users WHERE email = $1', [email.data])
    const u = rows[0]
    if (!u) return
    const token = await issueToken(tx, u.id, 'redefinir_senha', RESET_MINUTES)
    await sendMail(tx, {
      to: email.data,
      subject: 'Redefinição de senha da Laplace',
      body: `Olá, ${u.full_name}. Recebemos um pedido para redefinir sua senha. O link vale por ${RESET_MINUTES} minutos. Se não foi você, ignore esta mensagem.`,
      actionUrl: `${appUrl()}/redefinir-senha?token=${token}`,
    })
    await audit(tx, { actorId: u.id, actorRole: 'cliente', action: 'recuperacao_solicitada', entity: 'users', entityId: u.id })
  })
}

export async function resetPassword(token: string, newPassword: string) {
  const problem = passwordProblem(newPassword)
  if (problem) throw new DomainError('ENTRADA_INVALIDA', problem, { field: 'password' })
  const hash = await hashPassword(newPassword)
  return withTx({ kind: 'sistema' }, async (tx) => {
    const { rows } = await tx.query(
      `UPDATE auth_tokens SET used_at = now()
        WHERE token_hash = $1 AND kind = 'redefinir_senha' AND used_at IS NULL AND expires_at > now()
        RETURNING user_id`,
      [tokenHash(token)],
    )
    const userId = rows[0]?.user_id
    if (!userId) throw new DomainError('ENTRADA_INVALIDA', 'Link inválido ou expirado. Solicite um novo.')
    // Redefinir pelo e-mail também comprova a posse da caixa.
    await tx.query('UPDATE users SET password_hash = $2, email_verified_at = coalesce(email_verified_at, now()) WHERE id = $1', [userId, hash])
    await tx.query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [userId])
    await audit(tx, { actorId: userId, actorRole: 'cliente', action: 'senha_redefinida', entity: 'users', entityId: userId })
  })
}

export { safeNext }
