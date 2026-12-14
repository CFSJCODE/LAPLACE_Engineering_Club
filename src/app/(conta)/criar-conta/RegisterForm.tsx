'use client'

import { useActionState } from 'react'
import { registerAction } from '../actions'
import { initialState } from '@/lib/action-state'
import { SubmitButton, FormMessage } from '@/components/forms'
import { Field } from '@/components/ui/label'
import { Input } from '@/components/ui/input'

export function RegisterForm({ next }: { next: string }) {
  const [state, action] = useActionState(registerAction, initialState)
  const v = (k: string) => (typeof state.data?.[k] === 'string' ? (state.data[k] as string) : '')
  const err = (k: string) => state.fieldErrors?.[k]
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <FormMessage state={state} />
      <input type="hidden" name="next" value={next} />
      <Field id="fullName" label="Nome completo" error={err('fullName')}>
        <Input name="fullName" autoComplete="name" required defaultValue={v('fullName')} key={`n${v('fullName')}`} />
      </Field>
      <Field id="email" label="E-mail" error={err('email')}>
        <Input name="email" type="email" autoComplete="email" required defaultValue={v('email')} key={`e${v('email')}`} />
      </Field>
      <Field id="password" label="Senha" hint="Pelo menos 10 caracteres, com letras e números." error={err('password')}>
        <Input name="password" type="password" autoComplete="new-password" required minLength={10} />
      </Field>
      <SubmitButton pendingLabel="Criando conta…" size="lg" className="w-full">
        Criar conta
      </SubmitButton>
    </form>
  )
}
