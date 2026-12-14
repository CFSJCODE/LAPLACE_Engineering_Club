import type { Metadata } from 'next'
import Link from 'next/link'
import { ResetForm } from './ResetForm'
import { AuthCard } from '@/components/layout/AuthCard'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = { title: 'Redefinir senha' }

type Props = { searchParams: Promise<{ token?: string }> }

export default async function RedefinirSenhaPage({ searchParams }: Props) {
  const { token } = await searchParams
  if (!token) {
    return (
      <AuthCard title="Link incompleto">
        <Alert tone="warning" title="Falta o código do link">
          <p>Abra o link completo que enviamos por e-mail ou peça um novo.</p>
        </Alert>
        <Button asChild>
          <Link href="/recuperar-acesso">Pedir novo link</Link>
        </Button>
      </AuthCard>
    )
  }
  return (
    <AuthCard title="Criar nova senha" description="Ao salvar, as sessões abertas em outros aparelhos são encerradas.">
      <ResetForm token={token} />
    </AuthCard>
  )
}
