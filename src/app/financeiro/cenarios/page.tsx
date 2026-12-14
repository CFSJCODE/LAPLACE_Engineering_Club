import type { Metadata } from 'next'
import Link from 'next/link'
import { PageShell } from '@/components/layout/PageShell'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Scenario } from './Scenario'
import { requireRole } from '@/server/session'

export const metadata: Metadata = { title: 'Cenários de viabilidade' }

export default async function CenariosPage() {
  await requireRole('/financeiro/cenarios', ['financeiro'])
  return (
    <PageShell
      width="wide"
      title="Cenários de viabilidade"
      lead="Hipóteses de planejamento, não resultados. O cenário inicial é o da proposta: 8 estações, 22 dias, 100 diárias a R$ 109 de receita média."
      actions={<Button asChild variant="outline-ink" size="sm"><Link href="/financeiro">Voltar para o financeiro</Link></Button>}
    >
      <Card>
        <Scenario
          initial={{
            stations: '8',
            operatingDays: '22',
            offeredDailies: '',
            soldDailies: '100',
            averageRevenue: '109,00',
            averageVariableCost: '20,00',
            monthlyFixedCosts: '8.900,00',
          }}
        />
      </Card>
    </PageShell>
  )
}
