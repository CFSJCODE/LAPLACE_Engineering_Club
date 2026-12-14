import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { CircleCheck, Wrench, Clock, CircleX, Info, Circle } from 'lucide-react'
import { cn } from '@/lib/utils'

// Estado nunca só por cor: todo selo leva ícone e rótulo.
const badgeVariants = cva(
  'inline-flex w-fit items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-bold [&_svg]:size-3.5 [&_svg]:shrink-0',
  {
    variants: {
      tone: {
        success: 'border-turquesa-700/30 bg-turquesa/15 text-turquesa-700',
        warning: 'border-cobre-700/35 bg-cobre/15 text-cobre-700',
        danger: 'border-destructive/35 bg-destructive/10 text-destructive',
        info: 'border-azul/25 bg-azul/8 text-azul',
        neutral: 'border-cinza-600/30 bg-cinza/12 text-cinza-600',
        maintenance: 'border-cinza-600/30 bg-cinza/12 text-cinza-600',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
)

const ICON = {
  success: CircleCheck,
  warning: Clock,
  danger: CircleX,
  info: Info,
  neutral: Circle,
  maintenance: Wrench,
} as const

type Tone = NonNullable<VariantProps<typeof badgeVariants>['tone']>

function Badge({
  className,
  tone = 'neutral',
  icon = true,
  children,
  ...props
}: React.ComponentProps<'span'> & { tone?: Tone; icon?: boolean }) {
  const Icon = ICON[tone]
  return (
    <span data-slot="badge" className={cn(badgeVariants({ tone }), className)} {...props}>
      {icon && <Icon aria-hidden />}
      {children}
    </span>
  )
}

export { Badge, badgeVariants, type Tone }
