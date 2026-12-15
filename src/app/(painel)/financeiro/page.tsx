import type { Metadata } from 'next'
import Link from 'next/link'
import { Download } from 'lucide-react'
import { PageShell } from '@/components/layout/PageShell'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input, NativeSelect } from '@/components/ui/input'
import { FinanceButton } from './forms'
import { requireRole } from '@/server/session'
import { financeOverview } from '@/server/finance'
import { isDemoMode, loadSettings, nowMs } from '@/server/config'
import { addDays, businessToday, isIsoDate, localParts, formatBusinessDate } from '@/domain/dates'
import { formatBRL } from '@/domain/money'
import { CHARGE_LABEL, CHARGE_TONE, BOOKING_LABEL, type ChargeStatus } from '@/domain/states'

export const metadata: Metadata = { title: 'Financeiro' }
export const dynamic = 'force-dynamic'

const REASON: Record<string, string> = {
  valor_divergente: 'Valor divergente',
  pagamento_tardio: 'Pagamento tardio',
  reserva_cancelada: 'Pagamento de reserva cancelada',
}

type Props = { searchParams: Promise<{ de?: string; ate?: string; situacao?: string }> }

export default async function FinanceiroPage({ searchParams }: Props) {
  const sp = await searchParams
  const user = await requireRole('/financeiro', ['financeiro'])
  const settings = await loadSettings()
  const today = businessToday(new Date(nowMs()), settings)
  const from = sp.de && isIsoDate(sp.de) ? sp.de : addDays(today, -30)
  const to = sp.ate && isIsoDate(sp.ate) ? sp.ate : addDays(today, 60)
  const status = sp.situacao && sp.situacao in CHARGE_LABEL ? sp.situacao : null
  let data: Awaited<ReturnType<typeof financeOverview>> | null = null
  let error: string | null = null
  try {
    data = await financeOverview(user, from, to, status)
  } catch (e) {
    error = e instanceof Error ? e.message : 'Não foi possível carregar.'
  }
  const at = (iso: string | null) => {
    if (!iso) return '—'
    const p = localParts(new Date(iso), settings.timezone)
    return `${p.date.split('-').reverse().join('/')} ${p.time}`
  }
  const demo = isDemoMode()

  return (
    <PageShell
      width="wide"
      title="Financeiro"
      lead="Cobranças, eventos do provedor, conciliação e estornos. Todos os números vêm das transações gravadas."
      actions={
        <>
          <Button asChild variant="outline-ink" size="sm"><a href={`/financeiro/exportar?de=${from}&ate=${to}`}><Download aria-hidden /> Exportar CSV</a></Button>
          <Button asChild variant="secondary-ink" size="sm"><Link href="/financeiro/cenarios">Cenários de viabilidade</Link></Button>
        </>
      }
    >
      <form method="get" className="mb-6 grid gap-3 rounded-xl border border-ink-line bg-ink-raised p-4 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
        <label className="flex flex-col gap-2 text-sm font-bold">Data de uso a partir de<Input type="date" name="de" defaultValue={from} /></label>
        <label className="flex flex-col gap-2 text-sm font-bold">até<Input type="date" name="ate" defaultValue={to} /></label>
        <label className="flex flex-col gap-2 text-sm font-bold">Situação
          <NativeSelect name="situacao" defaultValue={status ?? ''}>
            <option value="">Todas</option>
            {Object.entries(CHARGE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </NativeSelect>
        </label>
        <Button type="submit" variant="secondary-ink">Filtrar</Button>
      </form>

      {error || !data ? (
        <Alert tone="danger" title="Não foi possível carregar o financeiro"><p>{error}</p></Alert>
      ) : (
        <div className="flex flex-col gap-10">
          <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            {(
              [
                ['Faturado', data.totals.faturado, 'Diárias e upgrades confirmados'],
                ['Recebido', data.totals.recebido, 'Pago pelo provedor, inclusive em conciliação'],
                ['A receber', data.totals.aReceber, 'Cobranças pendentes de reservas vivas'],
                ['Em conciliação', data.totals.emConciliacao, 'Exige decisão do financeiro'],
                ['Estornos pendentes', data.totals.estornosPendentes, 'Aguardando o provedor'],
                ['Estornado', data.totals.estornado, 'Devolvido ao cliente'],
              ] as const
            ).map(([l, v, hint], i) => (
              <div key={l} className={`rounded-xl border p-4 ${i === 0 ? 'border-cobre' : 'border-ink-line'}`}>
                <dt className="text-xs text-ink-muted">{l}</dt>
                <dd className={`font-mono text-2xl ${i === 0 ? 'text-cobre' : ''}`}>{formatBRL(v)}</dd>
                <p className="mt-1 text-xs text-ink-muted">{hint}</p>
              </div>
            ))}
          </dl>

          <section className="flex flex-col gap-3" aria-labelledby="conciliacao">
            <h2 id="conciliacao" className="text-2xl">Conciliação</h2>
            {data.cases.length === 0 ? (
              <p className="text-ink-muted">Nenhum caso aberto. Pagamentos tardios e valores divergentes aparecem aqui.</p>
            ) : (
              <ul className="grid gap-3 lg:grid-cols-2">
                {data.cases.map((c) => {
                  const charge = data!.charges.find((x) => x.id === c.chargeId)
                  return (
                    <li key={c.id}>
                      <Card className="gap-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-bold">{REASON[c.reason] ?? c.reason} · <span className="font-mono">{c.bookingCode}</span></p>
                          <Badge tone={c.status === 'aberto' ? 'warning' : 'neutral'}>{c.status === 'aberto' ? 'Aberto' : 'Resolvido'}</Badge>
                        </div>
                        <p className="text-sm">{c.details}</p>
                        <p className="text-xs text-muted-foreground">Aberto em {at(c.createdAt)}</p>
                        {c.status === 'aberto' && charge?.status === 'em_conciliacao' && (
                          <FinanceButton fields={{ acao: 'estornar_caso', caso: c.id }} label="Solicitar estorno" pending="Solicitando…" variant="secondary" />
                        )}
                        {demo && charge?.status === 'estorno_pendente' && (
                          <FinanceButton fields={{ acao: 'confirmar_estorno', cobranca: charge.id }} label="Simular confirmação do estorno" pending="Confirmando…" />
                        )}
                      </Card>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <section className="flex flex-col gap-3" aria-labelledby="cobrancas">
            <h2 id="cobrancas" className="text-2xl">Cobranças</h2>
            {data.charges.length === 0 ? (
              <p className="text-ink-muted">Nenhuma cobrança no período. Ajuste as datas acima.</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border bg-card text-card-foreground">
                <table className="w-full min-w-[920px] text-sm">
                  <caption className="sr-only">Cobranças de {formatBusinessDate(from)} a {formatBusinessDate(to)}</caption>
                  <thead className="text-left text-muted-foreground">
                    <tr>
                      {['Reserva', 'Uso', 'Cliente', 'Item', 'Valor', 'Situação', 'Eventos do provedor', ''].map((h) => <th key={h} className="p-3 font-semibold">{h}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {data.charges.map((c) => (
                      <tr key={c.id} className="border-t border-ink-line align-top">
                        <td className="p-3"><span className="font-mono">{c.bookingCode}</span><br /><span className="text-xs text-muted-foreground">{BOOKING_LABEL[c.bookingStatus]}</span></td>
                        <td className="p-3">{c.businessDate.split('-').reverse().join('/')}</td>
                        <td className="p-3">{c.customerName}</td>
                        <td className="p-3">{c.purpose === 'upgrade' ? 'Upgrade' : c.purpose === 'assinatura' ? 'Assinatura VIP' : 'Diária'} · {c.method === 'pix' ? 'Pix' : 'Cartão'}</td>
                        <td className="p-3 font-mono">{formatBRL(c.amount)}</td>
                        <td className="p-3"><Badge tone={CHARGE_TONE[c.status as ChargeStatus]}>{CHARGE_LABEL[c.status as ChargeStatus]}</Badge></td>
                        <td className="p-3 text-xs text-muted-foreground">
                          {c.events.length === 0 ? '—' : c.events.map((e) => <div key={e.id}>{e.type} → {e.outcome} ({at(e.receivedAt)})</div>)}
                        </td>
                        <td className="p-3">
                          {demo && c.status === 'estorno_pendente' && (
                            <FinanceButton fields={{ acao: 'confirmar_estorno', cobranca: c.id }} label="Confirmar estorno" pending="Confirmando…" />
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </PageShell>
  )
}
