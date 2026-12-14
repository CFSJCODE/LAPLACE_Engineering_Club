import type { Role } from '@/server/roles'

/** Primeira página do painel para cada papel (null para clientes). */
export function panelHome(role: Role): string | null {
  if (role === 'admin') return '/admin'
  if (role === 'financeiro') return '/financeiro/faturamento'
  if (role === 'operacao') return '/operacao'
  return null
}
