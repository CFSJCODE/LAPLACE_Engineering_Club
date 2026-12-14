import * as React from 'react'
import { Label as LabelPrimitive } from 'radix-ui'
import { cn } from '@/lib/utils'

function Label({ className, ...props }: React.ComponentProps<typeof LabelPrimitive.Root>) {
  return <LabelPrimitive.Root data-slot="label" className={cn('text-sm font-bold leading-none text-card-foreground', className)} {...props} />
}

/** Campo com rótulo, ajuda e erro ligados por aria-describedby. */
function Field({
  id,
  label,
  hint,
  error,
  children,
  className,
}: {
  id: string
  label: React.ReactNode
  hint?: React.ReactNode
  error?: string
  children: React.ReactElement<{ 'aria-describedby'?: string; 'aria-invalid'?: boolean; id?: string }>
  className?: string
}) {
  const describedBy = [hint ? `${id}-ajuda` : null, error ? `${id}-erro` : null].filter(Boolean).join(' ') || undefined
  const control = React.cloneElement(children, { id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined })
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <Label htmlFor={id}>{label}</Label>
      {control}
      {hint && (
        <p id={`${id}-ajuda`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-erro`} role="alert" className="text-sm font-semibold text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

export { Label, Field }
