import type { Metadata } from 'next'
import Link from 'next/link'
import { randomBytes } from 'node:crypto'
import { PageShell } from '@/components/layout/PageShell'
import { Card } from '@/components/ui/card'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { HoldForm } from './HoldForm'
import { requireUser } from '@/server/session'
import { loadCatalog } from '@/server/catalog'
import { vipStatus, creditsLeftOn } from '@/server/memberships'
import { vipQuote } from '@/domain/membership'
import { db } from '@/server/firebase'
import { C } from '@/server/store'
import { nowMs } from '@/server/config'
import { formatBusinessDate, formatHours, isIsoDate } from '@/domain/dates'
import { isPlanCode, PLAN_LABEL } from '@/domain/plans'
import { formatBRL } from '@/domain/money'

export const metadata: Metadata = { title: 'Revisar reserva' }
export const dynamic = 'force-dynamic'

type Props = { searchParams: Promise<{ estacao?: string; data?: string; plano?: string }> }

export default async function ReservarPage({ searchParams }: Props) {
  const sp = await searchParams
  const query = new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === 'string')).toString()
  // Sem sessão, vai para a entrada e volta para cá com a mesma seleção na URL.
  const user = await requireUser(`/reservar?${query}`)
  const back = `/disponibilidade${sp.data ? `?data=${sp.data}` : ''}`

  if (!sp.estacao || !sp.data || !isIsoDate(sp.data) || !isPlanCode(sp.plano)) {
    return (
      <PageShell width="narrow" title="Revisar reserva">
        <Alert tone="warning" title="Seleção incompleta">
          <p>Escolha a data, a estação e a diária na disponibilidade.</p>
        </Alert>
        <Button asChild className="mt-6"><Link href="/disponibilidade">Ver disponibilidade</Link></Button>
      </PageShell>
    )
  }
  const plan = sp.plano
  const vip = await vipStatus(user)
  const coversDate = vip && sp.data < vip.membership.endDate!
  const catalog = await loadCatalog(sp.data, null, vip?.membership.terms.horizonDays)
  const station = catalog.stations.find((s) => s.code === sp.estacao)
  const availability = station?.plans.find((p) => p.plan === plan)
  const price = catalog.plans.find((p) => p.code === plan)!
  // Créditos do ciclo em que a data cai (pode não ser o ciclo de hoje).
  const cycleCredits = vip && coversDate ? await creditsLeftOn(vip.membership, sp.data) : 0
  const withCredit = vip && coversDate && catalog.vip ? vipQuote(catalog.prices, plan, vip.membership.terms, cycleCredits) : null
  const withoutCredit = vip && coversDate ? vipQuote(catalog.prices, plan, vip.membership.terms, 0) : null
  const policySnap = await db().collection(C.policies).where('validFrom', '<=', nowMs()).orderBy('validFrom', 'desc').limit(1).get()
  const policy = (policySnap.docs[0]?.get('summary') as string | undefined) ?? 'Política vigente indisponível.'

  return (
    <PageShell width="narrow" title="Revisar reserva" lead="Confira antes de bloquear. Nada é cobrado nesta etapa.">
      <div className="flex flex-col gap-6">
        <Card>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">
            <dt className="text-muted-foreground">Data</dt>
            <dd className="font-semibold">{formatBusinessDate(sp.data)}</dd>
            <dt className="text-muted-foreground">Estação</dt>
            <dd className="font-semibold">{station ? `${station.name} (${station.code})` : sp.estacao}</dd>
            <dt className="text-muted-foreground">Diária</dt>
            <dd className="font-semibold">{PLAN_LABEL[plan]}: {price.includes.join(', ')}</dd>
            <dt className="text-muted-foreground">Horário</dt>
            <dd>{formatHours(catalog.settings.opensAt, catalog.settings.closesAt)}</dd>
            <dt className="text-muted-foreground">{withoutCredit ? 'Preço de tabela' : 'Total'}</dt>
            <dd className={withoutCredit ? 'font-mono text-muted-foreground line-through' : 'font-mono text-xl font-bold'}>{formatBRL(price.price)}</dd>
            {withoutCredit && (
              <>
                <dt className="text-muted-foreground">Com VIP</dt>
                <dd className="font-mono text-xl font-bold">
                  {withCredit?.usesCredit ? (withCredit.amount === 0 ? '1 crédito, sem cobrança' : `1 crédito + ${formatBRL(withCredit.amount)}`) : formatBRL(withoutCredit.amount)}
                </dd>
              </>
            )}
          </dl>
          <p className="text-xs text-muted-foreground">
            Preço da tabela {catalog.priceVersionLabel}. O valor fica registrado na reserva.
            {vip && coversDate && ` Você tem ${cycleCredits} de ${vip.membership.terms.creditsPerCycle} créditos VIP no ciclo desta data.`}
          </p>
        </Card>

        {!catalog.dateCheck.ok ? (
          <Alert tone="warning" title="Data indisponível"><p>{catalog.dateCheck.message}</p></Alert>
        ) : !station || !availability ? (
          <Alert tone="warning" title="Estação não encontrada"><p>Volte para a disponibilidade e escolha de novo.</p></Alert>
        ) : availability.status !== 'disponivel' ? (
          <Alert tone="warning" title="Essa combinação não está mais disponível">
            <p>{availability.reason} Outras estações podem estar livres na mesma data.</p>
          </Alert>
        ) : !user.emailVerified ? (
          <Alert tone="info" title="Confirme seu e-mail para bloquear">
            <p>
              Enviamos um link para {user.email}.{' '}
              <Link className="font-semibold text-turquesa underline underline-offset-4" href={`/verificar-email?next=${encodeURIComponent(`/reservar?${query}`)}`}>
                Abrir a confirmação
              </Link>
              . Sua seleção continua aqui.
            </p>
          </Alert>
        ) : (
          <Card>
            <HoldForm
              station={station.code}
              date={sp.data}
              plan={plan}
              requestKey={randomBytes(12).toString('base64url')}
              policy={policy}
              holdMinutes={catalog.settings.holdMinutes}
              vip={withCredit?.usesCredit && withoutCredit ? { credit: withCredit.amount === 0 ? 'Usar 1 crédito (sem cobrança)' : `Usar 1 crédito e pagar ${formatBRL(withCredit.amount)}`, pay: `Pagar ${formatBRL(withoutCredit.amount)} com desconto VIP e guardar o crédito`, free: withCredit.amount === 0 } : null}
            />
          </Card>
        )}
        <Button asChild variant="outline-ink" className="w-fit"><Link href={back}>Voltar para a disponibilidade</Link></Button>
      </div>
    </PageShell>
  )
}
