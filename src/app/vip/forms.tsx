'use client'

import { useActionState } from 'react'
import { subscribeAction, vipSimulateAction } from './actions'
import { initialState } from '@/lib/action-state'
import { SubmitButton, FormMessage } from '@/components/forms'

export function SubscribeForm({ plan, label }: { plan: string; label: string }) {
  const [state, action] = useActionState(subscribeAction, initialState)
  return (
    <form action={action} className="flex flex-col gap-3">
      <FormMessage state={state} />
      <input type="hidden" name="plano" value={plan} />
      <fieldset className="flex flex-wrap gap-2 text-sm">
        <legend className="sr-only">Forma de pagamento</legend>
        {([['pix', 'Pix'], ['cartao', 'Cartão']] as const).map(([v, l]) => (
          <label key={v} className="flex cursor-pointer items-center gap-2 rounded-md border border-ink-line bg-marinho px-3 py-2 has-checked:border-turquesa">
            <input type="radio" name="metodo" value={v} defaultChecked={v === 'pix'} className="accent-turquesa" />
            {l}
          </label>
        ))}
      </fieldset>
      <SubmitButton pendingLabel="Gerando cobrança…" className="w-full">{label}</SubmitButton>
    </form>
  )
}

export function VipSimulator({ membershipId, chargeId }: { membershipId: string; chargeId: string }) {
  const [state, action] = useActionState(vipSimulateAction, initialState)
  return (
    <form action={action} className="flex flex-col gap-3">
      <FormMessage state={state} />
      <input type="hidden" name="assinatura" value={membershipId} />
      <input type="hidden" name="cobranca" value={chargeId} />
      <div className="flex flex-wrap gap-2">
        <SubmitButton name="acao" value="aprovar" pendingLabel="Enviando…" variant="secondary">Aprovar pagamento</SubmitButton>
        <SubmitButton name="acao" value="recusar" pendingLabel="Enviando…" variant="outline">Recusar</SubmitButton>
        <SubmitButton name="acao" value="expirar" pendingLabel="Enviando…" variant="outline">Expirar cobrança</SubmitButton>
      </div>
    </form>
  )
}
