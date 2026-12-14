'use server'

import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import {
  login,
  logout,
  registerUser,
  requestPasswordReset,
  resetPassword,
  resendVerification,
  verifyEmail,
  safeNext,
} from '@/server/auth/service'
import { setSessionCookie, clearSessionCookie, currentUser } from '@/server/session'
import { toActionError, type ActionState } from '@/lib/action-state'

const str = (f: FormData, k: string) => {
  const v = f.get(k)
  return typeof v === 'string' ? v : ''
}

export async function loginAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const next = safeNext(str(form, 'next'))
  try {
    const ua = (await headers()).get('user-agent')
    const { token } = await login(str(form, 'email'), str(form, 'password'), ua)
    await setSessionCookie(token)
  } catch (err) {
    return { ...toActionError(err), data: { email: str(form, 'email') } }
  }
  redirect(next)
}

export async function registerAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const next = safeNext(str(form, 'next'))
  try {
    await registerUser({ fullName: str(form, 'fullName'), email: str(form, 'email'), password: str(form, 'password') }, next)
    const ua = (await headers()).get('user-agent')
    const { token } = await login(str(form, 'email'), str(form, 'password'), ua)
    await setSessionCookie(token)
  } catch (err) {
    return { ...toActionError(err), data: { email: str(form, 'email'), fullName: str(form, 'fullName') } }
  }
  redirect(`/verificar-email?enviado=1&next=${encodeURIComponent(next)}`)
}

export async function logoutAction() {
  const token = await clearSessionCookie()
  await logout(token)
  redirect('/')
}

export async function forgotAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  try {
    await requestPasswordReset(str(form, 'email'))
  } catch (err) {
    return toActionError(err)
  }
  // Mesma resposta exista ou não a conta.
  return { ok: true, message: 'Se houver uma conta com esse e-mail, enviamos um link válido por 30 minutos.' }
}

export async function resetAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const password = str(form, 'password')
  if (password !== str(form, 'confirm')) {
    return { ok: false, message: 'As senhas não coincidem.', fieldErrors: { confirm: 'As senhas não coincidem.' } }
  }
  try {
    await resetPassword(str(form, 'token'), password)
  } catch (err) {
    return toActionError(err)
  }
  redirect('/entrar?redefinida=1')
}

export async function resendAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await currentUser()
  if (!user) return { ok: false, message: 'Entre na sua conta para reenviar a confirmação.' }
  try {
    await resendVerification(user.id, str(form, 'next'))
  } catch (err) {
    return toActionError(err)
  }
  return { ok: true, message: `Enviamos um novo link para ${user.email}.` }
}

export async function verifyAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const next = safeNext(str(form, 'next'))
  let ok = false
  try {
    ok = (await verifyEmail(str(form, 'token'))).ok
  } catch (err) {
    return toActionError(err)
  }
  if (!ok) return { ok: false, message: 'Link inválido, já usado ou expirado. Peça um novo link abaixo.' }
  redirect(`${next}${next.includes('?') ? '&' : '?'}verificado=1`)
}
