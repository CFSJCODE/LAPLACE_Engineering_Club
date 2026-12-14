import type { Metadata } from 'next'
import { PageShell } from '@/components/layout/PageShell'
import { Card, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { PriceVersionForm, FinanceParamsForm } from '../forms'
import { requireRole } from '@/server/session'
import { listPriceVersions, loadFinanceParams } from '@/server/admin'
import { loadSettings, nowMs } from '@/server/config'
import { businessToday } from '@/domain/dates'
import { formatBRL } from '@/domain/money'
import { PLAN_CODES, PLAN_LABEL } from '@/domain/plans'
import { auditWhen } from '../labels'

export const metadata: Metadata = { title: 'Preços e custos' }
export const dynamic = 'force-dynamic'

/** Centavos no formato do campo (ex.: 36900 → "369,00"). */
const field = (cents: number) => (cents / 100).toFixed(2).replace('.', ',')
const pct = (rate: number) => String(Math.round(rate * 10000) / 100).replace('.', ',')

export default async function PrecosPage() {
  const user = await requireRole('/admin/precos', ['admin'])
  const [versions, params, settings] = await Promise.all([listPriceVersions(user), loadFinanceParams(), loadSettings()])
  const today = businessToday(new Date(nowMs()), settings)
  const current = versions.find((v) => v.current)

  return (
    <PageShell width="wide" title="Preços e custos" lead="Tabelas de preço versionadas e os parâmetros de custo que alimentam o faturamento e a margem.">
      <div className="flex flex-col gap-8">
        <Card>
          <CardHeader>
            <CardTitle>Nova tabela de preços</CardTitle>
            <CardDescription>
              Uma tabela nunca é editada: crie outra com a data de início. Reservas já feitas mantêm o preço com que foram feitas, e o upgrade é cobrado pela tabela da reserva.
            </CardDescription>
          </CardHeader>
          <PriceVersionForm
            today={today}
            current={{ projeto: field(current?.prices.projeto ?? 0), bancada: field(current?.prices.bancada ?? 0), instrumentacao: field(current?.prices.instrumentacao ?? 0) }}
          />
        </Card>

        <section aria-labelledby="versoes" className="flex flex-col gap-3">
          <h2 id="versoes" className="text-xl">Tabelas</h2>
          <ul className="grid gap-3 lg:grid-cols-2">
            {versions.map((v) => (
              <li key={v.id}>
                <Card className="gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold">{v.label}</p>
                    {v.current ? <Badge tone="success">Vigente</Badge> : v.future ? <Badge tone="info">Programada</Badge> : <Badge tone="neutral">Encerrada</Badge>}
                  </div>
                  <dl className="grid grid-cols-3 gap-2">
                    {PLAN_CODES.map((p) => (
                      <div key={p}>
                        <dt className="text-xs text-muted-foreground">{PLAN_LABEL[p]}</dt>
                        <dd className="font-mono">{formatBRL(v.prices[p], { whole: true })}</dd>
                      </div>
                    ))}
                  </dl>
                  <p className="text-xs text-muted-foreground">
                    Desde {auditWhen(v.validFrom)} · {v.bookings} {v.bookings === 1 ? 'reserva' : 'reservas'} com esta tabela
                    {v.note && <><br />{v.note}</>}
                  </p>
                </Card>
              </li>
            ))}
          </ul>
        </section>

        <Card>
          <CardHeader>
            <CardTitle>Parâmetros de custo</CardTitle>
            <CardDescription>
              Usados no faturamento para chegar à margem e ao resultado. Os valores iniciais vêm do estudo de custos (docs/CUSTOS.md, dez/2026). Revise o imposto com o contador quando a receita mudar de faixa.
            </CardDescription>
          </CardHeader>
          <FinanceParamsForm
            values={{
              taxRate: pct(params.taxRate),
              feePix: pct(params.feeRate.pix),
              feeCartao: pct(params.feeRate.cartao),
              fixedMonthly: field(params.fixedMonthly),
              var_projeto: field(params.variableCost.projeto),
              var_bancada: field(params.variableCost.bancada),
              var_instrumentacao: field(params.variableCost.instrumentacao),
            }}
          />
        </Card>
      </div>
    </PageShell>
  )
}
