import 'server-only'
import { z } from 'zod'
import { adminAuth, db, usingEmulator, projectId, serverAccessToken } from '../firebase'
import { C, audit } from '../store'
import type { Role } from '../roles'
import { DomainError } from '@/domain/errors'
import { appUrl } from '../config'
import { newToken, tokenHash, passwordProblem } from './password'
import { sendMail } from '../mail'

// Identidade pelo Firebase Auth. O navegador nunca recebe o token do Firebase: o servidor
// confere a senha, troca o token por um cookie de sessão httpOnly e lê o papel do perfil no Firestore.
// E-mails de verificação e de redefinição:
// - no emulador, links do próprio app (token aleatório guardado só como hash) na caixa simulada /demo/emails;
// - no projeto real, o próprio Firebase envia a mensagem ao dono do endereço. Nenhum link aparece no site.

export type { Role }
export const SESSION_DAYS = 5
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

export type UserProfile = Omit<SessionUser, 'id'> & { createdAt: number }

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

type TokenKind = 'verificar_email' | 'redefinir_senha'

/** Emite um token de uso único. Só o hash vai para o banco; o token em si só existe no e-mail. */
async function issueToken(userId: string, kind: TokenKind, minutes: number) {
  const token = newToken()
  const old = await db().collection('authTokens').where('userId', '==', userId).where('kind', '==', kind).where('usedAt', '==', null).get()
  const batch = db().batch()
  for (const d of old.docs) batch.update(d.ref, { usedAt: Date.now() })
  batch.set(db().collection('authTokens').doc(tokenHash(token)), { userId, kind, expiresAt: Date.now() + minutes * 60_000, usedAt: null })
  await batch.commit()
  return token
}

/** Consome o token numa transação: dois cliques no mesmo link não valem duas vezes. */
async function consumeToken(token: string, kind: TokenKind): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null
  const ref = db().collection('authTokens').doc(tokenHash(token))
  return db().runTransaction(async (tx) => {
    const t = (await tx.get(ref)).data()
    if (!t || t.kind !== kind || t.usedAt !== null || t.expiresAt <= Date.now()) return null
    tx.update(ref, { usedAt: Date.now() })
    return t.userId as string
  })
}

/** No projeto real, pede ao Firebase que envie o e-mail (verificação ou redefinição) direto ao endereço. */
async function firebaseEmail(requestType: 'VERIFY_EMAIL' | 'PASSWORD_RESET', email: string, continuePath: string) {
  const { token } = await serverAccessToken()
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${projectId()}/accounts:sendOobCode`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ requestType, email, continueUrl: `${appUrl()}${continuePath}` }),
    cache: 'no-store',
  })
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { error?: { message?: string } }
    const msg = j.error?.message ?? ''
    // Endereço inexistente na redefinição: responde igual, para não revelar contas.
    if (/EMAIL_NOT_FOUND/.test(msg)) return
    if (/TOO_MANY_ATTEMPTS|RESET_PASSWORD_EXCEED_LIMIT|QUOTA_EXCEEDED/.test(msg)) {
      throw new DomainError('LIMITE_DE_TENTATIVAS', 'Muitos pedidos de e-mail para este endereço. Tente de novo mais tarde.')
    }
    throw new Error(`Falha ao pedir o envio do e-mail (${res.status}).`)
  }
}

const authCode = (err: unknown) => (typeof err === 'object' && err && 'code' in err ? String((err as { code: unknown }).code) : '')

export async function registerUser(input: z.input<typeof registerSchema>, next?: string | null) {
  const data = registerSchema.parse(input)
  let uid: string
  try {
    uid = (await adminAuth().createUser({ email: data.email, password: data.password, displayName: data.fullName, emailVerified: false })).uid
  } catch (err) {
    if (authCode(err) === 'auth/email-already-exists') {
      throw new DomainError('ENTRADA_INVALIDA', 'Já existe uma conta com este e-mail. Entre ou recupere o acesso.', { field: 'email' })
    }
    throw err
  }
  const profile: UserProfile = { email: data.email, fullName: data.fullName, role: 'cliente', emailVerified: false, mfaRequired: false, createdAt: Date.now() }
  await db().collection(C.users).doc(uid).set(profile)
  if (!usingEmulator()) {
    await firebaseEmail('VERIFY_EMAIL', data.email, `/entrar?next=${encodeURIComponent(safeNext(next))}`)
    await audit({ actorId: uid, actorRole: 'cliente', action: 'conta_criada', entity: 'users', entityId: uid })
    return { userId: uid }
  }
  const token = await issueToken(uid, 'verificar_email', VERIFY_HOURS * 60)
  await sendMail({
    to: data.email,
    subject: 'Confirme seu e-mail na Laplace',
    body: `Olá, ${data.fullName}. Confirme seu e-mail para concluir reservas. O link vale por ${VERIFY_HOURS} horas.`,
    actionUrl: `${appUrl()}/verificar-email?token=${token}&next=${encodeURIComponent(safeNext(next))}`,
  })
  await audit({ actorId: uid, actorRole: 'cliente', action: 'conta_criada', entity: 'users', entityId: uid })
  return { userId: uid }
}

export async function resendVerification(userId: string, next?: string | null) {
  const u = (await db().collection(C.users).doc(userId).get()).data() as UserProfile | undefined
  if (!u || u.emailVerified) return
  if (!usingEmulator()) return firebaseEmail('VERIFY_EMAIL', u.email, `/entrar?next=${encodeURIComponent(safeNext(next))}`)
  const token = await issueToken(userId, 'verificar_email', VERIFY_HOURS * 60)
  await sendMail({
    to: u.email,
    subject: 'Confirme seu e-mail na Laplace',
    body: `Olá, ${u.fullName}. Use o link abaixo para confirmar seu e-mail.`,
    actionUrl: `${appUrl()}/verificar-email?token=${token}&next=${encodeURIComponent(safeNext(next))}`,
  })
}

export async function verifyEmail(token: string): Promise<{ ok: boolean }> {
  const uid = await consumeToken(token, 'verificar_email')
  if (!uid) return { ok: false }
  await adminAuth().updateUser(uid, { emailVerified: true })
  await db().collection(C.users).doc(uid).update({ emailVerified: true })
  await audit({ actorId: uid, actorRole: 'cliente', action: 'email_verificado', entity: 'users', entityId: uid })
  return { ok: true }
}

/** Confere a senha no Firebase Auth (API REST de identidade; no emulador, a do emulador). */
async function signInWithPassword(email: string, password: string): Promise<{ idToken: string; uid: string } | null> {
  const key = process.env.FIREBASE_WEB_API_KEY ?? 'demo-key'
  const host = usingEmulator() && process.env.FIREBASE_AUTH_EMULATOR_HOST
    ? `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com`
    : 'https://identitytoolkit.googleapis.com'
  const res = await fetch(`${host}/v1/accounts:signInWithPassword?key=${encodeURIComponent(key)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
    cache: 'no-store',
  })
  if (res.ok) {
    const j = (await res.json()) as { idToken: string; localId: string }
    return { idToken: j.idToken, uid: j.localId }
  }
  const j = (await res.json().catch(() => ({}))) as { error?: { message?: string } }
  const msg = j.error?.message ?? ''
  if (/INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND|USER_DISABLED|INVALID_EMAIL/.test(msg)) return null
  if (/TOO_MANY_ATTEMPTS/.test(msg)) throw new DomainError('LIMITE_DE_TENTATIVAS', 'Muitas tentativas. Aguarde alguns minutos ou recupere o acesso.')
  throw new Error(`Falha no serviço de identidade (${res.status}).`)
}

export async function login(emailRaw: string, password: string) {
  const email = emailSchema.safeParse(emailRaw)
  const generic = new DomainError('NAO_AUTENTICADO', 'E-mail ou senha incorretos.')
  if (!email.success || !password) throw generic

  const failRef = db().collection(C.loginFailures).doc(tokenHash(email.data))
  const fails = (await failRef.get()).data() as { attempts: number[] } | undefined
  const recent = (fails?.attempts ?? []).filter((t) => t > Date.now() - FAILED_WINDOW_MINUTES * 60_000)
  if (recent.length >= MAX_FAILED_LOGINS) {
    throw new DomainError('LIMITE_DE_TENTATIVAS', `Muitas tentativas. Aguarde ${FAILED_WINDOW_MINUTES} minutos ou recupere o acesso.`)
  }

  const signed = await signInWithPassword(email.data, password)
  if (!signed) {
    await failRef.set({ attempts: [...recent, Date.now()] })
    await audit({ actorId: null, actorRole: 'anonimo', action: 'entrada_recusada', entity: 'users', data: { emailHash: failRef.id.slice(0, 12) } })
    throw generic
  }
  await failRef.delete()
  const cookie = await adminAuth().createSessionCookie(signed.idToken, { expiresIn: SESSION_DAYS * 24 * 3600 * 1000 })
  await audit({ actorId: signed.uid, actorRole: 'cliente', action: 'entrada', entity: 'sessions' })
  return { token: cookie }
}

/**
 * Entrada com Google. O navegador faz o login no Firebase e entrega só o ID token, uma vez;
 * o servidor confere o token (assinatura, revogação, provedor e idade), cria o perfil na primeira vez
 * e troca o token pelo mesmo cookie de sessão httpOnly da entrada por senha.
 */
export async function loginWithGoogle(idToken: string) {
  if (!idToken || idToken.length > 4096) throw new DomainError('NAO_AUTENTICADO', 'Não foi possível entrar com o Google. Tente de novo.')
  let decoded
  try {
    decoded = await adminAuth().verifyIdToken(idToken, true)
  } catch {
    throw new DomainError('NAO_AUTENTICADO', 'Não foi possível entrar com o Google. Tente de novo.')
  }
  if (decoded.firebase.sign_in_provider !== 'google.com' || !decoded.email) {
    throw new DomainError('NAO_AUTENTICADO', 'Use a conta Google para esta entrada.')
  }
  // Token recém-emitido: um token antigo copiado não vira sessão nova.
  if (Date.now() / 1000 - decoded.auth_time > 5 * 60) throw new DomainError('NAO_AUTENTICADO', 'A entrada com o Google expirou. Tente de novo.')
  const email = decoded.email.toLowerCase()
  const ref = db().collection(C.users).doc(decoded.uid)
  const existing = (await ref.get()).data() as UserProfile | undefined
  if (!existing) {
    const profile: UserProfile = {
      email,
      fullName: (decoded.name as string | undefined)?.trim() || email.split('@')[0]!,
      role: 'cliente',
      emailVerified: decoded.email_verified === true,
      mfaRequired: false,
      createdAt: Date.now(),
    }
    await ref.set(profile)
    await audit({ actorId: decoded.uid, actorRole: 'cliente', action: 'conta_criada', entity: 'users', entityId: decoded.uid, data: { provedor: 'google' } })
  } else if (!existing.emailVerified && decoded.email_verified === true) {
    await ref.update({ emailVerified: true })
  }
  const cookie = await adminAuth().createSessionCookie(idToken, { expiresIn: SESSION_DAYS * 24 * 3600 * 1000 })
  await audit({ actorId: decoded.uid, actorRole: existing?.role ?? 'cliente', action: 'entrada', entity: 'sessions', data: { provedor: 'google' } })
  return { token: cookie }
}

/** Valida o cookie (inclusive revogação) e lê o papel no perfil: o papel nunca vem do navegador. */
export async function sessionUser(cookie: string | undefined | null): Promise<SessionUser | null> {
  if (!cookie) return null
  try {
    const decoded = await adminAuth().verifySessionCookie(cookie, true)
    const p = (await db().collection(C.users).doc(decoded.uid).get()).data() as UserProfile | undefined
    if (!p) return null
    let emailVerified = p.emailVerified
    if (!emailVerified && !usingEmulator()) {
      // A confirmação acontece na página do Firebase: o perfil acompanha o estado da conta.
      emailVerified = (await adminAuth().getUser(decoded.uid)).emailVerified
      if (emailVerified) await db().collection(C.users).doc(decoded.uid).update({ emailVerified: true })
    }
    return { id: decoded.uid, email: p.email, fullName: p.fullName, role: p.role, emailVerified, mfaRequired: p.mfaRequired }
  } catch {
    return null
  }
}

/** Encerra a sessão revogando os tokens da conta: o cookie deixa de valer mesmo se for copiado. */
export async function logout(cookie: string | undefined | null) {
  if (!cookie) return
  try {
    const decoded = await adminAuth().verifySessionCookie(cookie)
    await adminAuth().revokeRefreshTokens(decoded.uid)
  } catch {
    // Cookie já inválido: nada a revogar.
  }
}

/** Sempre responde igual, exista ou não a conta (não revela e-mails cadastrados). */
export async function requestPasswordReset(emailRaw: string) {
  const email = emailSchema.safeParse(emailRaw)
  if (!email.success) return
  const snap = await db().collection(C.users).where('email', '==', email.data).limit(1).get()
  const doc = snap.docs[0]
  if (!doc) return
  const u = doc.data() as UserProfile
  if (!usingEmulator()) {
    await firebaseEmail('PASSWORD_RESET', email.data, '/entrar')
    await audit({ actorId: doc.id, actorRole: 'cliente', action: 'recuperacao_solicitada', entity: 'users', entityId: doc.id })
    return
  }
  const token = await issueToken(doc.id, 'redefinir_senha', RESET_MINUTES)
  await sendMail({
    to: email.data,
    subject: 'Redefinição de senha da Laplace',
    body: `Olá, ${u.fullName}. Recebemos um pedido para redefinir sua senha. O link vale por ${RESET_MINUTES} minutos. Se não foi você, ignore esta mensagem.`,
    actionUrl: `${appUrl()}/redefinir-senha?token=${token}`,
  })
  await audit({ actorId: doc.id, actorRole: 'cliente', action: 'recuperacao_solicitada', entity: 'users', entityId: doc.id })
}

export async function resetPassword(token: string, newPassword: string) {
  const problem = passwordProblem(newPassword)
  if (problem) throw new DomainError('ENTRADA_INVALIDA', problem, { field: 'password' })
  const uid = await consumeToken(token, 'redefinir_senha')
  if (!uid) throw new DomainError('ENTRADA_INVALIDA', 'Link inválido ou expirado. Solicite um novo.')
  // Redefinir pelo e-mail também comprova a posse da caixa. Sessões antigas deixam de valer.
  await adminAuth().updateUser(uid, { password: newPassword, emailVerified: true })
  await adminAuth().revokeRefreshTokens(uid)
  await db().collection(C.users).doc(uid).update({ emailVerified: true })
  await db().collection(C.loginFailures).doc(tokenHash((await adminAuth().getUser(uid)).email ?? '')).delete()
  await audit({ actorId: uid, actorRole: 'cliente', action: 'senha_redefinida', entity: 'users', entityId: uid })
}

export { safeNext }
