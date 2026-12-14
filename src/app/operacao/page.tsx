import type { Metadata } from 'next'
import Link from 'next/link'
import { PageShell } from '@/components/layout/PageShell'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { VisitStep } from './forms'
import { requireRole } from '@/server/session'
import { loadAgenda } from '@/server/operations'
import { loadSettings, nowMs } from '@/server/config'
import { businessToday, formatBusinessDate, isIsoDate, addDays } from '@/domain/dates'
import { PLAN_LABEL } from '@/domain/plans'
import { BOOKING_LABEL, BOOKING_TONE, VISIT_LABEL } from '@/domain/states'

export const metadata: Metadata = { title: 'Agenda da recepção' }
export const dynamic = 'force-dynamic'

export default async function OperacaoPage({ searchParams }: { searchParams: Promise<{ data?: string }> }) {
  const sp = await searchParams
  const user = await requireRole('/operacao', ['operacao', 'financeiro'])
  const settings = await loadSettings()
  const today = businessToday(new Date(nowMs()), settings)
  const date = sp.data && isIsoDate(sp.data) ? sp.data : today
  const agenda = await loadAgenda(user, date)
  const canAct = user.role === 'operacao' || user.role === 'admin'
  const c = agenda.counts

  return (
    <PageShell
      width="wide"
      title="Agenda da recepção"
      lead={`${formatBusinessDate(date)}${date === today ? ' (hoje)' : ''}. Conferência, entrada e saída de cada visita.`}
      actions={
        <>
          <Button asChild variant="outline-ink" size="sm"><Link href={`/operacao?data=${addDays(date, -1)}`}>Dia anterior</Link></Button>
          <Button asChild variant="outline-ink" size="sm"><Link href="/operacao">Hoje</Link></Button>
          <Button asChild variant="outline-ink" size="sm"><Link href={`/operacao?data=${addDays(date, 1)}`}>Próximo dia</Link></Button>
          <Button asChild variant="secondary-ink" size="sm"><Link href="/operacao/equipamentos">Equipamentos e manutenção</Link></Button>
        </>
      }
    >
      <form method="get" className="mb-6 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-2 text-sm font-bold">
          Ir para a data
          <Input type="date" name="data" defaultValue={date} className="w-auto" />
        </label>
        <Button type="submit" variant="outline-ink" size="sm">Abrir</Button>
      </form>

      <dl className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {(
          [
            ['Em uso', c.emUso],
            ['Confirmadas', c.confirmadas],
            ['Aguardando pagamento', c.aguardando],
            ['Livres', c.livres],
            ['Em manutenção', c.manutencao],
          ] as const
        ).map(([l, n]) => (
          <div key={l} className="rounded-xl border border-ink-line p-4">
            <dt className="text-xs text-ink-muted">{l}</dt>
            <dd className="font-mono text-3xl">{n}</dd>
          </div>
        ))}
      </dl>

      <section className="mb-10 flex flex-col gap-3" aria-labelledby="estacoes">
        <h2 id="estacoes" className="text-2xl">Estações</h2>
        <ul className="grid gap-3 lg:grid-cols-2">
          {agenda.rows.map((r) => {
            const b = r.booking
            return (
              <li key={r.stationCode}>
                <Card className="h-full gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p><span className="font-mono text-ink-muted">{r.stationCode}</span> <span className="font-bold">{r.stationName}</span></p>
                    {r.maintenance ? <Badge tone="maintenance">Em manutenção</Badge> : b ? <Badge tone={BOOKING_TONE[b.status]}>{BOOKING_LABEL[b.status]}</Badge> : <Badge>Livre</Badge>}
                  </div>
                  {r.maintenance && <p className="text-sm text-ink-muted">{r.maintenance}</p>}
                  {b ? (
                    <>
                      <p className="text-sm">
                        <span className="font-mono">{b.code}</span> · {b.customerName} · {PLAN_LABEL[b.plan]}
                      </p>
                      <p className="text-sm text-muted-foreground">Recursos: {b.resources.join(', ') || '—'}{b.visitStatus ? ` · Visita: ${VISIT_LABEL[b.visitStatus]}` : ''}</p>
                      {b.alert && <Alert tone="warning" title="Recurso desta reserva em manutenção"><p>Proponha troca de recurso, nova data ou estorno antes da entrada.</p></Alert>}
                      {canAct && b.status === 'confirmada' && !b.equipmentChecked && <VisitStep bookingId={b.id} step="conferir" label="Conferir equipamentos" />}
                      {canAct && b.status === 'confirmada' && b.equipmentChecked && (
                        date === today ? <VisitStep bookingId={b.id} step="entrada" label="Registrar entrada" /> : <p className="text-sm text-muted-foreground">Equipamentos conferidos. A entrada é registrada no dia da reserva.</p>
                      )}
                      {canAct && b.status === 'em_uso' && <VisitStep bookingId={b.id} step="saida" label="Registrar saída" withNotes />}
                      {b.status === 'aguardando_pagamento' && <p className="text-sm text-muted-foreground">Bloqueio sem pagamento: libera sozinho se o prazo acabar.</p>}
                    </>
                  ) : (
                    !r.maintenance && <p className="text-sm text-muted-foreground">Sem reserva nesta data.</p>
                  )}
                </Card>
              </li>
            )
          })}
        </ul>
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="instrumentos">
        <h2 id="instrumentos" className="text-2xl">Instrumentos</h2>
        <div className="overflow-x-auto rounded-xl border border-ink-line">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="text-left text-ink-muted">
              <tr><th className="p-3 font-semibold">Código</th><th className="p-3 font-semibold">Instrumento</th><th className="p-3 font-semibold">Situação</th></tr>
            </thead>
            <tbody>
              {agenda.instruments.map((i) => (
                <tr key={i.code} className="border-t border-ink-line">
                  <td className="p-3 font-mono">{i.code}</td>
                  <td className="p-3">{i.name}</td>
                  <td className="p-3">
                    {i.maintenance ? `Em manutenção: ${i.maintenance}` : i.bookingCode ? `${i.status === 'ativa' ? 'Reservado' : 'Bloqueado'} para ${i.bookingCode}` : 'Livre'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </PageShell>
  )
}
