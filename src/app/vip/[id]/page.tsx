import type { Metadata } from 'next'
import Link from 'next/link'
import { PageShell } from '@/components/layout/PageShell'
import { Card } from '@/components/ui/card'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { VipSimulator } from '../forms'
import { requireUser } from '@/server/session'
import { getMembership } from '@/server/memberships'
import { isDemoMode } from '@/server/config'
import { formatBRL } from '@/domain/money'
import { formatBusinessDate, addDays } from '@/domain/dates'

export const metadata: Metadata = { title: 'Pagamento da assinatura' }
export const dynamic = 'force-dynamic'

const STATUS = { aguardando_pagamento: 'Aguardando pagamento', ativa: 'Ativa', recusada: 'Pagamento recusado', expirada: 'Cobrança expirada', cancelada: 'Substituída' } as const

export default async function VipCheckoutPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireUser(`/vip/${id}`)
  const { membership: m, charge } = await getMembership(user, id)
  const pix = charge?.method === 'pix' && charge.status === 'pendente' ? `SIMULADO.PIX.LAPLACE.${charge.id}.${charge.amount}BRL.NAO-PAGAR` : null

  return (
    <PageShell width="narrow" title={`${m.terms.name} · ${m.code}`} lead={STATUS[m.status]}>
      <div className="flex flex-col gap-6">
        <Card>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">
            <dt className="text-muted-foreground">Valor</dt>
            <dd className="font-mono text-xl font-bold">{formatBRL(m.terms.price)}</dd>
            <dt className="text-muted-foreground">Duração</dt>
            <dd>{m.terms.months === 12 ? '12 meses' : '1 mês'}, com {m.terms.creditsPerCycle} diárias por ciclo</dd>
            {charge && (
              <>
                <dt className="text-muted-foreground">Pagamento</dt>
                <dd>{charge.method === 'pix' ? 'Pix' : 'Cartão'}</dd>
              </>
            )}
            {m.startDate && m.endDate && (
              <>
                <dt className="text-muted-foreground">Vigência</dt>
                <dd>{formatBusinessDate(m.startDate, 'numeric')} a {formatBusinessDate(addDays(m.endDate, -1), 'numeric')}</dd>
              </>
            )}
          </dl>
        </Card>

        {m.status === 'ativa' && (
          <Alert tone="success" title="Assinatura ativa">
            <p>Seus créditos já podem ser usados na reserva.</p>
          </Alert>
        )}
        {pix && (
          <Card>
            <p className="text-sm font-bold">Pix copia e cola (simulado)</p>
            <p className="break-all font-mono text-xs text-muted-foreground">{pix}</p>
          </Card>
        )}
        {isDemoMode() && charge && charge.status === 'pendente' && (
          <Card>
            <p className="text-sm font-bold">Simulador do provedor de pagamento</p>
            <p className="text-xs text-muted-foreground">Ambiente de demonstração: nenhum valor é cobrado. O evento passa pelo mesmo caminho do webhook real.</p>
            <VipSimulator membershipId={m.id} chargeId={charge.id} />
          </Card>
        )}
        <div className="flex flex-wrap gap-3">
          {m.status === 'ativa' ? (
            <Button asChild><Link href="/disponibilidade">Reservar com crédito</Link></Button>
          ) : m.status !== 'aguardando_pagamento' ? (
            <Button asChild><Link href="/vip">Assinar de novo</Link></Button>
          ) : null}
          <Button asChild variant="outline-ink"><Link href="/vip">Voltar para o VIP</Link></Button>
        </div>
      </div>
    </PageShell>
  )
}
