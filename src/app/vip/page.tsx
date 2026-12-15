import type { Metadata } from 'next'
import Link from 'next/link'
import { Check } from 'lucide-react'
import { PageShell } from '@/components/layout/PageShell'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { SubscribeForm } from './forms'
import { currentUser } from '@/server/session'
import { currentPrices } from '@/server/catalog'
import { loadSettings } from '@/server/config'
import { vipStatus } from '@/server/memberships'
import { VIP_CODES, effectiveDailyPrice, type VipTerms } from '@/domain/membership'
import { formatBRL } from '@/domain/money'
import { formatBusinessDate, addDays } from '@/domain/dates'
import { PLAN_LABEL } from '@/domain/plans'

export const metadata: Metadata = { title: 'Assinatura VIP' }
export const dynamic = 'force-dynamic'

const pct = (v: number) => `${Math.round(v * 100)}%`

export default async function VipPage() {
  const [user, prices, settings] = await Promise.all([currentUser(), currentPrices(), loadSettings()])
  const status = user ? await vipStatus(user) : null
  const vip = prices.vip
  const tabela = Object.fromEntries(prices.plans.map((p) => [p.code, p.price])) as Record<'projeto' | 'bancada' | 'instrumentacao', number>

  return (
    <PageShell
      width="wide"
      title="Assinatura VIP"
      lead={`Para quem vem toda semana: diárias do mês já pagas, desconto no que passar disso e agenda aberta com mais antecedência. São ${settings.vipMaxMembers} vagas, para que sempre sobrem estações para as diárias avulsas.`}
    >
      <div className="flex flex-col gap-8">
        {status && (
          <Card className="gap-4 border-turquesa/40">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="text-2xl">Sua assinatura: {status.membership.terms.name}</h2>
              <p className="text-sm text-muted-foreground">Válida até {formatBusinessDate(addDays(status.membership.endDate!, -1))}</p>
            </div>
            <dl className="grid gap-4 sm:grid-cols-3">
              <div>
                <dt className="text-xs font-semibold text-ink-muted">Créditos neste ciclo</dt>
                <dd className="font-mono text-3xl text-cobre">{status.creditsLeft} <span className="text-base text-muted-foreground">de {status.membership.terms.creditsPerCycle}</span></dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-ink-muted">Ciclo atual</dt>
                <dd>{formatBusinessDate(status.cycleStart, 'short')} a {formatBusinessDate(addDays(status.cycleEnd, -1), 'short')}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-ink-muted">Desconto nas diárias além dos créditos</dt>
                <dd>{pct(status.membership.terms.discount)}</dd>
              </div>
            </dl>
            <Button asChild className="w-fit"><Link href="/disponibilidade">Reservar com crédito</Link></Button>
          </Card>
        )}

        {!vip ? (
          <Card><p>A assinatura VIP não está à venda na tabela de preços vigente.</p></Card>
        ) : (
          <ol className="grid gap-4 md:grid-cols-2">
            {VIP_CODES.map((code) => {
              const t = vip[code] as VipTerms
              const perDay = effectiveDailyPrice(t)
              const monthly = Math.round(t.price / t.months)
              const saving = 1 - perDay / tabela[t.creditPlan]
              const anual = t.months === 12
              return (
                <li key={code} className={`flex flex-col gap-4 rounded-2xl border p-6 ${anual ? 'border-cobre bg-ink-raised' : 'border-ink-line'}`}>
                  <div className="flex flex-wrap items-baseline justify-between gap-3">
                    <h2 className="text-2xl">{t.name}</h2>
                    <p className="font-mono text-3xl text-cobre">
                      {formatBRL(t.price, { whole: true })}
                      <span className="text-base text-ink-muted">{anual ? '/ano' : '/mês'}</span>
                    </p>
                  </div>
                  <p className="text-ink-muted">
                    {anual
                      ? `Equivale a ${formatBRL(monthly, { whole: true })} por mês: 12 meses pelo preço de ${Math.round(t.price / vip['vip-mensal'].price)}.`
                      : `Vale a pena a partir de ${Math.ceil(t.price / tabela[t.creditPlan])} diárias de ${PLAN_LABEL[t.creditPlan]} por mês.`}
                  </p>
                  <ul className="flex flex-col gap-2 text-sm">
                    {[
                      `${t.creditsPerCycle} diárias por mês já pagas, em Projeto ou Bancada`,
                      `Cada diária inclusa sai por ${formatBRL(perDay)}, ${pct(saving)} abaixo da Bancada avulsa`,
                      `Instrumentação com crédito: só a diferença (${formatBRL(Math.round((tabela.instrumentacao - tabela[t.creditPlan]) * (1 - t.discount)))})`,
                      `${pct(t.discount)} de desconto nas diárias além das inclusas`,
                      `Agenda aberta ${t.horizonDays} dias à frente (avulsas: ${settings.horizonDays})`,
                      'Cancelou até 24 horas antes? O crédito volta para o ciclo',
                    ].map((it) => (
                      <li key={it} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-turquesa" aria-hidden />{it}</li>
                    ))}
                  </ul>
                  <div className="mt-auto">
                    {status ? (
                      <p className="text-sm text-muted-foreground">Você já tem uma assinatura ativa.</p>
                    ) : user ? (
                      <SubscribeForm plan={code} label={`Assinar ${t.name}`} />
                    ) : (
                      <Button asChild variant={anual ? 'default' : 'outline-ink'} className="w-full"><Link href="/entrar?next=/vip">Entrar para assinar</Link></Button>
                    )}
                  </div>
                </li>
              )
            })}
          </ol>
        )}

        <div className="rounded-2xl border border-ink-line p-6 text-sm text-ink-muted">
          <h2 className="mb-2 text-lg text-ink-foreground">Como funciona</h2>
          <p>
            A assinatura começa no dia em que o pagamento é aprovado. Cada ciclo dura um mês a partir dessa data, e os créditos de um ciclo não passam para o
            seguinte. Ao reservar, você escolhe usar um crédito ou pagar com desconto e guardar o crédito. Uma diária continua cobrindo uma pessoa por dia.
          </p>
        </div>
      </div>
    </PageShell>
  )
}
