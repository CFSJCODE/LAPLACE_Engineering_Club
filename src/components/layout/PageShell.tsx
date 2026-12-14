import { cn } from '@/lib/utils'

/** Faixa de título sobre o marinho + área de conteúdo. Mantém o 60/30/10 em todas as páginas. */
export function PageShell({
  title,
  lead,
  actions,
  children,
  width = 'default',
  className,
}: {
  title: React.ReactNode
  lead?: React.ReactNode
  actions?: React.ReactNode
  children: React.ReactNode
  width?: 'narrow' | 'default' | 'wide'
  className?: string
}) {
  const max = width === 'narrow' ? 'max-w-[560px]' : width === 'wide' ? 'max-w-[1320px]' : 'max-w-[1200px]'
  return (
    <div className={cn('mx-auto w-full px-4 pb-16 pt-8 sm:px-6 sm:pt-12', max, className)}>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div className="flex max-w-[68ch] flex-col gap-2">
          <h1 className="text-3xl sm:text-4xl">{title}</h1>
          {lead && <p className="text-ink-muted">{lead}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  )
}
