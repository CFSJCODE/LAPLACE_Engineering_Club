'use server'

import { revalidatePath } from 'next/cache'
import { currentUser } from '@/server/session'
import { checkPass, checkInByPass, type PassCheck } from '@/server/access-pass'
import { DomainError } from '@/domain/errors'

export type PassState = { ok: false; error: string } | { ok: true; pass: PassCheck; entered: boolean } | null

async function run(fn: () => Promise<PassCheck>, entered: boolean): Promise<PassState> {
  try {
    const pass = await fn()
    if (entered) revalidatePath('/operacao')
    return { ok: true, pass, entered }
  } catch (err) {
    return { ok: false, error: err instanceof DomainError ? err.message : 'Não foi possível validar o passe. Tente de novo.' }
  }
}

export async function validatePassAction(_prev: PassState, fd: FormData): Promise<PassState> {
  const raw = String(fd.get('passe') ?? '')
  const u = await currentUser()
  if (!u) return { ok: false, error: 'Sua sessão terminou. Entre de novo.' }
  return fd.get('confirmar') === 'sim' ? run(() => checkInByPass(u, raw), true) : run(() => checkPass(u, raw), false)
}
