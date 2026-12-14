'use client'

import { useActionState } from 'react'
import { financeAction } from './actions'
import { initialState } from '@/lib/action-state'
import { SubmitButton, FormMessage } from '@/components/forms'

export function FinanceButton({ fields, label, pending, variant = 'outline' }: { fields: Record<string, string>; label: string; pending: string; variant?: 'outline' | 'secondary' }) {
  const [state, action] = useActionState(financeAction, initialState)
  return (
    <form action={action} className="flex flex-col gap-2">
      <FormMessage state={state} />
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <SubmitButton pendingLabel={pending} size="sm" variant={variant}>{label}</SubmitButton>
    </form>
  )
}
