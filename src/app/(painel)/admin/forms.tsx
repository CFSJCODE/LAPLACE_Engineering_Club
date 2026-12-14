'use client'

import { useActionState } from 'react'
import { roleAction, priceVersionAction, financeParamsAction } from './actions'
import { initialState, type ActionState } from '@/lib/action-state'
import { SubmitButton, FormMessage } from '@/components/forms'
import { Input, NativeSelect } from '@/components/ui/input'

const ROLE_LABEL = { cliente: 'Cliente', operacao: 'Recepção', financeiro: 'Financeiro', admin: 'Administração' } as const

export function RoleForm({ accountId, role, self }: { accountId: string; role: keyof typeof ROLE_LABEL; self: boolean }) {
  const [state, action] = useActionState(roleAction, initialState)
  if (self) return <span className="text-sm text-muted-foreground">{ROLE_LABEL[role]} (você)</span>
  return (
    <form action={action} className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <input type="hidden" name="conta" value={accountId} />
        <NativeSelect name="papel" defaultValue={role} aria-label="Papel" className="h-9 w-40 text-sm">
          {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </NativeSelect>
        <SubmitButton size="sm" variant="outline" pendingLabel="Salvando…">Salvar</SubmitButton>
      </div>
      {state.message && <p className={state.ok ? 'text-xs text-turquesa' : 'text-xs text-[#e8988d]'} role="status">{state.message}</p>}
    </form>
  )
}

function Field({ label, name, state, hint, ...props }: { label: string; name: string; state: ActionState; hint?: string } & React.ComponentProps<typeof Input>) {
  const err = state.fieldErrors?.[name]
  return (
    <label className="flex flex-col gap-1.5 text-sm font-bold">
      {label}
      <Input name={name} aria-invalid={err ? true : undefined} {...props} />
      {err ? <span className="text-xs font-semibold text-[#e8988d]">{err}</span> : hint && <span className="text-xs font-medium text-muted-foreground">{hint}</span>}
    </label>
  )
}

export function PriceVersionForm({ today, current }: { today: string; current: { projeto: string; bancada: string; instrumentacao: string } }) {
  const [state, action] = useActionState(priceVersionAction, initialState)
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nome da tabela" name="label" state={state} placeholder="Ex.: reajuste · mar/2027" required />
        <Field label="Começa a valer em" name="validFrom" type="date" min={today} defaultValue={today} state={state} required />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Projeto (R$)" name="projeto" inputMode="decimal" defaultValue={current.projeto} state={state} required />
        <Field label="Bancada (R$)" name="bancada" inputMode="decimal" defaultValue={current.bancada} state={state} required />
        <Field label="Instrumentação (R$)" name="instrumentacao" inputMode="decimal" defaultValue={current.instrumentacao} state={state} required />
      </div>
      <Field label="Motivo (opcional)" name="note" state={state} placeholder="Ex.: reajuste do aluguel" />
      <SubmitButton pendingLabel="Criando…" className="w-fit">Criar tabela</SubmitButton>
    </form>
  )
}

export function FinanceParamsForm({ values }: { values: Record<string, string> }) {
  const [state, action] = useActionState(financeParamsAction, initialState)
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Imposto sobre a receita (%)" name="taxRate" inputMode="decimal" defaultValue={values.taxRate} state={state} hint="Simples Nacional, faixa atual" required />
        <Field label="Taxa do Pix (%)" name="feePix" inputMode="decimal" defaultValue={values.feePix} state={state} required />
        <Field label="Taxa do cartão (%)" name="feeCartao" inputMode="decimal" defaultValue={values.feeCartao} state={state} required />
      </div>
      <div className="grid gap-4 sm:grid-cols-4">
        <Field label="Custo fixo mensal (R$)" name="fixedMonthly" inputMode="decimal" defaultValue={values.fixedMonthly} state={state} required />
        <Field label="Variável · Projeto (R$)" name="var_projeto" inputMode="decimal" defaultValue={values.var_projeto} state={state} required />
        <Field label="Variável · Bancada (R$)" name="var_bancada" inputMode="decimal" defaultValue={values.var_bancada} state={state} required />
        <Field label="Variável · Instrumentação (R$)" name="var_instrumentacao" inputMode="decimal" defaultValue={values.var_instrumentacao} state={state} required />
      </div>
      <SubmitButton pendingLabel="Salvando…" variant="secondary" className="w-fit">Salvar parâmetros</SubmitButton>
    </form>
  )
}
