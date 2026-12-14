import { cn } from '@/lib/utils'

/** Placeholder no formato final do conteúdo (no lugar de um spinner genérico). */
function Skeleton({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="skeleton" aria-hidden className={cn('animate-pulse rounded-md bg-marfim-300/60', className)} {...props} />
}

export { Skeleton }
