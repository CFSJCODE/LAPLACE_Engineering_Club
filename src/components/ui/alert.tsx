import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { CircleCheck, TriangleAlert, Info, CircleX } from 'lucide-react'
import { cn } from '@/lib/utils'

// Fundos sólidos e claros: o alerta mantém o contraste tanto no marinho quanto no marfim.
// Sucesso turquesa, aviso/erro com borda cobre ou tijolo. Sempre com ícone e título.
const alertVariants = cva('relative flex gap-3 rounded-lg border-l-4 border p-4 text-sm [&>svg]:mt-0.5 [&>svg]:size-5 [&>svg]:shrink-0', {
  variants: {
    tone: {
      success: 'border-petroleo/30 border-l-petroleo bg-[#dff2ef] text-marinho [&>svg]:text-petroleo',
      info: 'border-marinho/15 border-l-marinho-3 bg-marfim text-marinho [&>svg]:text-marinho-3',
      warning: 'border-cobre/35 border-l-cobre bg-[#f7eadb] text-marinho [&>svg]:text-cobre-escuro',
      danger: 'border-destructive/30 border-l-destructive bg-[#f6e3e0] text-marinho animate-shake [&>svg]:text-destructive',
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
