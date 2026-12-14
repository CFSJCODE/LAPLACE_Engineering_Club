'use client'

import { useActionState } from 'react'
import Link from 'next/link'
import { loginAction } from '../actions'
import { initialState } from '@/lib/action-state'
import { SubmitButton, FormMessage } from '@/components/forms'
import { Field } from '@/components/ui/label'
import { Input } from '@/components/ui/input'

export function LoginForm({ next }: { next: string }) {
  const [state, action] = useActionState(loginAction, initialState)
  const email = typeof state.data?.email === 'string' ? state.data.email : ''
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <FormMessage state={state} />
      <input type="hidden" name="next" value={next} />
      <Field id="email" label="E-mail">
        <Input name="email" type="email" autoComplete="email" required defaultValue={email} key={email} />
      </Field>
      <Field id="password" label="Senha">
        <Input name="password" type="password" autoComplete="current-password" required />
      </Field>
      <SubmitButton pendingLabel="Entrando…" size="lg" className="w-full">
        Entrar
      </SubmitButton>
      <Link href="/recuperar-acesso" className="text-sm font-semibold text-cobre-700 underline-offset-4 hover:underline">
        Esqueci minha senha
      </Link>
    </form>
  )
}
