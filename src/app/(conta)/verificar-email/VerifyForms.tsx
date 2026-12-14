'use client'

import { useActionState } from 'react'
import { verifyAction, resendAction } from '../actions'
import { initialState } from '@/lib/action-state'
import { SubmitButton, FormMessage } from '@/components/forms'

export function ConfirmForm({ token, next }: { token: string; next: string }) {
  const [state, action] = useActionState(verifyAction, initialState)
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="next" value={next} />
      <SubmitButton pendingLabel="Confirmando…" size="lg" className="w-full">
        Confirmar meu e-mail
      </SubmitButton>
    </form>
  )
}

export function ResendForm({ next }: { next: string }) {
  const [state, action] = useActionState(resendAction, initialState)
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <input type="hidden" name="next" value={next} />
      <SubmitButton pendingLabel="Enviando…" variant="outline">
        Reenviar link de confirmação
      </SubmitButton>
    </form>
  )
}
