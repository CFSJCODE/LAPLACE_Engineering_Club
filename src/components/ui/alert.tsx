import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { CircleCheck, TriangleAlert, Info, CircleX } from 'lucide-react'
import { cn } from '@/lib/utils'

// Fundos escuros tingidos pelo estado: o alerta acompanha os cartões em marinho elevado.
// Sucesso turquesa, aviso/erro com borda cobre ou tijolo. Sempre com ícone e título.
const alertVariants = cva('relative flex gap-3 rounded-lg border-l-4 border p-4 text-sm [&>svg]:mt-0.5 [&>svg]:size-5 [&>svg]:shrink-0', {
  variants: {
    tone: {
      success: 'border-turquesa/30 border-l-turquesa bg-[#123a45] text-marfim [&>svg]:text-turquesa',
      info: 'border-ink-line border-l-ardosia-clara bg-marinho-3 text-marfim [&>svg]:text-ardosia-clara',
      warning: 'border-cobre/35 border-l-cobre bg-[#2e2a2a] text-marfim [&>svg]:text-cobre',
      danger: 'border-[#e8988d]/40 border-l-[#e8988d] bg-[#3a1d22] text-marfim animate-shake [&>svg]:text-[#e8988d]',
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
