import type { Metadata } from 'next'
import { ShieldAlert } from 'lucide-react'
import { PageShell } from '@/components/layout/PageShell'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/input'
import { requireRole } from '@/server/session'
import { listAudit } from '@/server/admin'
import { ACTION_LABEL, SENSITIVE, actionLabel, auditWhen } from '../labels'

export const metadata: Metadata = { title: 'Registro de ações' }
export const dynamic = 'force-dynamic'

const ROLE: Record<string, string> = { cliente: 'Cliente', operacao: 'Recepção', financeiro: 'Financeiro', admin: 'Administração', script: 'Script', sistema: 'Sistema', provedor: 'Provedor' }

export default async function RegistroPage({ searchParams }: { searchParams: Promise<{ acao?: string; sensiveis?: string }> }) {
  const sp = await searchParams
  const user = await requireRole('/admin/registro', ['admin'])
  const action = sp.acao && (sp.acao in ACTION_LABEL || sp.acao.startsWith('webhook_')) ? sp.acao : null
  const onlySensitive = sp.sensiveis === '1'
  const rows = (await listAudit(user, { action, limit: 200 })).filter((r) => !onlySensitive || SENSITIVE.has(r.action))

  return (
    <PageShell width="wide" title="Registro de ações" lead="Quem fez o quê e quando. O registro é gravado junto com cada operação e não pode ser editado pela plataforma.">
      <form method="get" className="mb-6 grid gap-3 rounded-xl border border-ink-line bg-ink-raised p-4 sm:grid-cols-[1fr_auto_auto] sm:items-end">
        <label className="flex flex-col gap-2 text-sm font-bold">Ação
          <NativeSelect name="acao" defaultValue={action ?? ''}>
            <option value="">Todas</option>
            {Object.entries(ACTION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </NativeSelect>
        </label>
        <label className="flex items-center gap-2 text-sm font-semibold sm:pb-3">
          <input type="checkbox" name="sensiveis" value="1" defaultChecked={onlySensitive} className="size-4 accent-turquesa" /> Só ações sensíveis
        </label>
        <Button type="submit" variant="secondary-ink">Filtrar</Button>
      </form>

      <Card className="gap-0 p-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <caption className="sr-only">Ações registradas, das mais recentes para as mais antigas</caption>
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="[&>th]:px-4 [&>th]:py-3 [&>th]:font-semibold"><th>Quando</th><th>Ação</th><th>Quem</th><th>Detalhes</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-ink-line align-top [&>td]:px-4 [&>td]:py-3">
                  <td className="whitespace-nowrap font-mono text-xs">{auditWhen(r.createdAt)}</td>
                  <td>
                    <span className="flex items-center gap-2 font-semibold">
                      {actionLabel(r.action)}
                      {SENSITIVE.has(r.action) && <Badge tone="warning" icon={false}><ShieldAlert aria-hidden /> Sensível</Badge>}
                    </span>
                  </td>
                  <td>{r.actorName}<span className="block text-xs text-muted-foreground">{ROLE[r.actorRole] ?? r.actorRole}</span></td>
                  <td className="max-w-[360px] break-all font-mono text-xs text-muted-foreground">{r.data === '{}' ? (r.entityId ?? '—') : r.data}</td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={4} className="px-4 py-6 text-muted-foreground">Nenhuma ação encontrada com esse filtro.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="mt-3 text-xs text-ink-muted">Mostra as 200 ações mais recentes.</p>
    </PageShell>
  )
}
