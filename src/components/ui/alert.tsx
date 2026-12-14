import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { CircleCheck, TriangleAlert, Info, CircleX } from 'lucide-react'
import { cn } from '@/lib/utils'

// Sucesso turquesa, aviso/erro com borda cobre ou tijolo. Sempre com ícone e título.
const alertVariants = cva('relative flex gap-3 rounded-lg border-l-4 border p-4 text-sm [&>svg]:mt-0.5 [&>svg]:size-5 [&>svg]:shrink-0', {
  variants: {
    tone: {
      success: 'border-turquesa-700/30 border-l-turquesa bg-turquesa/10 text-azul-950 [&>svg]:text-turquesa-700',
      info: 'border-azul/15 border-l-azul-700 bg-white/70 text-azul-950 [&>svg]:text-azul-700',
      warning: 'border-cobre/35 border-l-cobre bg-cobre/10 text-azul-950 [&>svg]:text-cobre-700',
      danger: 'border-destructive/30 border-l-destructive bg-destructive/8 text-azul-950 animate-shake [&>svg]:text-destructive',
    },
  },
  defaultVariants: { tone: 'info' },
})

const ICONS = { success: CircleCheck, info: Info, warning: TriangleAlert, danger: CircleX }

function Alert({
  className,
  tone = 'info',
  title,
  children,
  ...props
}: Omit<React.ComponentProps<'div'>, 'title'> & VariantProps<typeof alertVariants> & { title?: React.ReactNode }) {
  const Icon = ICONS[tone ?? 'info']
  return (
    <div
      data-slot="alert"
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn(alertVariants({ tone }), className)}
      {...props}
    >
      <Icon aria-hidden />
      <div className="flex min-w-0 flex-col gap-1 [&_p]:leading-relaxed">
        {title && <p className="font-bold">{title}</p>}
        {children}
      </div>
    </div>
  )
}

export { Alert }
