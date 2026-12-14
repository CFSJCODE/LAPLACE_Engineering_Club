import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { LoginForm } from './LoginForm'
import { AuthCard } from '@/components/layout/AuthCard'
import { GoogleButton } from '@/components/GoogleButton'
import { Alert } from '@/components/ui/alert'
import { Card } from '@/components/ui/card'
import { currentUser } from '@/server/session'
import { safeNext } from '@/server/auth/service'
import { isLocalDemo } from '@/server/config'

export const metadata: Metadata = { title: 'Entrar' }

type Props = { searchParams: Promise<{ next?: string; redefinida?: string }> }

const DEMO = [
  ['Cliente', 'ana@demo.laplace.test'],
  ['Cliente com reservas', 'bruno@demo.laplace.test'],
  ['Recepção', 'recepcao@demo.laplace.test'],
  ['Financeiro', 'financeiro@demo.laplace.test'],
] as const

export default async function EntrarPage({ searchParams }: Props) {
  const sp = await searchParams
  const next = safeNext(sp.next)
  if (await currentUser()) redirect(next)
  return (
    <AuthCard
      title="Entrar"
      description={
        <>
          Ainda não tem conta?{' '}
          <Link className="font-semibold text-petroleo underline-offset-4 hover:underline" href={`/criar-conta?next=${encodeURIComponent(next)}`}>
            Criar conta
          </Link>
        </>
      }
      aside={
        isLocalDemo() ? (
          <Card blur className="gap-3">
            <h2 className="text-lg">Contas de demonstração</h2>
            <p className="text-sm text-ink-muted">
              Dados sintéticos. Todas usam a senha <span className="font-mono text-cobre">laplace-demo-2026</span>.
            </p>
            <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr] sm:gap-y-2">
              {DEMO.map(([role, email]) => (
                <div key={email} className="contents">
                  <dt className="text-ink-muted">{role}</dt>
                  <dd className="mb-2 break-all font-mono sm:mb-0">{email}</dd>
                </div>
              ))}
            </dl>
          </Card>
        ) : null
      }
    >
      {next.startsWith('/reservar') && (
        <Alert tone="info" title="Sua seleção está guardada">
          <p>Depois de entrar, você volta direto para a revisão da reserva.</p>
        </Alert>
      )}
      {sp.redefinida && (
        <Alert tone="success" title="Senha redefinida">
          <p>Entre com a nova senha.</p>
        </Alert>
      )}
      <LoginForm next={next} />
      <GoogleButton next={next} />
    </AuthCard>
  )
}
