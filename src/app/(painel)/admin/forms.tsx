'use client'

import { useActionState } from 'react'
import { roleAction, priceVersionAction, financeParamsAction, deviceAction } from './actions'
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

function TokenBox({ state }: { state: ActionState }) {
  const token = typeof state.data?.token === 'string' ? state.data.token : null
  if (!token) return null
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-cobre/50 bg-marinho p-3">
      <p className="text-xs font-bold text-cobre">Chave do equipamento (aparece só agora)</p>
      <input readOnly value={token} aria-label="Chave do equipamento" onFocus={(e) => e.currentTarget.select()} className="w-full rounded-md border border-ink-line bg-marinho px-3 py-2 font-mono text-sm" />
      <p className="text-xs text-muted-foreground">Guarde no coletor do equipamento (variável LAPLACE_CHAVE). Ninguém consegue ver esta chave depois, nem a administração.</p>
    </div>
  )
}

export function DeviceCreateForm() {
  const [state, action] = useActionState(deviceAction, initialState)
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="acao" value="criar" />
      <FormMessage state={state} />
      <TokenBox state={state} />
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="flex flex-col gap-1.5 text-sm font-bold">Tipo
          <NativeSelect name="kind" defaultValue="workstation">
            <option value="workstation">Workstation (Windows)</option>
            <option value="impressora">Impressora 3D</option>
            <option value="nobreak">Nobreak</option>
          </NativeSelect>
        </label>
        <Field label="Nome" name="name" state={state} placeholder="Ex.: Workstation PC-01" required />
        <Field label="Local" name="location" state={state} placeholder="Ex.: Estação PC-01" />
      </div>
      <SubmitButton pendingLabel="Cadastrando…" className="w-fit">Cadastrar e gerar chave</SubmitButton>
    </form>
  )
}

export function DeviceRowActions({ id, simulated }: { id: string; simulated: boolean }) {
  const [state, action] = useActionState(deviceAction, initialState)
  return (
    <div className="flex flex-col gap-2">
      <form action={action} className="flex flex-wrap gap-2">
        <input type="hidden" name="id" value={id} />
        <SubmitButton size="sm" variant="outline" name="acao" value="trocar_chave" pendingLabel="Gerando…">{simulated ? 'Ligar equipamento real' : 'Trocar chave'}</SubmitButton>
        <SubmitButton size="sm" variant="ghost" name="acao" value="remover" pendingLabel="Removendo…">Remover</SubmitButton>
      </form>
      {state.message && !state.data && <p className={state.ok ? 'text-xs text-turquesa' : 'text-xs text-[#e8988d]'} role="status">{state.message}</p>}
      <TokenBox state={state} />
    </div>
  )
}
