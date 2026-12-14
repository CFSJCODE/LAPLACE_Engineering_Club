import type { Metadata } from 'next'
import Link from 'next/link'
import { ConfirmForm, ResendForm } from './VerifyForms'
import { AuthCard } from '@/components/layout/AuthCard'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { currentUser } from '@/server/session'
import { safeNext } from '@/server/auth/service'
import { isLocalDemo } from '@/server/config'

export const metadata: Metadata = { title: 'Confirmar e-mail' }

type Props = { searchParams: Promise<{ token?: string; next?: string; enviado?: string }> }

export default async function VerificarEmailPage({ searchParams }: Props) {
  const sp = await searchParams
  const next = safeNext(sp.next)
  const user = await currentUser()

  if (sp.token) {
    return (
      <AuthCard title="Confirmar e-mail" description="Confirme que este e-mail é seu para liberar o pagamento de reservas.">
        <ConfirmForm token={sp.token} next={next} />
      </AuthCard>
    )
  }
  if (user?.emailVerified) {
    return (
      <AuthCard title="E-mail confirmado">
        <Alert tone="success" title="Tudo certo">
          <p>Seu e-mail já está confirmado.</p>
        </Alert>
        <Button asChild size="lg">
          <Link href={next}>Continuar</Link>
        </Button>
      </AuthCard>
    )
  }
  return (
    <AuthCard
      title={sp.enviado ? 'Conta criada' : 'Confirmar e-mail'}
      description={
        <>
          Enviamos um link de confirmação{user ? <> para <strong>{user.email}</strong></> : null}.{isLocalDemo() ? ' O link vale por 24 horas.' : ' Se não encontrar, confira a caixa de spam.'}
        </>
      }
    >
      {isLocalDemo() && (
        <Alert tone="info" title="Nenhum e-mail sai desta máquina">
          <p>
            Abra a{' '}
            <Link className="font-semibold underline underline-offset-4" href={`/demo/emails${user ? `?para=${encodeURIComponent(user.email)}` : ''}`}>
              caixa de saída simulada
            </Link>{' '}
            para usar o link.
          </p>
        </Alert>
      )}
      {!isLocalDemo() && user && (
        <Button asChild size="lg">
          <Link href={`/verificar-email?next=${encodeURIComponent(next)}`}>Já confirmei</Link>
        </Button>
      )}
      {user ? (
        <ResendForm next={next} />
      ) : (
        <Button asChild variant="outline">
          <Link href={`/entrar?next=${encodeURIComponent(next)}`}>Entrar para reenviar o link</Link>
        </Button>
      )}
    </AuthCard>
  )
}
