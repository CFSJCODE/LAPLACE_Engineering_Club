import * as React from 'react'
import { cn } from '@/lib/utils'

const fieldBase =
  'w-full min-w-0 rounded-md border border-input bg-marinho [color-scheme:dark] px-3.5 text-[0.95rem] text-card-foreground shadow-xs transition-[border-color,box-shadow] duration-150 ease-laplace placeholder:text-ardosia-clara/70 focus-visible:border-turquesa focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-turquesa/30 disabled:cursor-not-allowed disabled:opacity-55 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20'

function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return <input type={type} data-slot="input" className={cn(fieldBase, 'h-11', className)} {...props} />
}

function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return <textarea data-slot="textarea" className={cn(fieldBase, 'min-h-24 py-2.5', className)} {...props} />
}

/** Seletor nativo (acessível em qualquer dispositivo) com o visual dos campos. */
function NativeSelect({ className, ...props }: React.ComponentProps<'select'>) {
  return <select data-slot="select" className={cn(fieldBase, 'h-11 pr-8', className)} {...props} />
}

export { Input, Textarea, NativeSelect }
