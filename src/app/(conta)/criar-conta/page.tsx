import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { RegisterForm } from './RegisterForm'
import { AuthCard } from '@/components/layout/AuthCard'
import { GoogleButton } from '@/components/GoogleButton'
import { currentUser } from '@/server/session'
import { safeNext } from '@/server/auth/service'

export const metadata: Metadata = { title: 'Criar conta' }

type Props = { searchParams: Promise<{ next?: string }> }

export default async function CriarContaPage({ searchParams }: Props) {
  const next = safeNext((await searchParams).next)
  if (await currentUser()) redirect(next)
  return (
    <AuthCard
      title="Criar conta"
      description={
        <>
          Você confirma o e-mail antes de pagar a primeira reserva. Já tem conta?{' '}
          <Link className="font-semibold text-petroleo underline-offset-4 hover:underline" href={`/entrar?next=${encodeURIComponent(next)}`}>
            Entrar
          </Link>
        </>
      }
    >
      <RegisterForm next={next} />
      <GoogleButton next={next} label="Criar conta com Google" />
    </AuthCard>
  )
}
