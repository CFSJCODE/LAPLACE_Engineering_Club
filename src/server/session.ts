import 'server-only'
import { cache } from 'react'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { sessionUser, SESSION_DAYS, type SessionUser } from './auth/service'

export const SESSION_COOKIE = 'laplace_sessao'

/** Usuário da sessão atual (memorizado por requisição). */
export const currentUser = cache(async (): Promise<SessionUser | null> => {
  const jar = await cookies()
  return sessionUser(jar.get(SESSION_COOKIE)?.value)
})

export async function setSessionCookie(token: string) {
  const jar = await cookies()
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_DAYS * 24 * 3600,
  })
}

export async function clearSessionCookie() {
  const jar = await cookies()
  const token = jar.get(SESSION_COOKIE)?.value
  jar.delete(SESSION_COOKIE)
  return token
}

/** Exige sessão; sem ela, envia para a entrada preservando o destino (e a seleção na URL). */
export async function requireUser(nextPath: string): Promise<SessionUser> {
  const user = await currentUser()
  if (!user) redirect(`/entrar?next=${encodeURIComponent(nextPath)}`)
  return user
}

export async function requireRole(nextPath: string, roles: SessionUser['role'][]): Promise<SessionUser> {
  const user = await requireUser(nextPath)
  if (user.role !== 'admin' && !roles.includes(user.role)) redirect('/sem-acesso')
  return user
}
