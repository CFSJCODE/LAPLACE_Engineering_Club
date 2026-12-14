'use client'

import { useActionState } from 'react'
import { holdAction } from '../reservas/actions'
import { initialState } from '@/lib/action-state'
import { SubmitButton, FormMessage } from '@/components/forms'

export function HoldForm({ station, date, plan, requestKey, policy, holdMinutes }: { station: string; date: string; plan: string; requestKey: string; policy: string; holdMinutes: number }) {
  const [state, action] = useActionState(holdAction, initialState)
  const policyError = state.fieldErrors?.policy
  return (
    <form action={action} className="flex flex-col gap-5">
      {state.message && !policyError && <FormMessage state={state} />}
      <input type="hidden" name="estacao" value={station} />
      <input type="hidden" name="data" value={date} />
      <input type="hidden" name="plano" value={plan} />
      <input type="hidden" name="chave" value={requestKey} />
      <div className="flex flex-col gap-2">
        <label className="flex items-start gap-3 text-sm">
          <input id="politica" type="checkbox" name="politica" className="mt-0.5 size-5 shrink-0 accent-petroleo" aria-invalid={policyError ? true : undefined} aria-describedby={policyError ? 'politica-erro' : undefined} />
          <span>Li e aceito a política de cancelamento: {policy}</span>
        </label>
        {policyError && (
          <p id="politica-erro" role="alert" className="text-sm font-semibold text-destructive">{policyError}</p>
        )}
      </div>
      <SubmitButton pendingLabel="Bloqueando…" size="lg" className="w-full sm:w-auto">
        Bloquear por {holdMinutes} minutos e pagar
      </SubmitButton>
      <p className="text-xs text-muted-foreground">
        O bloqueio segura a estação e os instrumentos enquanto você paga. Se o prazo acabar, tudo volta para a agenda sem custo.
      </p>
    </form>
  )
}
