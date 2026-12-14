import type { Metadata } from 'next'
import Link from 'next/link'
import { ForgotForm } from './ForgotForm'
import { AuthCard } from '@/components/layout/AuthCard'
import { Alert } from '@/components/ui/alert'
import { isLocalDemo } from '@/server/config'

export const metadata: Metadata = { title: 'Recuperar acesso' }

export default function RecuperarAcessoPage() {
  return (
    <AuthCard title="Recuperar acesso" description="Informe o e-mail da conta. Enviaremos um link para criar uma nova senha.">
      <ForgotForm />
      {!isLocalDemo() && (
        <Alert tone="info">
          <p>O e-mail é enviado pelo Firebase, o serviço de contas da Laplace. Se não encontrar, confira a caixa de spam.</p>
        </Alert>
      )}
      {isLocalDemo() && (
        <Alert tone="info">
          <p>
            Na demonstração, o link aparece na{' '}
            <Link className="font-semibold underline underline-offset-4" href="/demo/emails">
              caixa de saída simulada
            </Link>
            .
          </p>
        </Alert>
      )}
    </AuthCard>
  )
}
