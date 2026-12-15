import type { Metadata } from 'next'
import Link from 'next/link'
import { CalendarDays, SlidersHorizontal } from 'lucide-react'
import { PageShell } from '@/components/layout/PageShell'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/input'
import { WorkstationSpec } from '@/components/WorkstationSpec'
import { WORKSTATION_REFERENCIA, MONITOR_REFERENCIA } from '@/domain/workstation'
import { currentUser } from '@/server/session'
import { activeMembership } from '@/server/memberships'
import { loadCatalog, alternativeDates, type PlanAvailability, type StationAvailability } from '@/server/catalog'
import { loadSettings, nowMs } from '@/server/config'
import { upcomingBookableDates, formatBusinessDate, formatHours, isIsoDate } from '@/domain/dates'
import { EQUIPMENT_FILTERS, isEquipmentFilter, isPlanCode, minimumPlanFor, PLAN_LABEL, type PlanCode } from '@/domain/plans'
import { formatBRL } from '@/domain/money'

export const metadata: Metadata = { title: 'Disponibilidade' }
export const dynamic = 'force-dynamic'

type Props = { searchParams: Promise<{ data?: string; equipamento?: string; plano?: string }> }

const STATUS: Record<PlanAvailability['status'], { label: string; tone: 'success' | 'neutral' | 'warning' | 'maintenance' | 'danger' }> = {
  disponivel: { label: 'Disponível', tone: 'success' },
  incompativel: { label: 'Não comporta', tone: 'neutral' },
  ocupada: { label: 'Reservada', tone: 'danger' },
  manutencao: { label: 'Em manutenção', tone: 'maintenance' },
  sem_instrumento: { label: 'Sem instrumento livre', tone: 'warning' },
}

export default async function DisponibilidadePage({ searchParams }: Props) {
  const sp = await searchParams
  const settings = await loadSettings()
  const dates = upcomingBookableDates(new Date(nowMs()), 15, settings)
  const date = sp.data && isIsoDate(sp.data) ? sp.data : dates[0]!
  const equipment = isEquipmentFilter(sp.equipamento) ? sp.equipamento : null
  const focusPlan: PlanCode | null = isPlanCode(sp.plano) ? sp.plano : equipment ? minimumPlanFor(equipment) : null
  const me = await currentUser()
  const vip = me ? await activeMembership(me.id) : null
  const catalog = await loadCatalog(date, equipment, vip?.terms.horizonDays)
  const bookable = catalog.stations.some((s) => s.plans.some((p) => p.status === 'disponivel'))
  const alternatives = !bookable && catalog.dateCheck.ok ? await alternativeDates(dates.filter((d) => d !== date).slice(0, 8), focusPlan ?? 'projeto') : []

  return (
    <PageShell
      width="wide"
      title="Disponibilidade"
      lead={`Escolha o dia e a estação. Atendimento de ${formatHours(settings.opensAt, settings.closesAt)}, de segunda a sexta. Preços da tabela ${catalog.priceVersionLabel}.`}
    >
      <form method="get" className="mb-8 grid gap-4 rounded-xl border border-ink-line bg-ink-raised p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end sm:p-5">
        <label className="flex flex-col gap-2 text-sm font-bold">
          <span className="flex items-center gap-2"><CalendarDays className="size-4 text-turquesa" aria-hidden /> Data</span>
          <NativeSelect name="data" defaultValue={date}>
            {!dates.includes(date) && <option value={date}>{formatBusinessDate(date)}</option>}
            {dates.map((d) => (
              <option key={d} value={d}>{formatBusinessDate(d, 'weekday')}, {formatBusinessDate(d, 'short')}</option>
            ))}
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-2 text-sm font-bold">
          <span className="flex items-center gap-2"><SlidersHorizontal className="size-4 text-turquesa" aria-hidden /> Preciso de</span>
          <NativeSelect name="equipamento" defaultValue={equipment ?? ''}>
            <option value="">Qualquer equipamento</option>
            {Object.entries(EQUIPMENT_FILTERS).map(([k, v]) => (
              <option key={k} value={k}>{v.label}</option>
            ))}
          </NativeSelect>
        </label>
        <Button type="submit" variant="secondary-ink" className="sm:w-auto">Ver estações</Button>
      </form>

      <section aria-labelledby="planos" className="mb-10">
        <h2 id="planos" className="sr-only">Diárias</h2>
        <ol className="grid gap-3 md:grid-cols-3">
          {catalog.plans.map((p) => (
            <li key={p.code} className={`rounded-xl border p-4 ${focusPlan === p.code ? 'border-cobre bg-ink-raised' : 'border-ink-line'}`}>
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-lg">{p.name}</h3>
                <p className="font-mono text-lg text-cobre">{formatBRL(p.price, { whole: true })}</p>
              </div>
              <p className="text-sm text-ink-muted">{p.purpose}. {p.includes.join(', ')}.</p>
            </li>
          ))}
        </ol>
        {equipment && (
          <p className="mt-3 text-sm text-ink-muted">
            {EQUIPMENT_FILTERS[equipment].label} entra a partir da diária {PLAN_LABEL[minimumPlanFor(equipment)]}. Mostrando só as estações que comportam esse plano.
          </p>
        )}
      </section>

      {!catalog.dateCheck.ok ? (
        <Alert tone="warning" title="Data indisponível">
          <p>{catalog.dateCheck.message} Escolha outra data acima.</p>
        </Alert>
      ) : (
        <section aria-labelledby="estacoes" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="estacoes" className="text-2xl">Estações em {formatBusinessDate(date)}</h2>
            <PoolsLine pools={catalog.pools} />
          </div>
          {!bookable && (
            <Alert tone="warning" title="Nenhuma estação livre para essa combinação">
              {alternatives.length > 0 ? (
                <p>
                  Há vagas em:{' '}
                  {alternatives.slice(0, 4).map((a, i) => (
                    <span key={a.date}>
                      {i > 0 && ', '}
                      <Link className="font-semibold text-turquesa underline underline-offset-4" href={`/disponibilidade?data=${a.date}${equipment ? `&equipamento=${equipment}` : ''}`}>
                        {formatBusinessDate(a.date, 'short')} ({a.stations} {a.stations === 1 ? 'estação' : 'estações'})
                      </Link>
                    </span>
                  ))}
                  .
                </p>
              ) : (
                <p>Não encontramos vaga nos próximos dias úteis. Tente outro equipamento ou volte mais tarde.</p>
              )}
            </Alert>
          )}
          {catalog.stations.length === 0 ? (
            <Alert tone="info" title="Nenhuma estação comporta esse equipamento">
              <p>Remova o filtro para ver todas as estações.</p>
            </Alert>
          ) : (
            <ul className="grid gap-4 lg:grid-cols-2">
              {catalog.stations.map((s) => (
                <StationCard key={s.id} station={s} date={date} focusPlan={focusPlan} prices={Object.fromEntries(catalog.plans.map((p) => [p.code, p.price]))} />
              ))}
            </ul>
          )}
          <details className="group rounded-2xl border border-ink-line">
            <summary className="cursor-pointer list-none rounded-2xl p-4 font-semibold focus-visible:outline-2 focus-visible:outline-turquesa">
              Equipamento de referência <span className="font-normal text-ink-muted">({WORKSTATION_REFERENCIA.modelo} e {MONITOR_REFERENCIA.modelo})</span>
            </summary>
            <div className="px-4 pb-4">
              <WorkstationSpec framed={false} />
            </div>
          </details>
        </section>
      )}
    </PageShell>
  )
}

function PoolsLine({ pools }: { pools: { type: string; name: string; free: number; total: number; inMaintenance: number }[] }) {
  return (
    <p className="text-sm text-ink-muted">
      {pools.map((p, i) => (
        <span key={p.type}>
          {i > 0 && ' · '}
          {p.name}: {p.free} de {p.total} livre{p.free === 1 ? '' : 's'}
          {p.inMaintenance > 0 && ` (${p.inMaintenance} em manutenção)`}
        </span>
      ))}
    </p>
  )
}

function StationCard({ station: s, date, focusPlan, prices }: { station: StationAvailability; date: string; focusPlan: PlanCode | null; prices: Record<string, number> }) {
  return (
    <li>
      <Card className="h-full gap-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="font-mono text-sm text-ink-muted">{s.code}</p>
            <h3 className="text-xl">{s.name}</h3>
          </div>
          {s.inMaintenance ? <Badge tone="maintenance">Em manutenção</Badge> : s.occupied ? <Badge tone="danger">Reservada</Badge> : <Badge tone="success">Livre</Badge>}
        </div>
        <p className="text-sm">{s.description}</p>
        {s.maintenanceReason && <p className="text-sm text-ink-muted">Motivo: {s.maintenanceReason}</p>}
        {s.restrictions && <p className="text-sm text-ink-muted">{s.restrictions}</p>}
        {s.software.length > 0 && <p className="text-xs text-ink-muted">Programas autorizados: {s.software.join(', ')}.</p>}
        <ul className="mt-auto flex flex-col divide-y divide-ink-line border-t border-ink-line">
          {s.plans.map((p) => {
            const st = STATUS[p.status]
            return (
              <li key={p.plan} className={`flex flex-wrap items-center justify-between gap-3 py-3 ${focusPlan === p.plan ? 'font-semibold' : ''}`}>
                <div className="flex min-w-0 flex-col gap-1">
                  <span>
                    {PLAN_LABEL[p.plan]} <span className="font-mono text-sm text-ink-muted">{formatBRL(prices[p.plan]!, { whole: true })}</span>
                  </span>
                  {p.status !== 'disponivel' && <span className="text-xs text-ink-muted">{p.reason}</span>}
                </div>
                {p.status === 'disponivel' ? (
                  <Button asChild size="sm">
                    <Link href={`/reservar?estacao=${s.code}&data=${date}&plano=${p.plan}`} aria-label={`Reservar ${s.name} na diária ${PLAN_LABEL[p.plan]}`}>
                      Reservar
                    </Link>
                  </Button>
                ) : (
                  <Badge tone={st.tone}>{st.label}</Badge>
                )}
              </li>
            )
          })}
        </ul>
      </Card>
    </li>
  )
}
