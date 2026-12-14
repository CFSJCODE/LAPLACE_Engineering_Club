import Link from 'next/link'
import { LogOut } from 'lucide-react'
import { logoutAction } from '@/app/(conta)/actions'
import { Button } from '@/components/ui/button'
import { MobileMenu } from './MobileMenu'
import type { Role } from '@/server/roles'

type Props = { user: { name: string; role: Role } | null }

const ROLE_LABEL: Record<Role, string> = { cliente: 'Cliente', operacao: 'Recepção', financeiro: 'Financeiro', admin: 'Administração' }

function navFor(user: Props['user']) {
  const links = [
    { href: '/disponibilidade', label: 'Disponibilidade' },
    { href: '/#diarias', label: 'Diárias' },
  ]
  if (user) links.push({ href: '/minhas-reservas', label: 'Minhas reservas' })
  if (user && user.role !== 'cliente') links.push({ href: '/operacao', label: 'Agenda' })
  if (user && (user.role === 'financeiro' || user.role === 'admin')) links.push({ href: '/financeiro', label: 'Financeiro' })
  return links
}

function Account({ user, stacked = false }: Props & { stacked?: boolean }) {
  if (!user) {
    return (
      <div className={stacked ? 'flex flex-col gap-2' : 'flex items-center gap-2'}>
        <Button asChild variant="ghost-ink" size="sm">
          <Link href="/entrar">Entrar</Link>
        </Button>
        <Button asChild size="sm">
          <Link href="/criar-conta">Criar conta</Link>
        </Button>
      </div>
    )
  }
  return (
    <div className={stacked ? 'flex flex-col gap-3' : 'flex items-center gap-3'}>
      <span className="text-sm text-ink-muted">
        <span className="text-ink-foreground">{user.name}</span>
        {user.role !== 'cliente' && <span className="font-mono text-xs"> · {ROLE_LABEL[user.role]}</span>}
      </span>
      <form action={logoutAction}>
        <Button variant="outline-ink" size="sm" type="submit">
          <LogOut aria-hidden />
          Sair
        </Button>
      </form>
    </div>
  )
}

export function SiteHeader({ user }: Props) {
  const links = navFor(user)
  return (
    <header className="sticky top-0 z-30 border-b border-ink-line bg-ink/95 supports-[backdrop-filter]:bg-ink/85 supports-[backdrop-filter]:backdrop-blur-md">
      <div className="relative mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-6 px-4 sm:px-6">
        <Link href="/" className="shrink-0 rounded-sm" aria-label="Laplace Engineering Club, página inicial">
          <img src="/brand/Laplace-Inversa.svg" alt="" width={172} height={33} className="h-8 w-auto" />
        </Link>
        <nav aria-label="Principal" className="hidden flex-1 lg:block">
          <ul className="flex items-center gap-1">
            {links.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="whitespace-nowrap rounded-md px-3 py-2 text-sm font-semibold text-ink-foreground/90 transition-colors duration-150 hover:bg-ink-raised hover:text-ink-foreground">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="hidden lg:block">
          <Account user={user} />
        </div>
        <MobileMenu>
          <nav aria-label="Principal (celular)">
            <ul className="mb-4 flex flex-col">
              {links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="block rounded-md px-3 py-3 font-semibold text-ink-foreground hover:bg-ink-raised">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <Account user={user} stacked />
        </MobileMenu>
      </div>
    </header>
  )
}
