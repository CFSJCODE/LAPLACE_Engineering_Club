import * as React from 'react'
import { cn } from '@/lib/utils'

/** Caixa de seleção nativa (funciona em formulários de servidor sem JavaScript). */
function Checkbox({ className, ...props }: Omit<React.ComponentProps<'input'>, 'type'>) {
  return (
    <input
      type="checkbox"
      data-slot="checkbox"
      className={cn('mt-0.5 size-5 shrink-0 cursor-pointer rounded-sm border-input accent-[var(--lp-cobre-700)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring', className)}
      {...props}
    />
  )
}

export { Checkbox }
