'use client'

import { PageShell } from '@/components/layout/PageShell'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <PageShell title="Não foi possível carregar esta página" width="narrow">
      <Card>
        <p>Algo falhou do nosso lado. Nada foi cobrado por causa deste erro. Tente de novo em instantes.</p>
        <Button className="w-fit" onClick={reset}>
          Tentar novamente
        </Button>
      </Card>
    </PageShell>
  )
}
