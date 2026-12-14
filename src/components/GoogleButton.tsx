'use client'

import { useState } from 'react'
import { initializeApp, getApps } from 'firebase/app'
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, connectAuthEmulator, type Auth } from 'firebase/auth'
import { googleLoginAction } from '@/app/(conta)/actions'
import { Button } from '@/components/ui/button'
import { Alert } from '@/components/ui/alert'

// Configuração pública do Firebase (identificadores do projeto, não segredos).
const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
}

let auth: Auth | null = null
function clientAuth(): Auth {
  if (auth) return auth
  const app = getApps()[0] ?? initializeApp(config)
  auth = getAuth(app)
  auth.languageCode = 'pt-BR'
  const emu = process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR
  if (emu) connectAuthEmulator(auth, `http://${emu}`, { disableWarnings: true })
  return auth
}

export const googleEnabled = () => Boolean(config.apiKey && config.projectId)

/**
 * Entrar com Google: o login acontece na janela do Google, o servidor recebe o token uma vez e
 * abre a sessão própria do site. A sessão do Firebase no navegador é encerrada logo em seguida.
 */
export function GoogleButton({ next, label = 'Entrar com Google' }: { next: string; label?: string }) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!googleEnabled()) return null

  async function onClick() {
    setPending(true)
    setError(null)
    const a = clientAuth()
    try {
      const cred = await signInWithPopup(a, new GoogleAuthProvider())
      const token = await cred.user.getIdToken()
      const r = await googleLoginAction(token, next)
      await signOut(a)
      if (!r.ok) throw new Error(r.message)
      window.location.assign(r.next)
    } catch (err) {
      const code = typeof err === 'object' && err && 'code' in err ? String((err as { code: unknown }).code) : ''
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') setError(null)
      else if (code === 'auth/popup-blocked') setError('O navegador bloqueou a janela do Google. Permita janelas para este site e tente de novo.')
      else if (code === 'auth/account-exists-with-different-credential') setError('Este e-mail já tem conta com senha. Entre com e-mail e senha.')
      else setError(err instanceof Error && !code ? err.message : 'Não foi possível entrar com o Google. Tente de novo.')
      setPending(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3 text-sm text-muted-foreground" aria-hidden>
        <span className="h-px flex-1 bg-divisoria" />
        ou
        <span className="h-px flex-1 bg-divisoria" />
      </div>
      {error && (
        <Alert tone="danger">
          <p>{error}</p>
        </Alert>
      )}
      <Button type="button" variant="outline" size="lg" onClick={onClick} disabled={pending} aria-busy={pending}>
        <GoogleMark />
        {pending ? 'Abrindo o Google…' : label}
      </Button>
    </div>
  )
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8l4-3.1z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z" />
    </svg>
  )
}
