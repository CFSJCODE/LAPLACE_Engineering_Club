import type { Metadata } from 'next'
import Link from 'next/link'
import { PageShell } from '@/components/layout/PageShell'
import { Card, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { MaintenanceForm, CloseMaintenance } from '../forms'
import { requireRole } from '@/server/session'
import { listResources } from '@/server/operations'
import { loadSettings, nowMs } from '@/server/config'
import { businessToday, formatBusinessDate } from '@/domain/dates'

export const metadata: Metadata = { title: 'Equipamentos e manutenção' }
export const dynamic = 'force-dynamic'

export default async function EquipamentosPage() {
  const user = await requireRole('/operacao/equipamentos', ['operacao', 'financeiro'])
  const [resources, settings] = await Promise.all([listResources(user), loadSettings()])
  const today = businessToday(new Date(nowMs()), settings)
  const canAct = user.role === 'operacao' || user.role === 'admin'
  return (
    <PageShell
      width="wide"
      title="Equipamentos e manutenção"
      lead="Recurso em manutenção sai da disponibilidade no período. Reservas afetadas recebem aviso, e a recepção decide a troca, a nova data ou o estorno."
      actions={<Button asChild variant="outline-ink" size="sm"><Link href="/operacao">Voltar para a agenda</Link></Button>}
    >
      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <ul className="flex flex-col gap-3">
          {resources.map((r) => (
            <li key={r.code}>
              <Card className="gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p><span className="font-mono text-ink-muted">{r.code}</span> <span className="font-bold">{r.name}</span> <span className="text-sm text-muted-foreground">· {r.type}</span></p>
                  {r.maintenance.length ? <Badge tone="maintenance">Manutenção aberta</Badge> : <Badge tone="success">Operando</Badge>}
                </div>
                {r.maintenance.map((m) => (
                  <p key={m.startsOn + m.reason} className="text-sm">
                    {formatBusinessDate(m.startsOn, 'short')} a {formatBusinessDate(m.endsOn, 'short')}: {m.reason}
                  </p>
                ))}
                {canAct && r.maintenance.length > 0 && <CloseMaintenance code={r.code} />}
              </Card>
            </li>
          ))}
        </ul>
        {canAct && (
          <Card className="h-fit">
            <CardHeader>
              <CardTitle>Abrir manutenção</CardTitle>
              <CardDescription>O período inclui o primeiro e o último dia.</CardDescription>
            </CardHeader>
            <MaintenanceForm resources={resources.map((r) => ({ code: r.code, name: r.name }))} today={today} />
          </Card>
        )}
      </div>
    </PageShell>
  )
}
