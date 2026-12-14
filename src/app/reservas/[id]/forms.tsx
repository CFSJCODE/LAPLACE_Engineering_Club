'use client'

import { useActionState, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Timer } from 'lucide-react'
import { payAction, simulateAction, cancelAction, upgradeAction } from '../actions'
import { initialState } from '@/lib/action-state'
import { SubmitButton, FormMessage } from '@/components/forms'
import { Field } from '@/components/ui/label'
import { Textarea, NativeSelect } from '@/components/ui/input'

/** Contagem regressiva do bloqueio. O relógio de referência é o do servidor (diferença calculada na carga). */
export function HoldCountdown({ expiresAt, serverNow }: { expiresAt: string; serverNow: string }) {
  const router = useRouter()
  const [skew] = useState(() => Date.parse(serverNow) - Date.now())
  const [left, setLeft] = useState(() => Date.parse(expiresAt) - Date.parse(serverNow))
  useEffect(() => {
    const t = setInterval(() => {
      const ms = Date.parse(expiresAt) - (Date.now() + skew)
      setLeft(ms)
      if (ms <= 0) {
        clearInterval(t)
        router.refresh()
      }
    }, 1000)
    return () => clearInterval(t)
  }, [expiresAt, skew, router])
  const s = Math.max(0, Math.floor(left / 1000))
  const label = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
  return (
    <div className="flex items-center gap-3 rounded-lg border border-cobre/40 bg-cobre/10 p-4 text-marinho" role="timer" aria-live="off">
      <Timer className="size-6 text-cobre-escuro" aria-hidden />
      <div>
        <p className="font-mono text-2xl font-bold tabular-nums">{label}</p>
        <p className="text-sm">{s > 0 ? 'para concluir o pagamento. Depois disso, a estação volta para a agenda.' : 'Prazo encerrado. Atualizando…'}</p>
      </div>
    </div>
  )
}

export function PayForm({ bookingId, current }: { bookingId: string; current: 'pix' | 'cartao' | null }) {
  const [state, action] = useActionState(payAction, initialState)
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state.ok ? {} : state} />
      <input type="hidden" name="reserva" value={bookingId} />
      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-bold">Forma de pagamento</legend>
        {(
          [
            ['pix', 'Pix', 'Código copia e cola. Confirmação em segundos.'],
            ['cartao', 'Cartão', 'Crédito à vista, no ambiente do provedor.'],
          ] as const
        ).map(([v, l, d]) => (
          <label key={v} className="flex cursor-pointer items-start gap-3 rounded-lg border border-divisoria bg-white p-4 has-checked:border-petroleo has-checked:ring-2 has-checked:ring-petroleo/25">
            <input type="radio" name="metodo" value={v} defaultChecked={(current ?? 'pix') === v} className="mt-1 accent-petroleo" />
            <span>
              <span className="block font-bold">{l}</span>
              <span className="block text-sm text-muted-foreground">{d}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <SubmitButton pendingLabel="Gerando cobrança…" size="lg" className="w-full sm:w-auto">
        {current ? 'Trocar forma de pagamento' : 'Gerar cobrança'}
      </SubmitButton>
    </form>
  )
}

/** Simulador do provedor: só existe no ambiente de demonstração. Entrega eventos assinados pelo mesmo caminho do webhook. */
export function SimulatorForm({ bookingId, chargeId, canExpireHold, canLatePay }: { bookingId: string; chargeId: string | null; canExpireHold: boolean; canLatePay: boolean }) {
  const [state, action] = useActionState(simulateAction, initialState)
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <input type="hidden" name="reserva" value={bookingId} />
      {chargeId && <input type="hidden" name="cobranca" value={chargeId} />}
      <div className="flex flex-wrap gap-2">
        {chargeId && (
          <>
            <SubmitButton name="acao" value="aprovar" pendingLabel="Enviando…" variant="secondary">Aprovar pagamento</SubmitButton>
            <SubmitButton name="acao" value="recusar" pendingLabel="Enviando…" variant="outline">Recusar</SubmitButton>
            <SubmitButton name="acao" value="expirar" pendingLabel="Enviando…" variant="outline">Expirar cobrança</SubmitButton>
            <SubmitButton name="acao" value="valor_errado" pendingLabel="Enviando…" variant="outline">Valor divergente</SubmitButton>
            <SubmitButton name="acao" value="reenviar" pendingLabel="Enviando…" variant="outline">Reenviar último evento</SubmitButton>
          </>
        )}
        {canExpireHold && <SubmitButton name="acao" value="expirar_bloqueio" pendingLabel="Expirando…" variant="outline">Antecipar fim do bloqueio</SubmitButton>}
        {canLatePay && chargeId && <SubmitButton name="acao" value="pagamento_tardio" pendingLabel="Enviando…" variant="outline">Simular pagamento tardio</SubmitButton>}
      </div>
    </form>
  )
}

export function CancelForm({ bookingId, refundNote }: { bookingId: string; refundNote: string }) {
  const [state, action] = useActionState(cancelAction, initialState)
  if (state.ok) return <FormMessage state={state} />
  return (
    <form action={action} className="flex flex-col gap-4">
      {state.message && !state.fieldErrors && <FormMessage state={state} />}
      <input type="hidden" name="reserva" value={bookingId} />
      <p className="text-sm">{refundNote}</p>
      <Field id="motivo" label="Motivo do cancelamento" error={state.fieldErrors?.reason}>
        <Textarea name="motivo" required maxLength={300} placeholder="Ex.: mudança no cronograma do projeto" />
      </Field>
      <SubmitButton pendingLabel="Cancelando…" variant="destructive" className="w-full sm:w-auto">Cancelar reserva</SubmitButton>
    </form>
  )
}

export function UpgradeForm({ bookingId, options, formKey }: { bookingId: string; options: { plan: string; label: string; additional: string }[]; formKey: string }) {
  const [state, action] = useActionState(upgradeAction, initialState)
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <input type="hidden" name="reserva" value={bookingId} />
      <input type="hidden" name="chave" value={formKey} />
      <Field id="plano-upgrade" label="Novo plano" error={state.fieldErrors?.plano}>
        <NativeSelect name="plano" defaultValue={options[0]?.plan}>
          {options.map((o) => (
            <option key={o.plan} value={o.plan}>{o.label}: adicional de {o.additional}</option>
          ))}
        </NativeSelect>
      </Field>
      <Field id="metodo-upgrade" label="Pagar o adicional com">
        <NativeSelect name="metodo" defaultValue="pix">
          <option value="pix">Pix</option>
          <option value="cartao">Cartão</option>
        </NativeSelect>
      </Field>
      <SubmitButton pendingLabel="Reservando upgrade…" variant="secondary" className="w-full sm:w-auto">Fazer upgrade</SubmitButton>
    </form>
  )
}
