import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { randomBytes } from 'node:crypto'
import { CircleCheck, Copy, Receipt } from 'lucide-react'
import { PageShell } from '@/components/layout/PageShell'
import { Card, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { HoldCountdown, PayForm, SimulatorForm, CancelForm, UpgradeForm } from './forms'
import { requireUser } from '@/server/session'
import { getBooking } from '@/server/bookings'
import { bookingPass } from '@/server/access-pass'
import { priceVersion } from '@/server/catalog'
import { db } from '@/server/firebase'
import { C } from '@/server/store'
import { isDemoMode, loadSettings } from '@/server/config'
import { formatBusinessDate, zonedInstant, localParts } from '@/domain/dates'
import { formatBRL } from '@/domain/money'
import { PLAN_CODES, PLAN_LABEL, PLAN_TIER } from '@/domain/plans'
import { upgradeAdditional } from '@/domain/pricing'
import { BOOKING_LABEL, BOOKING_TONE, CHARGE_LABEL, CHARGE_TONE, VISIT_LABEL } from '@/domain/states'

export const metadata: Metadata = { title: 'Reserva' }
export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ id: string }> }

const when = (iso: string | null, tz: string) => {
  if (!iso) return '—'
  const p = localParts(new Date(iso), tz)
  return `${p.date.split('-').reverse().join('/')} ${p.time}`
}

export default async function ReservaPage({ params }: Props) {
  const { id } = await params
  const user = await requireUser(`/reservas/${id}`)
  const b = await getBooking(user, id)
  if (!b) notFound()
  const [settings, pass] = await Promise.all([loadSettings(), b.status === 'confirmada' ? bookingPass(user, id) : null])
  const tz = settings.timezone
  const demo = isDemoMode()
  const holding = b.status === 'aguardando_pagamento'
  const pending = b.charges.filter((c) => c.status === 'pendente')
  const pendingDaily = pending.find((c) => c.purpose === 'diaria') ?? null
  const pendingUpgrade = pending.find((c) => c.purpose === 'upgrade') ?? null
  const lastDaily = [...b.charges].reverse().find((c) => c.purpose === 'diaria') ?? null
  const paidTotal = b.charges.filter((c) => ['paga', 'estorno_pendente'].includes(c.status)).reduce((s, c) => s + c.amount, 0)

  // Upgrade: mesmas regras do servidor, só para mostrar o adicional antes do pedido.
  let upgradeOptions: { plan: string; label: string; additional: string }[] = []
  if (['confirmada', 'em_uso'].includes(b.status) && !pendingUpgrade && b.customerId === user.id) {
    const raw = (await db().collection(C.bookings).doc(b.id).get()).data()!
    const [version, applied] = await Promise.all([
      priceVersion(raw.priceVersionId as string),
      db().collection(C.upgrades).where('bookingId', '==', b.id).where('status', '==', 'aplicado').get(),
    ])
    const credits = b.baseAmount + b.vipCreditValue + applied.docs.reduce((s, d) => s + (d.get('additional') as number), 0)
    upgradeOptions = PLAN_CODES.filter((p) => PLAN_TIER[p] > PLAN_TIER[b.plan] && PLAN_TIER[p] <= (raw.stationMaxTier as number)).map((p) => ({
      plan: p,
      label: PLAN_LABEL[p],
      additional: formatBRL(upgradeAdditional(version.prices[p], credits)),
    }))
  }
  const refundDeadline = zonedInstant(b.date, settings.opensAt, tz) - b.policy.fullRefundHoursBefore * 3_600_000
  const refundable = Date.parse(b.serverNow) < refundDeadline
  const refundNote = holding
    ? 'Ainda não há pagamento: o cancelamento libera a vaga sem custo.'
    : refundable
      ? `Cancelando agora, o valor pago (${formatBRL(paidTotal)}) é estornado integralmente.`
      : `O prazo de estorno integral terminou em ${when(new Date(refundDeadline).toISOString(), tz)}. Cancelando agora, a diária não é reembolsada.`

  return (
    <PageShell
      title={<>Reserva <span className="font-mono">{b.code}</span></>}
      lead={`${b.stationName} (${b.stationCode}) em ${formatBusinessDate(b.date)}, diária ${PLAN_LABEL[b.plan]}.`}
      actions={<Badge tone={BOOKING_TONE[b.status]} className="text-sm">{BOOKING_LABEL[b.status]}</Badge>}
    >
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="flex flex-col gap-6">
          {b.alerts.map((a) => (
            <Alert key={a.createdAt} tone="warning" title="Aviso de manutenção"><p>{a.message}</p></Alert>
          ))}

          {holding && b.customerId === user.id && (
            <Card>
              <CardHeader>
                <CardTitle>Pagamento</CardTitle>
                <CardDescription>Total {formatBRL(b.baseAmount)}. A reserva só é confirmada quando o provedor avisa o pagamento.</CardDescription>
              </CardHeader>
              <HoldCountdown expiresAt={b.holdExpiresAt} serverNow={b.serverNow} />
              {pendingDaily?.method === 'pix' && (
                <div className="flex flex-col gap-2">
                  <p className="text-sm font-bold">Pix copia e cola (simulado, não pague)</p>
                  <p className="flex items-start gap-2 break-all rounded-md border border-ink-line bg-marinho p-3 font-mono text-xs">
                    <Copy className="mt-0.5 size-4 shrink-0 text-ink-muted" aria-hidden />
                    SIMULADO.PIX.LAPLACE.{pendingDaily.id}.{pendingDaily.amount}BRL.NAO-PAGAR
                  </p>
                </div>
              )}
              {pendingDaily?.method === 'cartao' && (
                <Alert tone="info" title="Checkout do cartão aberto">
                  <p>Num provedor real, o pagamento acontece na página dele. Aqui, use o simulador abaixo.</p>
                </Alert>
              )}
              {lastDaily && lastDaily.status === 'recusada' && !pendingDaily && (
                <Alert tone="danger" title="Pagamento recusado"><p>Gere uma nova cobrança enquanto o bloqueio durar.</p></Alert>
              )}
              {lastDaily && lastDaily.status === 'em_conciliacao' && (
                <Alert tone="warning" title="Pagamento em análise"><p>O valor informado pelo provedor não confere com a reserva. O financeiro vai conciliar; a reserva não foi confirmada.</p></Alert>
              )}
              <PayForm bookingId={b.id} current={pendingDaily ? (pendingDaily.method as 'pix' | 'cartao') : null} />
            </Card>
          )}

          {b.status === 'expirada' && (
            <Alert tone="warning" title="Bloqueio expirado">
              <p>O prazo de pagamento terminou e a estação voltou para a agenda. Se algum pagamento chegar depois disso, ele vai para conciliação e é estornado.</p>
              <p><Link className="font-semibold text-turquesa underline underline-offset-4" href={`/disponibilidade?data=${b.date}`}>Ver disponibilidade nessa data</Link></p>
            </Alert>
          )}

          {b.status === 'confirmada' && (
            <Alert tone="success" title="Reserva confirmada">
              <p>Mostre o QR code abaixo na recepção. A estação fica pronta às {settings.opensAt.replace(/^0/, '').replace(':00', 'h').replace(':', 'h')}.</p>
            </Alert>
          )}

          {pass && (
            <Card className="flex flex-col items-center gap-4 p-6 text-center sm:flex-row sm:text-left">
              <div className="w-44 shrink-0 overflow-hidden rounded-lg bg-marfim p-2 [&>svg]:h-auto [&>svg]:w-full" role="img" aria-label={`QR code de entrada da reserva ${pass.code}`} dangerouslySetInnerHTML={{ __html: pass.svg }} />
              <div>
                <CardTitle>Passe de entrada</CardTitle>
                <p className="mt-2 text-sm text-muted-foreground">
                  No dia {formatBusinessDate(b.date, 'numeric')}, mostre este código na recepção. Depois da leitura, a {b.stationName} é liberada e você vai direto para ela.
                </p>
                <p className="mt-2 text-sm text-muted-foreground">Sem o celular? Informe o código <span className="font-mono text-foreground">{pass.code}</span> e um documento com foto.</p>
              </div>
            </Card>
          )}

          {pendingUpgrade && (
            <Card>
              <CardHeader>
                <CardTitle>Upgrade aguardando pagamento</CardTitle>
                <CardDescription>Adicional de {formatBRL(pendingUpgrade.amount)}. Sem pagamento até {when(pendingUpgrade.expiresAt, tz)}, a diária {PLAN_LABEL[b.plan]} continua valendo e os instrumentos extras são liberados.</CardDescription>
              </CardHeader>
            </Card>
          )}

          {demo && b.customerId === user.id && (holding || pendingUpgrade || (b.status === 'expirada' && lastDaily)) && (
            <Card blur>
              <CardHeader>
                <CardTitle className="text-marfim">Simulador do provedor</CardTitle>
                <CardDescription>Só no ambiente de demonstração. Cada botão envia um evento assinado pelo mesmo caminho do webhook real.</CardDescription>
              </CardHeader>
              <SimulatorForm
                bookingId={b.id}
                chargeId={(pendingUpgrade ?? pendingDaily ?? (b.status === 'expirada' ? lastDaily : null))?.id ?? null}
                canExpireHold={holding}
                canLatePay={b.status === 'expirada'}
              />
            </Card>
          )}

          {upgradeOptions.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Precisa de mais equipamento?</CardTitle>
                <CardDescription>Você paga só a diferença para o novo plano, com o preço da sua tabela ({b.priceVersionLabel}).</CardDescription>
              </CardHeader>
              <UpgradeForm bookingId={b.id} options={upgradeOptions} formKey={randomBytes(12).toString('base64url')} />
            </Card>
          )}

          {['aguardando_pagamento', 'confirmada'].includes(b.status) && (b.customerId === user.id || user.role === 'operacao' || user.role === 'admin') && (
            <Card>
              <CardHeader>
                <CardTitle>Cancelar</CardTitle>
                <CardDescription>{b.policy.summary}</CardDescription>
              </CardHeader>
              <CancelForm bookingId={b.id} refundNote={refundNote} />
            </Card>
          )}
          {b.status === 'cancelada' && (
            <Alert tone="info" title="Reserva cancelada">
              <p>Motivo: {b.cancelReason}. Cancelada em {when(b.cancelledAt, tz)}.</p>
            </Alert>
          )}
        </div>

        <aside className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Receipt className="size-5 text-turquesa" aria-hidden /> Extrato</CardTitle>
              <CardDescription>Tudo o que foi cobrado e estornado nesta reserva.</CardDescription>
            </CardHeader>
            {b.charges.length === 0 ? (
              <p className="text-sm text-muted-foreground">{b.vipCreditValue > 0 ? `Diária coberta por 1 crédito VIP (valor de tabela ${formatBRL(b.vipCreditValue)}).` : "Nenhuma cobrança gerada ainda."}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-ink-line">
                {b.charges.map((c) => (
                  <li key={c.id} className="flex flex-col gap-1 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{c.purpose === 'upgrade' ? 'Upgrade' : 'Diária'} · {c.method === 'pix' ? 'Pix' : 'Cartão'}</span>
                      <span className="font-mono">{formatBRL(c.amount)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span>{c.paidAt ? `Pago em ${when(c.paidAt, tz)}` : `Criada em ${when(c.createdAt, tz)}`}</span>
                      <Badge tone={CHARGE_TONE[c.status]}>{CHARGE_LABEL[c.status]}</Badge>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {b.refunds.length > 0 && (
              <ul className="flex flex-col gap-2 border-t border-ink-line pt-3 text-sm">
                {b.refunds.map((r) => (
                  <li key={r.createdAt} className="flex justify-between gap-2">
                    <span>Estorno {r.status === 'confirmado' ? 'confirmado' : 'solicitado'}</span>
                    <span className="font-mono">−{formatBRL(r.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="flex justify-between border-t border-ink-line pt-3 font-bold">
              <span>Pago</span><span className="font-mono">{formatBRL(paidTotal)}</span>
            </p>
            {paidTotal > 0 && (
              <Button asChild variant="outline" size="sm" className="w-fit">
                <Link href={`/reservas/${b.id}/recibo`}>Ver recibo</Link>
              </Button>
            )}
          </Card>

          <Card>
            <CardHeader><CardTitle>Recursos</CardTitle></CardHeader>
            <ul className="flex flex-col gap-2 text-sm">
              {b.resources.map((r) => (
                <li key={r.code} className="flex items-center justify-between gap-2">
                  <span><span className="font-mono">{r.code}</span> {r.name}</span>
                  <Badge tone={r.status === 'ativa' ? 'success' : r.status === 'bloqueada' ? 'warning' : 'neutral'}>
                    {r.status === 'ativa' ? 'Reservado' : r.status === 'bloqueada' ? 'Bloqueado' : 'Liberado'}
                  </Badge>
                </li>
              ))}
            </ul>
            {b.visit && (
              <p className="flex items-center gap-2 text-sm"><CircleCheck className="size-4 text-turquesa" aria-hidden /> Visita: {VISIT_LABEL[b.visit.status]}</p>
            )}
            {b.originalPlan !== b.plan && <p className="text-sm text-muted-foreground">Plano original: {PLAN_LABEL[b.originalPlan]}.</p>}
          </Card>
        </aside>
      </div>
      <div className="mt-8">
        <Button asChild variant="outline-ink"><Link href="/minhas-reservas">Minhas reservas</Link></Button>
      </div>
    </PageShell>
  )
}
