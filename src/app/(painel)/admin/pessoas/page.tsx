import type { Metadata } from 'next'
import { PageShell } from '@/components/layout/PageShell'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input, NativeSelect } from '@/components/ui/input'
import { RoleForm } from '../forms'
import { requireRole } from '@/server/session'
import { listUsers } from '@/server/admin'
import { auditWhen } from '../labels'

export const metadata: Metadata = { title: 'Pessoas e papéis' }
export const dynamic = 'force-dynamic'

const ROLES = { cliente: 'Clientes', operacao: 'Recepção', financeiro: 'Financeiro', admin: 'Administração' } as const

export default async function PessoasPage({ searchParams }: { searchParams: Promise<{ busca?: string; papel?: string }> }) {
  const sp = await searchParams
  const user = await requireRole('/admin/pessoas', ['admin'])
  const q = sp.busca?.slice(0, 80) ?? ''
  const role = sp.papel && sp.papel in ROLES ? sp.papel : null
  const all = await listUsers(user, q)
  const rows = role ? all.filter((u) => u.role === role) : all
  const count = (r: string) => all.filter((u) => u.role === r).length

  return (
    <PageShell
      width="wide"
      title="Pessoas e papéis"
      lead="Clientes e equipe. O papel decide o que cada conta vê no painel. Toda troca fica no registro de ações, e ninguém muda o próprio papel."
    >
      <form method="get" className="mb-6 grid gap-3 rounded-xl border border-ink-line bg-ink-raised p-4 sm:grid-cols-[1.6fr_1fr_auto] sm:items-end">
        <label className="flex flex-col gap-2 text-sm font-bold">Buscar<Input type="search" name="busca" defaultValue={q} placeholder="Nome ou e-mail" /></label>
        <label className="flex flex-col gap-2 text-sm font-bold">Papel
          <NativeSelect name="papel" defaultValue={role ?? ''}>
            <option value="">Todos ({all.length})</option>
            {Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v} ({count(k)})</option>)}
          </NativeSelect>
        </label>
        <Button type="submit" variant="secondary-ink">Filtrar</Button>
      </form>

      <Card className="gap-0 p-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <caption className="sr-only">Contas cadastradas</caption>
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="[&>th]:px-4 [&>th]:py-3 [&>th]:font-semibold"><th>Pessoa</th><th>E-mail</th><th className="text-right">Reservas</th><th>Desde</th><th>Papel</th></tr>
            </thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id} className="border-t border-ink-line align-middle [&>td]:px-4 [&>td]:py-3">
                  <td className="font-semibold">{u.fullName || '—'}</td>
                  <td>
                    <span className="block">{u.email}</span>
                    {u.emailVerified ? <Badge tone="success" className="mt-1">Confirmado</Badge> : <Badge tone="warning" className="mt-1">E-mail pendente</Badge>}
                  </td>
                  <td className="text-right font-mono">{u.bookings}</td>
                  <td className="whitespace-nowrap font-mono text-xs">{auditWhen(u.createdAt).split(',')[0]}</td>
                  <td><RoleForm accountId={u.id} role={u.role} self={u.id === user.id} /></td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-muted-foreground">Ninguém encontrado com esse filtro.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
    </PageShell>
  )
}
