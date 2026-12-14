import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { PageShell } from '@/components/layout/PageShell'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { requireUser } from '@/server/session'
import { getBooking } from '@/server/bookings'
import { loadSettings, isDemoMode } from '@/server/config'
import { formatBusinessDate, localParts } from '@/domain/dates'
import { formatBRL } from '@/domain/money'
import { PLAN_LABEL } from '@/domain/plans'
import { CHARGE_LABEL } from '@/domain/states'

export const metadata: Metadata = { title: 'Recibo' }
export const dynamic = 'force-dynamic'

export default async function ReciboPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireUser(`/reservas/${id}/recibo`)
  const b = await getBooking(user, id)
  if (!b) notFound()
  const tz = (await loadSettings()).timezone
  const paid = b.charges.filter((c) => c.paidAt)
  const total = paid.filter((c) => ['paga', 'estorno_pendente'].includes(c.status)).reduce((s, c) => s + c.amount, 0)
  const refunded = b.refunds.filter((r) => r.status === 'confirmado').reduce((s, r) => s + r.amount, 0)
  const at = (iso: string) => {
    const p = localParts(new Date(iso), tz)
    return `${p.date.split('-').reverse().join('/')} ${p.time}`
  }
  return (
    <PageShell width="narrow" title="Recibo" lead={`Reserva ${b.code}`}>
      <Card className="gap-4 print:shadow-none">
        {isDemoMode() && (
          <p className="rounded-md bg-cobre/15 p-2 text-center text-xs font-bold text-cobre-escuro">
            Documento de demonstração. Nenhum valor foi cobrado e ele não tem validade fiscal.
          </p>
        )}
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          <dt className="text-muted-foreground">Cliente</dt><dd>{b.customerName}</dd>
          <dt className="text-muted-foreground">Data de uso</dt><dd>{formatBusinessDate(b.date)}</dd>
          <dt className="text-muted-foreground">Estação</dt><dd>{b.stationName} ({b.stationCode})</dd>
          <dt className="text-muted-foreground">Diária</dt><dd>{PLAN_LABEL[b.plan]}{b.originalPlan !== b.plan ? ` (contratada como ${PLAN_LABEL[b.originalPlan]})` : ''}</dd>
          <dt className="text-muted-foreground">Tabela</dt><dd>{b.priceVersionLabel}</dd>
        </dl>
        <table className="w-full text-sm">
          <caption className="sr-only">Pagamentos</caption>
          <thead>
            <tr className="border-b border-divisoria text-left text-muted-foreground">
              <th className="py-2 font-semibold">Item</th><th className="py-2 font-semibold">Pago em</th><th className="py-2 text-right font-semibold">Valor</th>
            </tr>
          </thead>
          <tbody>
            {paid.map((c) => (
              <tr key={c.id} className="border-b border-divisoria">
                <td className="py-2">{c.purpose === 'upgrade' ? 'Upgrade' : 'Diária'} ({c.method === 'pix' ? 'Pix' : 'Cartão'}) <span className="text-xs text-muted-foreground">{CHARGE_LABEL[c.status]}</span></td>
                <td className="py-2">{at(c.paidAt!)}</td>
                <td className="py-2 text-right font-mono">{formatBRL(c.amount)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            {refunded > 0 && (
              <tr><td colSpan={2} className="py-2">Estornado</td><td className="py-2 text-right font-mono">−{formatBRL(refunded)}</td></tr>
            )}
            <tr className="font-bold"><td colSpan={2} className="py-2">Total</td><td className="py-2 text-right font-mono">{formatBRL(total)}</td></tr>
          </tfoot>
        </table>
        <p className="text-xs text-muted-foreground">Identificadores do provedor: {paid.map((c) => c.providerChargeId).join(', ') || '—'}</p>
      </Card>
      <Button asChild variant="outline-ink" className="mt-6"><Link href={`/reservas/${b.id}`}>Voltar para a reserva</Link></Button>
    </PageShell>
  )
}
