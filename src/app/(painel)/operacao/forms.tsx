'use client'

import { useActionState } from 'react'
import { visitAction, maintenanceAction } from './actions'
import { initialState } from '@/lib/action-state'
import { SubmitButton, FormMessage } from '@/components/forms'
import { Field } from '@/components/ui/label'
import { Input, NativeSelect } from '@/components/ui/input'

export function VisitStep({ bookingId, step, label, withNotes }: { bookingId: string; step: 'conferir' | 'entrada' | 'saida'; label: string; withNotes?: boolean }) {
  const [state, action] = useActionState(visitAction, initialState)
  return (
    <form action={action} className="flex flex-col gap-2">
      <FormMessage state={state} />
      <input type="hidden" name="reserva" value={bookingId} />
      <input type="hidden" name="etapa" value={step} />
      {withNotes && (
        <Field id={`obs-${bookingId}`} label="Observações da devolução">
          <Input name="observacoes" maxLength={500} placeholder="Ex.: ponta de prova guardada no estojo" />
        </Field>
      )}
      <SubmitButton pendingLabel="Registrando…" size="sm" variant={step === 'saida' ? 'secondary' : 'default'}>{label}</SubmitButton>
    </form>
  )
}

export function MaintenanceForm({ resources, today }: { resources: { code: string; name: string }[]; today: string }) {
  const [state, action] = useActionState(maintenanceAction, initialState)
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2"><FormMessage state={state} /></div>
      <input type="hidden" name="acao" value="abrir" />
      <Field id="m-recurso" label="Recurso">
        <NativeSelect name="recurso">
          {resources.map((r) => <option key={r.code} value={r.code}>{r.code} · {r.name}</option>)}
        </NativeSelect>
      </Field>
      <Field id="m-motivo" label="Motivo" error={state.fieldErrors?.reason}>
        <Input name="motivo" required maxLength={200} placeholder="Ex.: calibração anual" />
      </Field>
      <Field id="m-inicio" label="Início">
        <Input name="inicio" type="date" required defaultValue={today} />
      </Field>
      <Field id="m-fim" label="Fim">
        <Input name="fim" type="date" required defaultValue={today} />
      </Field>
      <div className="sm:col-span-2">
        <SubmitButton pendingLabel="Abrindo…" variant="secondary">Abrir manutenção</SubmitButton>
      </div>
    </form>
  )
}

export function CloseMaintenance({ code }: { code: string }) {
  const [state, action] = useActionState(maintenanceAction, initialState)
  return (
    <form action={action} className="flex flex-col gap-2">
      <FormMessage state={state} />
      <input type="hidden" name="acao" value="encerrar" />
      <input type="hidden" name="recurso" value={code} />
      <SubmitButton pendingLabel="Encerrando…" size="sm" variant="outline">Encerrar manutenção</SubmitButton>
    </form>
  )
}
