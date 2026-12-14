'use client'

import { useActionState } from 'react'
import { resetAction } from '../actions'
import { initialState } from '@/lib/action-state'
import { SubmitButton, FormMessage } from '@/components/forms'
import { Field } from '@/components/ui/label'
import { Input } from '@/components/ui/input'

export function ResetForm({ token }: { token: string }) {
  const [state, action] = useActionState(resetAction, initialState)
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <FormMessage state={state} />
      <input type="hidden" name="token" value={token} />
      <Field id="password" label="Nova senha" hint="Pelo menos 10 caracteres, com letras e números." error={state.fieldErrors?.password}>
        <Input name="password" type="password" autoComplete="new-password" required minLength={10} />
      </Field>
      <Field id="confirm" label="Repita a nova senha" error={state.fieldErrors?.confirm}>
        <Input name="confirm" type="password" autoComplete="new-password" required />
      </Field>
      <SubmitButton pendingLabel="Salvando…" size="lg" className="w-full">
        Salvar nova senha
      </SubmitButton>
    </form>
  )
}
