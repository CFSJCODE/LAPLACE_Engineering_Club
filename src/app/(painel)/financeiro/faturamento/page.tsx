import type { Metadata } from 'next'
import Link from 'next/link'
import { Download } from 'lucide-react'
import { PageShell } from '@/components/layout/PageShell'
import { Card, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Stat } from '@/components/ui/stat'
import { ColumnChart, BarList } from '@/components/charts'
import { requireRole } from '@/server/session'
import { financeReport } from '@/server/finance'
import { loadSettings, nowMs } from '@/server/config'
import { addDays, businessToday, isIsoDate, formatBusinessDate } from '@/domain/dates'
import { formatBRL } from '@/domain/money'
import { formatPercent } from '@/domain/viability'
import { PLAN_LABEL } from '@/domain/plans'

export const metadata: Metadata = { title: 'Faturamento e margem' }
export const dynamic = 'force-dynamic'

/** Percentual com até duas casas (0,0099 → 0,99%). */
const rate = (r: number) => `${(r * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`

type Props = { searchParams: Promise<{ de?: string; ate?: string }> }

function monthRange(today: string, offset: number) {
  const [y, m] = today.split('-').map(Number) as [number, number]
  const first = new Date(Date.UTC(y, m - 1 + offset, 1))
  const last = new Date(Date.UTC(y, m + offset, 0))
  return { from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10) }
}

export default async function FaturamentoPage({ searchParams }: Props) {
  const sp = await searchParams
  const user = await requireRole('/financeiro/faturamento', ['financeiro'])
  const settings = await loadSettings()
  const today = businessToday(new Date(nowMs()), settings)
  const month = monthRange(today, 0)
  const from = sp.de && isIsoDate(sp.de) ? sp.de : month.from
  const to = sp.ate && isIsoDate(sp.ate) ? sp.ate : month.to
  const presets = [
    { label: 'Este mês', ...month },
    { label: 'Mês anterior', ...monthRange(today, -1) },
    { label: 'Próximo mês', ...monthRange(today, 1) },
    { label: 'Últimos 90 dias', from: addDays(today, -89), to: today },
  ]

  let data: Awaited<ReturnType<typeof financeReport>> | null = null
  let error: string | null = null
  try {
    data = await financeReport(user, from, to)
  } catch (e) {
    error = e instanceof Error ? e.message : 'Não foi possível carregar.'
  }
  const r = data?.report
  const p = data?.params

  return (
    <PageShell
      width="wide"
      title="Faturamento e margem"
      lead={`Por data de uso, de ${formatBusinessDate(from, 'short')} a ${formatBusinessDate(to, 'short')}. Conta só cobranças pagas de reservas vendidas.`}
      actions={<Button asChild variant="outline-ink" size="sm"><a href={`/financeiro/exportar?de=${from}&ate=${to}`}><Download aria-hidden /> Exportar cobranças (CSV)</a></Button>}
    >
      <div className="mb-6 flex flex-col gap-3 rounded-xl border border-ink-line bg-ink-raised p-4">
        <div className="flex flex-wrap gap-2" aria-label="Períodos prontos">
          {presets.map((x) => (
            <Button key={x.label} asChild size="sm" variant={x.from === from && x.to === to ? 'secondary-ink' : 'outline-ink'}>
              <Link href={`/financeiro/faturamento?de=${x.from}&ate=${x.to}`} aria-current={x.from === from && x.to === to ? 'true' : undefined}>{x.label}</Link>
            </Button>
          ))}
        </div>
        <form method="get" className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <label className="flex flex-col gap-2 text-sm font-bold">De<Input type="date" name="de" defaultValue={from} /></label>
          <label className="flex flex-col gap-2 text-sm font-bold">Até<Input type="date" name="ate" defaultValue={to} /></label>
          <Button type="submit" variant="secondary-ink">Ver período</Button>
        </form>
      </div>

      {error || !r || !p ? (
        <Alert tone="danger" title="Não foi possível carregar o faturamento"><p>{error}</p></Alert>
      ) : (
        <div className="flex flex-col gap-8">
          <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat lead label="Receita bruta" value={formatBRL(r.receitaBruta)} hint={`${r.diarias} diárias vendidas`} />
            <Stat label="Ticket médio" value={r.ticketMedio === null ? '—' : formatBRL(r.ticketMedio)} hint={`Upgrades: ${formatBRL(r.upgrades)} · VIP: ${formatBRL(r.assinaturas)}`} />
            <Stat label="Margem de contribuição" value={formatBRL(r.margemContribuicao)} hint="Receita menos impostos, taxas e custo variável" />
            <Stat
              label="Resultado do período"
              value={formatBRL(r.resultado)}
              tone={r.resultado >= 0 ? 'positive' : 'negative'}
              hint={`Margem ${formatPercent(r.margem)} · após custo fixo de ${r.days} dias`}
            />
          </dl>

          <Card>
            <CardHeader>
              <CardTitle>Receita por dia de uso</CardTitle>
              <CardDescription>Passe o mouse sobre um dia para ver o valor.</CardDescription>
            </CardHeader>
            <div className="overflow-x-auto">
              <div className="min-w-[560px]">
                <ColumnChart
                  ariaLabel={`Receita por dia entre ${from} e ${to}`}
                  data={r.serie.map((d) => ({ label: d.date.slice(8, 10), title: formatBusinessDate(d.date, 'short'), value: d.receita }))}
                />
              </div>
            </div>
          </Card>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Da receita ao resultado</CardTitle>
                <CardDescription>Parâmetros de custo vigentes, definidos em Preços e custos.</CardDescription>
              </CardHeader>
              <table className="w-full text-sm">
                <tbody className="[&_td]:py-2 [&_td:last-child]:text-right [&_td:last-child]:font-mono [&_td:last-child]:whitespace-nowrap [&_td:last-child]:pl-3 [&_tr]:border-b [&_tr]:border-ink-line">
                  <tr><td>Receita bruta</td><td>{formatBRL(r.receitaBruta)}</td></tr>
                  <tr><td className="text-muted-foreground">− Impostos ({rate(p.taxRate)})</td><td>{formatBRL(-r.impostos)}</td></tr>
                  <tr><td className="text-muted-foreground">− Taxas de pagamento (Pix {rate(p.feeRate.pix)}, cartão {rate(p.feeRate.cartao)})</td><td>{formatBRL(-r.taxas)}</td></tr>
                  <tr className="font-bold"><td>Receita líquida</td><td>{formatBRL(r.receitaLiquida)}</td></tr>
                  <tr><td className="text-muted-foreground">− Custo variável (energia, consumíveis, desgaste)</td><td>{formatBRL(-r.custoVariavel)}</td></tr>
                  <tr className="font-bold"><td>Margem de contribuição</td><td>{formatBRL(r.margemContribuicao)}</td></tr>
                  <tr><td className="text-muted-foreground">− Custo fixo rateado ({r.days} dias de {formatBRL(p.fixedMonthly)}/mês)</td><td>{formatBRL(-r.custoFixo)}</td></tr>
                  <tr className="font-bold [&>td]:border-0"><td>Resultado</td><td className={r.resultado >= 0 ? 'text-turquesa' : 'text-[#e8988d]'}>{formatBRL(r.resultado)}</td></tr>
                </tbody>
              </table>
              {r.estornado > 0 && <p className="text-xs text-muted-foreground">Estornado no período (fora da receita): {formatBRL(r.estornado)}.</p>}
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Receita por diária</CardTitle>
                <CardDescription>Plano final de cada reserva, com upgrades.</CardDescription>
              </CardHeader>
              <BarList data={r.porPlano.map((x) => ({ label: PLAN_LABEL[x.plan], value: x.receita, note: `${x.diarias} ${x.diarias === 1 ? 'diária' : 'diárias'}` }))} />
              <table className="w-full text-sm">
                <caption className="sr-only">Receita, custo variável e margem por diária</caption>
                <thead className="text-left text-xs text-muted-foreground"><tr><th className="py-2 font-semibold">Diária</th><th className="text-right font-semibold">Custo variável</th><th className="text-right font-semibold">Margem</th></tr></thead>
                <tbody>
                  {r.porPlano.map((x) => (
                    <tr key={x.plan} className="border-t border-ink-line">
                      <td className="py-2">{PLAN_LABEL[x.plan]}</td>
                      <td className="text-right font-mono">{formatBRL(x.custoVariavel)}</td>
                      <td className="text-right font-mono">{formatBRL(x.margem)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <h3 className="mt-2 text-base font-bold">Por forma de pagamento</h3>
              <BarList data={r.porMetodo.map((m) => ({ label: m.method === 'pix' ? 'Pix' : 'Cartão', value: m.receita, note: `taxas ${formatBRL(m.taxas)}` }))} />
            </Card>
          </div>

          <details className="rounded-xl border border-ink-line bg-ink-raised p-4">
            <summary className="cursor-pointer font-bold">Tabela diária</summary>
            <table className="mt-3 w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground"><tr><th className="py-2 font-semibold">Dia de uso</th><th className="text-right font-semibold">Diárias</th><th className="text-right font-semibold">Receita</th></tr></thead>
              <tbody>
                {r.serie.filter((d) => d.receita > 0).map((d) => (
                  <tr key={d.date} className="border-t border-ink-line">
                    <td className="py-2">{formatBusinessDate(d.date, 'short')}</td>
                    <td className="text-right font-mono">{d.diarias}</td>
                    <td className="text-right font-mono">{formatBRL(d.receita)}</td>
                  </tr>
                ))}
                {r.serie.every((d) => d.receita === 0) && <tr><td colSpan={3} className="py-2 text-muted-foreground">Nenhuma venda no período.</td></tr>}
              </tbody>
            </table>
          </details>
        </div>
      )}
    </PageShell>
  )
}
