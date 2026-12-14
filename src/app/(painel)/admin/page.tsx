import type { Metadata } from 'next'
import Link from 'next/link'
import { CalendarDays, ClipboardList, Tags, Wrench, ChartColumn } from 'lucide-react'
import { PageShell } from '@/components/layout/PageShell'
import { Card, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Stat } from '@/components/ui/stat'
import { ColumnChart } from '@/components/charts'
import { requireRole } from '@/server/session'
import { adminOverview } from '@/server/admin'
import { formatBusinessDate } from '@/domain/dates'
import { formatBRL } from '@/domain/money'
import { actionLabel, auditWhen } from './labels'

export const metadata: Metadata = { title: 'Administração' }
export const dynamic = 'force-dynamic'

export default async function AdminPage() {
  const user = await requireRole('/admin', ['admin'])
  const o = await adminOverview(user)
  const t = o.todayCounts
  const busy = t.confirmadas + t.emUso + t.aguardando + t.concluidas

  return (
    <PageShell
      width="wide"
      title="Visão geral"
      lead={`${formatBusinessDate(o.today)}. O dia do laboratório, o mês em números e o que pede atenção.`}
      actions={<Button asChild variant="secondary-ink" size="sm"><Link href="/operacao"><CalendarDays aria-hidden /> Abrir a agenda de hoje</Link></Button>}
    >
      <div className="flex flex-col gap-8">
        <section aria-labelledby="hoje" className="flex flex-col gap-3">
          <h2 id="hoje" className="text-xl">Hoje</h2>
          <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Stat lead label="Estações ocupadas" value={`${busy} de ${o.stations}`} hint={`${t.livres} livres`} />
            <Stat label="Confirmadas" value={t.confirmadas} hint="Aguardando a chegada" />
            <Stat label="Em uso" value={t.emUso} hint="Entrada registrada" />
            <Stat label="Aguardando pagamento" value={t.aguardando} hint="Bloqueios dentro do prazo" />
            <Stat label="Concluídas" value={t.concluidas} hint="Saída registrada" />
            <Stat label="Em manutenção" value={t.manutencao} hint="Estações fora de uso" />
          </dl>
        </section>

        <section aria-labelledby="mes" className="flex flex-col gap-3">
          <h2 id="mes" className="text-xl">Este mês</h2>
          <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Receita do mês" value={formatBRL(o.monthRevenue)} hint={`${o.monthSold} diárias vendidas`} />
            <Stat label="A receber" value={formatBRL(o.aReceber)} hint="Cobranças pendentes de reservas vivas" />
            <Stat label="Clientes cadastrados" value={o.customers} />
            <Stat label="Pedem atenção" value={o.openCases + o.activeMaintenance} hint={`${o.openCases} conciliações · ${o.activeMaintenance} manutenções abertas`} tone={o.openCases + o.activeMaintenance > 0 ? 'negative' : undefined} />
          </dl>
        </section>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <Card>
            <CardHeader>
              <CardTitle>Próximos 7 dias</CardTitle>
              <CardDescription>Estações reservadas por dia, de {o.stations} no total.</CardDescription>
            </CardHeader>
            <div className="overflow-x-auto">
              <div className="min-w-[420px]">
                <ColumnChart
                  format="int"
                  height={180}
                  ariaLabel="Estações reservadas nos próximos 7 dias"
                  data={o.week.map((d) => ({ label: formatBusinessDate(d.date, 'weekday').slice(0, 3), title: formatBusinessDate(d.date, 'short'), value: d.reservadas }))}
                />
              </div>
            </div>
            <ul className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
              {o.week.map((d) => <li key={d.date}><Link className="font-mono underline-offset-4 hover:underline" href={`/operacao?data=${d.date}`}>{d.reservadas}</Link></li>)}
            </ul>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Atalhos</CardTitle>
            </CardHeader>
            <ul className="flex flex-col gap-2">
              {[
                { href: '/admin/reservas', label: 'Buscar reservas', icon: ClipboardList },
                { href: '/financeiro/faturamento', label: 'Faturamento e margem', icon: ChartColumn },
                { href: '/admin/precos', label: 'Preços e custos', icon: Tags },
                { href: '/operacao/equipamentos', label: 'Equipamentos e manutenção', icon: Wrench },
              ].map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="flex items-center gap-3 rounded-md border border-ink-line px-3 py-2.5 font-semibold hover:bg-accent">
                    <l.icon className="size-4 text-cobre" aria-hidden /> {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Últimas ações registradas</CardTitle>
            <CardDescription><Link href="/admin/registro" className="text-turquesa underline-offset-4 hover:underline">Ver o registro completo</Link></CardDescription>
          </CardHeader>
          <ul className="flex flex-col divide-y divide-ink-line">
            {o.recent.map((a) => (
              <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm">
                <span><span className="font-semibold">{actionLabel(a.action)}</span> <span className="text-muted-foreground">por {a.actorName}</span></span>
                <time className="font-mono text-xs text-muted-foreground">{auditWhen(a.createdAt)}</time>
              </li>
            ))}
            {o.recent.length === 0 && <li className="py-2 text-sm text-muted-foreground">Nada registrado ainda.</li>}
          </ul>
        </Card>
      </div>
    </PageShell>
  )
}
