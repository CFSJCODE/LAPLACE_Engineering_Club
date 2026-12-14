'use client'

import { useFormStatus } from 'react-dom'
import { LoaderCircle } from 'lucide-react'
import type { VariantProps } from 'class-variance-authority'
import { Button, buttonVariants } from '@/components/ui/button'
import { Alert } from '@/components/ui/alert'
import type { ActionState } from '@/lib/action-state'

/** Envio que se desativa enquanto a ação roda: impede o duplo clique. */
export function SubmitButton({
  children,
  pendingLabel,
  className,
  name,
  value,
  disabled,
  variant,
  size,
}: {
  children: React.ReactNode
  pendingLabel: string
  className?: string
  name?: string
  value?: string
  disabled?: boolean
} & VariantProps<typeof buttonVariants>) {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" variant={variant} size={size} className={className} name={name} value={value} disabled={pending || disabled} aria-busy={pending}>
      {pending ? (
        <>
          <LoaderCircle className="animate-spin" aria-hidden />
          {pendingLabel}
        </>
      ) : (
        children
      )}
    </Button>
  )
}

export function FormMessage({ state }: { state: ActionState }) {
  if (!state.message) return null
  return (
    <Alert tone={state.ok ? 'success' : 'danger'} key={state.message}>
      <p>{state.message}</p>
    </Alert>
  )
}
