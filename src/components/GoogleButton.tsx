'use client'

import { useEffect, useState } from 'react'
import { initializeApp, getApps } from 'firebase/app'
import { initializeAuth, inMemoryPersistence, browserPopupRedirectResolver, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, signOut, type UserCredential, connectAuthEmulator, type Auth } from 'firebase/auth'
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
  // Sessão só em memória (o site guarda a própria sessão no servidor). O resolvedor da janela é
  // preparado já na abertura da página: assim o clique abre a janela do Google na hora, sem bloqueio.
  auth = initializeAuth(app, { persistence: inMemoryPersistence, popupRedirectResolver: browserPopupRedirectResolver })
  auth.languageCode = 'pt-BR'
  const emu = process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR
  if (emu) connectAuthEmulator(auth, `http://${emu}`, { disableWarnings: true })
  return auth
}

/** O login do Google é atendido pelo próprio site (rewrite de /__/auth/ para o Firebase)? */
const sameOriginAuth = () => typeof window !== 'undefined' && config.authDomain === window.location.host

export const googleEnabled = () => Boolean(config.apiKey && config.projectId)

/**
 * Entrar com Google: o login acontece na janela do Google, o servidor recebe o token uma vez e
 * abre a sessão própria do site. A sessão do Firebase no navegador é encerrada logo em seguida.
 */
const provider = () => new GoogleAuthProvider().setCustomParameters({ prompt: 'select_account' })

function errorMessage(err: unknown): string | null {
  const code = typeof err === 'object' && err && 'code' in err ? String((err as { code: unknown }).code) : ''
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return null
  if (code === 'auth/popup-blocked')
    return 'O navegador bloqueou a janela do Google. Clique no ícone de janela bloqueada na barra de endereço, escolha permitir para este site e tente de novo.'
  if (code === 'auth/account-exists-with-different-credential') return 'Este e-mail já tem conta com senha. Entre com e-mail e senha.'
  if (err instanceof Error && !code) return err.message
  console.error('Entrar com Google', err)
  // O código ajuda o suporte a achar a causa sem expor nada sensível.
  return `Não foi possível entrar com o Google. Tente de novo. (código: ${code.replace('auth/', '') || 'desconhecido'})`
}

export function GoogleButton({ next, label = 'Entrar com Google' }: { next: string; label?: string }) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Entrega o token do Google ao servidor, que abre a sessão do site.
  async function finish(cred: UserCredential) {
    const a = clientAuth()
    const r = await googleLoginAction(await cred.user.getIdToken(), next)
    await signOut(a)
    if (!r.ok) throw new Error(r.message)
    window.location.assign(r.next)
  }

  useEffect(() => {
    if (!googleEnabled()) return
    // Volta do Google pela página inteira (caminho normal no mesmo domínio, ou plano B quando o
    // navegador bloqueia a janela): conclui a entrada.
    getRedirectResult(clientAuth())
      .then((cred) => {
        if (!cred) return
        setPending(true)
        return finish(cred)
      })
      .catch((err) => {
        setError(errorMessage(err))
        setPending(false)
      })
    if (sameOriginAuth()) return
    // Carrega já na abertura da página a ligação com o Google (o iframe do Firebase). Sem isso, o
    // clique espera essa carga antes de abrir a janela e o navegador entende a janela como pop-up.
    const a = clientAuth() as Auth & { _popupRedirectResolver?: { _initialize(auth: Auth): Promise<unknown> } }
    a.authStateReady()
      .then(() => a._popupRedirectResolver?._initialize(a))
      .catch(() => {})
    // Roda uma vez na abertura da página.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  if (!googleEnabled()) return null

  async function onClick() {
    const a = clientAuth()
    if (sameOriginAuth()) {
      // Mesmo domínio: vai ao Google na página inteira, sem pop-up para o navegador bloquear.
      setPending(true)
      setError(null)
      return void signInWithRedirect(a, provider()).catch((err) => {
        setError(errorMessage(err))
        setPending(false)
      })
    }
    // A janela precisa abrir no próprio clique, antes de qualquer espera: senão o navegador a bloqueia.
    const popup = signInWithPopup(a, provider())
    setPending(true)
    setError(null)
    try {
      await finish(await popup)
    } catch (err) {
      // Janela bloqueada: em vez de pedir ao cliente para mexer no navegador, vai ao Google na página inteira.
      const code = typeof err === 'object' && err && 'code' in err ? String((err as { code: unknown }).code) : ''
      if (code === 'auth/popup-blocked') {
        return void signInWithRedirect(a, provider()).catch((e) => {
          setError(errorMessage(e))
          setPending(false)
        })
      }
      setError(errorMessage(err))
      setPending(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3 text-sm text-muted-foreground" aria-hidden>
        <span className="h-px flex-1 bg-ink-line" />
        ou
        <span className="h-px flex-1 bg-ink-line" />
      </div>
      {error && (
        <Alert tone="danger">
          <p>{error}</p>
        </Alert>
      )}
      <Button type="button" variant="outline" size="lg" onClick={onClick} disabled={pending} aria-busy={pending}>
        <GoogleMark />
        {pending ? 'Entrando com o Google…' : label}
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
