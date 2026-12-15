'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Activity, Cpu, Crown, ScanLine, LayoutDashboard, CalendarDays, Wrench, ReceiptText, ChartColumn, Calculator, Users, Tags, ScrollText, ClipboardList } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Role } from '@/server/roles'

type Item = { href: string; label: string; icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>; roles: Role[]; exact?: boolean }
type Group = { label: string; items: Item[] }

/** Áreas da plataforma por papel. A administração vê tudo; o servidor confere o papel de novo em cada página. */
export const PANEL_GROUPS: Group[] = [
  {
    label: 'Administração',
    items: [
      { href: '/admin', label: 'Visão geral', icon: LayoutDashboard, roles: ['admin'], exact: true },
      { href: '/admin/reservas', label: 'Reservas', icon: ClipboardList, roles: ['admin'] },
      { href: '/admin/pessoas', label: 'Pessoas e papéis', icon: Users, roles: ['admin'] },
      { href: '/admin/precos', label: 'Preços e custos', icon: Tags, roles: ['admin'] },
      { href: '/admin/assinaturas', label: 'Assinaturas VIP', icon: Crown, roles: ['admin'] },
      { href: '/admin/equipamentos', label: 'Equipamentos monitorados', icon: Cpu, roles: ['admin'] },
      { href: '/admin/registro', label: 'Registro de ações', icon: ScrollText, roles: ['admin'] },
    ],
  },
  {
    label: 'Operação',
    items: [
      { href: '/operacao', label: 'Agenda do dia', icon: CalendarDays, roles: ['operacao', 'financeiro', 'admin'], exact: true },
      { href: '/operacao/entrada', label: 'Entrada por QR', icon: ScanLine, roles: ['operacao', 'admin'] },
      { href: '/tecnico', label: 'Painel técnico', icon: Activity, roles: ['operacao', 'admin'] },
      { href: '/operacao/equipamentos', label: 'Manutenção', icon: Wrench, roles: ['operacao', 'financeiro', 'admin'] },
    ],
  },
  {
    label: 'Financeiro',
    items: [
      { href: '/financeiro/faturamento', label: 'Faturamento e margem', icon: ChartColumn, roles: ['financeiro', 'admin'] },
      { href: '/financeiro', label: 'Cobranças e conciliação', icon: ReceiptText, roles: ['financeiro', 'admin'], exact: true },
      { href: '/financeiro/cenarios', label: 'Cenários de viabilidade', icon: Calculator, roles: ['financeiro', 'admin'] },
    ],
  },
]

export function PanelNav({ role }: { role: Role }) {
  const path = usePathname()
  const groups = PANEL_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => i.roles.includes(role)) })).filter((g) => g.items.length)
  const active = (i: Item) => (i.exact ? path === i.href : path === i.href || path.startsWith(`${i.href}/`))
  return (
    <nav aria-label="Painel" className="lg:sticky lg:top-24">
      {/* No celular, uma faixa que rola na horizontal; no computador, a coluna lateral. */}
      <div className="-mx-4 flex gap-6 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-col lg:gap-6 lg:overflow-visible lg:px-0">
        {groups.map((g) => (
          <div key={g.label} className="flex shrink-0 flex-col gap-1">
            <p className="px-3 text-xs font-bold text-ink-muted">{g.label}</p>
            <ul className="flex gap-1 lg:flex-col">
              {g.items.map((i) => {
                const on = active(i)
                return (
                  <li key={i.href}>
                    <Link
                      href={i.href}
                      aria-current={on ? 'page' : undefined}
                      className={cn(
                        'flex items-center gap-2.5 whitespace-nowrap rounded-md border-l-2 px-3 py-2 text-sm font-semibold transition-colors duration-150',
                        on ? 'border-cobre bg-ink-raised text-ink-foreground' : 'border-transparent text-ink-muted hover:bg-ink-raised hover:text-ink-foreground',
                      )}
                    >
                      <i.icon className={cn('size-4 shrink-0', on && 'text-cobre')} aria-hidden />
                      {i.label}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  )
}
