import type { Metadata } from 'next'
import { PageShell } from '@/components/layout/PageShell'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Stat } from '@/components/ui/stat'
import { requireRole } from '@/server/session'
import { listMemberships } from '@/server/memberships'
import { loadSettings, nowMs } from '@/server/config'
import { formatBRL } from '@/domain/money'
import { businessToday, formatBusinessDate, addDays } from '@/domain/dates'

export const metadata: Metadata = { title: 'Assinaturas VIP' }
export const dynamic = 'force-dynamic'

const STATUS = {
  aguardando_pagamento: { label: 'Aguardando pagamento', tone: 'warning' },
  ativa: { label: 'Ativa', tone: 'success' },
  recusada: { label: 'Recusada', tone: 'danger' },
  expirada: { label: 'Cobrança expirada', tone: 'neutral' },
  cancelada: { label: 'Substituída', tone: 'neutral' },
} as const

export default async function AssinaturasPage() {
  const user = await requireRole('/admin/assinaturas', ['admin'])
  const [rows, settings] = await Promise.all([listMemberships(user), loadSettings()])
  const today = businessToday(new Date(nowMs()), settings)
  const vigentes = rows.filter((r) => r.status === 'ativa' && r.endDate! > today)
  const encerradas = rows.filter((r) => r.status === 'ativa' && r.endDate! <= today)
  const mensal = vigentes.reduce((s, r) => s + Math.round(r.price / (r.vipCode === 'vip-anual' ? 12 : 1)), 0)

  return (
    <PageShell width="wide" title="Assinaturas VIP" lead="Quem assina, até quando vale e quanto a assinatura rende por mês. O faturamento reconhece cada assinatura em parcelas mensais.">
      <div className="flex flex-col gap-6">
        <dl className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-3">
          <Stat label="Vagas ocupadas" value={`${vigentes.length} de ${settings.vipMaxMembers}`} />
          <Stat label="Receita mensal recorrente" value={formatBRL(mensal)} />
          <Stat label="Encerradas" value={String(encerradas.length)} />
        </dl>
        <Card className="gap-0 p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <caption className="sr-only">Assinaturas VIP</caption>
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="[&>th]:px-4 [&>th]:py-3 [&>th]:font-semibold"><th>Código</th><th>Cliente</th><th>Assinatura</th><th>Situação</th><th>Vigência</th><th className="text-right">Valor</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const st = r.status === 'ativa' && r.endDate! <= today ? { label: 'Encerrada', tone: 'neutral' as const } : STATUS[r.status]
                  return (
                    <tr key={r.id} className="border-t border-ink-line [&>td]:px-4 [&>td]:py-3">
                      <td className="font-mono">{r.code}</td>
                      <td><span className="font-semibold">{r.customerName}</span><span className="block text-xs text-muted-foreground">{r.customerEmail}</span></td>
                      <td>{r.name}</td>
                      <td><Badge tone={st.tone}>{st.label}</Badge></td>
                      <td className="whitespace-nowrap">{r.startDate && r.endDate ? `${formatBusinessDate(r.startDate, 'numeric')} a ${formatBusinessDate(addDays(r.endDate, -1), 'numeric')}` : '—'}</td>
                      <td className="whitespace-nowrap text-right font-mono">{formatBRL(r.price)}</td>
                    </tr>
                  )
                })}
                {rows.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-muted-foreground">Nenhuma assinatura ainda.</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </PageShell>
  )
}
