'use client'

import { useActionState, useState } from 'react'
import { holdAction } from '../reservas/actions'
import { initialState } from '@/lib/action-state'
import { SubmitButton, FormMessage } from '@/components/forms'

export function HoldForm({ station, date, plan, requestKey, policy, holdMinutes, vip }: { station: string; date: string; plan: string; requestKey: string; policy: string; holdMinutes: number; vip?: { credit: string; pay: string; free: boolean } | null }) {
  const [useCredit, setUseCredit] = useState(true)
  const [state, action] = useActionState(holdAction, initialState)
  const policyError = state.fieldErrors?.policy
  return (
    <form action={action} className="flex flex-col gap-5">
      {state.message && !policyError && <FormMessage state={state} />}
      <input type="hidden" name="estacao" value={station} />
      <input type="hidden" name="data" value={date} />
      <input type="hidden" name="plano" value={plan} />
      <input type="hidden" name="chave" value={requestKey} />
      {vip && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-bold">Assinatura VIP</legend>
          {([['sim', vip.credit], ['nao', vip.pay]] as const).map(([v, l]) => (
            <label key={v} className="flex cursor-pointer items-start gap-3 rounded-lg border border-ink-line bg-marinho p-3 text-sm has-checked:border-turquesa">
              <input type="radio" name="credito" value={v} checked={(v === 'sim') === useCredit} onChange={() => setUseCredit(v === 'sim')} className="mt-0.5 accent-turquesa" />
              {l}
            </label>
          ))}
        </fieldset>
      )}
      <div className="flex flex-col gap-2">
        <label className="flex items-start gap-3 text-sm">
          <input id="politica" type="checkbox" name="politica" className="mt-0.5 size-5 shrink-0 accent-turquesa" aria-invalid={policyError ? true : undefined} aria-describedby={policyError ? 'politica-erro' : undefined} />
          <span>Li e aceito a política de cancelamento: {policy}</span>
        </label>
        {policyError && (
          <p id="politica-erro" role="alert" className="text-sm font-semibold text-destructive">{policyError}</p>
        )}
      </div>
      <SubmitButton pendingLabel="Bloqueando…" size="lg" className="w-full sm:w-auto">
        {vip && useCredit && vip.free ? 'Confirmar com crédito VIP' : `Bloquear por ${holdMinutes} minutos e pagar`}
      </SubmitButton>
      <p className="text-xs text-muted-foreground">
        O bloqueio segura a estação e os instrumentos enquanto você paga. Se o prazo acabar, tudo volta para a agenda sem custo.
      </p>
    </form>
  )
}
