import type { Metadata } from 'next'
import Link from 'next/link'
import { PageShell } from '@/components/layout/PageShell'
import { Card, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DeviceCreateForm, DeviceRowActions } from '../forms'
import { requireRole } from '@/server/session'
import { listDevices } from '@/server/telemetry'
import { appUrl } from '@/server/config'
import { auditWhen } from '../labels'

export const metadata: Metadata = { title: 'Equipamentos monitorados' }
export const dynamic = 'force-dynamic'

const KIND = { workstation: 'Workstation', impressora: 'Impressora 3D', nobreak: 'Nobreak' } as const

export default async function EquipamentosPage() {
  const user = await requireRole('/admin/equipamentos', ['admin'])
  const rows = await listDevices(user)
  const endpoint = `${appUrl().replace(/\/$/, '')}/api/telemetria`

  return (
    <PageShell
      width="wide"
      title="Equipamentos monitorados"
      lead="Cada equipamento real envia leituras com a própria chave. A chave aparece uma única vez ao ser gerada; no banco fica só a impressão dela."
      actions={<Button asChild variant="secondary-ink" size="sm"><Link href="/tecnico">Abrir o painel técnico</Link></Button>}
    >
      <div className="flex flex-col gap-8">
        <Card>
          <CardHeader>
            <CardTitle>Cadastrar equipamento</CardTitle>
            <CardDescription>Depois de gerar a chave, instale o coletor indicado em coletores/LEIA-ME.md e informe o endereço {endpoint}.</CardDescription>
          </CardHeader>
          <DeviceCreateForm />
        </Card>

        <Card className="gap-0 p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <caption className="sr-only">Equipamentos cadastrados</caption>
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="[&>th]:px-4 [&>th]:py-3 [&>th]:font-semibold"><th>Equipamento</th><th>Tipo</th><th>Origem dos dados</th><th>Última leitura</th><th>Ações</th></tr>
              </thead>
              <tbody>
                {rows.map((d) => (
                  <tr key={d.id} className="border-t border-ink-line align-top [&>td]:px-4 [&>td]:py-3">
                    <td><span className="font-semibold">{d.name}</span><span className="block text-xs text-muted-foreground">{d.location}</span></td>
                    <td>{KIND[d.kind]}</td>
                    <td>{d.simulated ? <Badge tone="info">Simulado</Badge> : <Badge tone="success">Coletor · chave {d.tokenHint}</Badge>}</td>
                    <td className="font-mono text-xs">{d.simulated ? '—' : d.lastSeenAt ? auditWhen(new Date(d.lastSeenAt).toISOString()) : 'Ainda não enviou'}</td>
                    <td className="min-w-[260px]"><DeviceRowActions id={d.id} simulated={d.simulated} /></td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-muted-foreground">Nenhum equipamento cadastrado.</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </PageShell>
  )
}
