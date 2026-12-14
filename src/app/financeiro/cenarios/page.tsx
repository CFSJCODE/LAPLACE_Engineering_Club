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
      lead="Hipóteses de planejamento, não resultados. O cenário inicial usa os custos pesquisados em dez/2026: 5 estações, 22 dias, 66 diárias (60% de ocupação) a R$ 385 de receita média, custo variável de R$ 47,32 por diária (energia, consumíveis, impostos e taxa de pagamento) e R$ 18.073,59 de custos fixos com depreciação."
      actions={<Button asChild variant="outline-ink" size="sm"><Link href="/financeiro">Voltar para o financeiro</Link></Button>}
    >
      <Card>
        <Scenario
          initial={{
            stations: '5',
            operatingDays: '22',
            offeredDailies: '',
            soldDailies: '66',
            averageRevenue: '385,00',
            averageVariableCost: '47,32',
            monthlyFixedCosts: '18.073,59',
          }}
        />
      </Card>
    </PageShell>
  )
}
