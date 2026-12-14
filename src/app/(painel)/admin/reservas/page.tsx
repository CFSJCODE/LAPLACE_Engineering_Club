import type { Metadata } from 'next'
import Link from 'next/link'
import { PageShell } from '@/components/layout/PageShell'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input, NativeSelect } from '@/components/ui/input'
import { requireRole } from '@/server/session'
import { listBookings } from '@/server/admin'
import { loadSettings, nowMs } from '@/server/config'
import { addDays, businessToday, isIsoDate, formatBusinessDate } from '@/domain/dates'
import { formatBRL } from '@/domain/money'
import { PLAN_LABEL } from '@/domain/plans'
import { BOOKING_LABEL, BOOKING_TONE, type BookingStatus } from '@/domain/states'

export const metadata: Metadata = { title: 'Reservas' }
export const dynamic = 'force-dynamic'

type Props = { searchParams: Promise<{ de?: string; ate?: string; situacao?: string; busca?: string }> }

export default async function AdminReservasPage({ searchParams }: Props) {
  const sp = await searchParams
  const user = await requireRole('/admin/reservas', ['admin'])
  const settings = await loadSettings()
  const today = businessToday(new Date(nowMs()), settings)
  const from = sp.de && isIsoDate(sp.de) ? sp.de : addDays(today, -30)
  const to = sp.ate && isIsoDate(sp.ate) ? sp.ate : addDays(today, 60)
  const status = sp.situacao && sp.situacao in BOOKING_LABEL ? (sp.situacao as BookingStatus) : null
  const q = sp.busca?.slice(0, 80) ?? ''
  let rows: Awaited<ReturnType<typeof listBookings>> = []
  let error: string | null = null
  try {
    rows = await listBookings(user, { from, to, status, q })
  } catch (e) {
    error = e instanceof Error ? e.message : 'Não foi possível carregar.'
  }

  return (
    <PageShell width="wide" title="Reservas" lead="Todas as reservas por data de uso. Abra uma reserva para ver cobranças, upgrades e a visita.">
      <form method="get" className="mb-6 grid gap-3 rounded-xl border border-ink-line bg-ink-raised p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1.4fr_auto] lg:items-end">
        <label className="flex flex-col gap-2 text-sm font-bold">De<Input type="date" name="de" defaultValue={from} /></label>
        <label className="flex flex-col gap-2 text-sm font-bold">Até<Input type="date" name="ate" defaultValue={to} /></label>
        <label className="flex flex-col gap-2 text-sm font-bold">Situação
          <NativeSelect name="situacao" defaultValue={status ?? ''}>
            <option value="">Todas</option>
            {Object.entries(BOOKING_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-2 text-sm font-bold">Buscar<Input type="search" name="busca" defaultValue={q} placeholder="Código, cliente, e-mail ou estação" /></label>
        <Button type="submit" variant="secondary-ink">Filtrar</Button>
      </form>

      {error ? (
        <Alert tone="danger" title="Não foi possível carregar as reservas"><p>{error}</p></Alert>
      ) : (
        <Card className="gap-0 p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <caption className="sr-only">Reservas filtradas</caption>
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="[&>th]:px-4 [&>th]:py-3 [&>th]:font-semibold"><th>Reserva</th><th>Uso</th><th>Cliente</th><th>Estação e diária</th><th className="text-right">Diária</th><th>Situação</th></tr>
              </thead>
              <tbody>
                {rows.map((b) => (
                  <tr key={b.id} className="border-t border-ink-line [&>td]:px-4 [&>td]:py-3">
                    <td><Link className="font-mono font-semibold text-turquesa underline-offset-4 hover:underline" href={`/reservas/${b.id}`}>{b.code}</Link></td>
                    <td className="whitespace-nowrap">{formatBusinessDate(b.date, 'short')}</td>
                    <td>{b.customerName}<span className="block text-xs text-muted-foreground">{b.customerEmail}</span></td>
                    <td><span className="font-mono">{b.stationCode}</span> · {PLAN_LABEL[b.plan]}</td>
                    <td className="text-right font-mono">{formatBRL(b.baseAmount)}</td>
                    <td><Badge tone={BOOKING_TONE[b.status]}>{BOOKING_LABEL[b.status]}</Badge></td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-muted-foreground">Nenhuma reserva com esses filtros. Amplie o período ou limpe a busca.</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {!error && <p className="mt-3 text-xs text-ink-muted">{rows.length} {rows.length === 1 ? 'reserva' : 'reservas'}.</p>}
    </PageShell>
  )
}
