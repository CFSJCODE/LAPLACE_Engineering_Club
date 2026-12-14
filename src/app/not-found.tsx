import Link from 'next/link'
import { PageShell } from '@/components/layout/PageShell'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'

export default function NotFound() {
  return (
    <PageShell title="Página não encontrada" width="narrow">
      <Card>
        <p>O endereço pode estar incompleto, ou o item não existe ou não pertence à sua conta.</p>
        <div className="flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/disponibilidade">Ver disponibilidade</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/">Página inicial</Link>
          </Button>
        </div>
      </Card>
    </PageShell>
  )
}
