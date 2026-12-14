'use client'

import { useActionState } from 'react'
import { forgotAction } from '../actions'
import { initialState } from '@/lib/action-state'
import { SubmitButton, FormMessage } from '@/components/forms'
import { Field } from '@/components/ui/label'
import { Input } from '@/components/ui/input'

export function ForgotForm() {
  const [state, action] = useActionState(forgotAction, initialState)
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <FormMessage state={state} />
      <Field id="email" label="E-mail da conta">
        <Input name="email" type="email" autoComplete="email" required />
      </Field>
      <SubmitButton pendingLabel="Enviando…" size="lg" className="w-full">
        Enviar link de redefinição
      </SubmitButton>
    </form>
  )
}
