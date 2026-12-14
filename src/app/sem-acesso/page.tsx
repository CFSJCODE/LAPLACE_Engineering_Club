import type { Metadata } from 'next'
import Link from 'next/link'
import { PageShell } from '@/components/layout/PageShell'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = { title: 'Acesso restrito' }

export default function SemAcessoPage() {
  return (
    <PageShell title="Acesso restrito" width="narrow">
      <Card>
        <p>Esta área é da equipe do laboratório. Sua conta não tem permissão para abri-la.</p>
        <Button asChild className="w-fit">
          <Link href="/minhas-reservas">Ir para minhas reservas</Link>
        </Button>
      </Card>
    </PageShell>
  )
}
