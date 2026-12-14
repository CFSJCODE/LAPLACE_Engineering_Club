import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { CircleCheck, Wrench, Clock, CircleX, Info, Circle } from 'lucide-react'
import { cn } from '@/lib/utils'

// Fundos sólidos: o selo tem o mesmo contraste sobre o marinho e sobre o marfim.
// Estado nunca só por cor: todo selo leva ícone e rótulo.
const badgeVariants = cva(
  'inline-flex w-fit items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-bold [&_svg]:size-3.5 [&_svg]:shrink-0',
  {
    variants: {
      tone: {
        success: 'border-petroleo/30 bg-[#dff2ef] text-petroleo',
        warning: 'border-cobre-escuro/35 bg-[#f7eadb] text-cobre-escuro',
        danger: 'border-destructive/35 bg-[#f6e3e0] text-destructive',
        info: 'border-marinho/20 bg-[#e7ebef] text-marinho',
        neutral: 'border-ardosia/30 bg-[#eceeef] text-ardosia',
        maintenance: 'border-ardosia/30 bg-[#eceeef] text-ardosia',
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
