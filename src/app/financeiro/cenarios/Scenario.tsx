'use client'

import { useMemo, useState } from 'react'
import { computeViability, formatPercent } from '@/domain/viability'
import { formatBRL } from '@/domain/money'
import { Field } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Alert } from '@/components/ui/alert'

type Form = { stations: string; operatingDays: string; soldDailies: string; offeredDailies: string; averageRevenue: string; averageVariableCost: string; monthlyFixedCosts: string }

const toCents = (v: string) => Math.round(Number(v.replace(/\./g, '').replace(',', '.')) * 100)
const toInt = (v: string) => Number(v)

/** Simulador de viabilidade: tudo calculado em centavos inteiros pelo mesmo módulo testado. */
export function Scenario({ initial }: { initial: Form }) {
  const [f, setF] = useState(initial)
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })
  const result = useMemo(() => {
    try {
      return {
        ok: true as const,
        r: computeViability({
          stations: toInt(f.stations),
          operatingDays: toInt(f.operatingDays),
          soldDailies: toInt(f.soldDailies),
          offeredDailies: f.offeredDailies.trim() ? toInt(f.offeredDailies) : undefined,
          averageRevenue: toCents(f.averageRevenue),
          averageVariableCost: toCents(f.averageVariableCost),
          monthlyFixedCosts: toCents(f.monthlyFixedCosts),
        }),
      }
    } catch (e) {
      return { ok: false as const, message: e instanceof Error ? e.message : 'Valores inválidos.' }
    }
  }, [f])

  const fields: [keyof Form, string, string?][] = [
    ['stations', 'Estações'],
    ['operatingDays', 'Dias de funcionamento no mês'],
    ['offeredDailies', 'Diárias ofertadas', 'Deixe vazio para usar a capacidade teórica.'],
    ['soldDailies', 'Diárias vendidas'],
    ['averageRevenue', 'Receita média por diária (R$)'],
    ['averageVariableCost', 'Custo variável por diária (R$)'],
    ['monthlyFixedCosts', 'Custos fixos do mês (R$)'],
  ]
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => e.preventDefault()}>
        {fields.map(([k, l, h]) => (
          <Field key={k} id={`v-${k}`} label={l} hint={h}>
            <Input inputMode="decimal" value={f[k]} onChange={set(k)} />
          </Field>
        ))}
      </form>
      <div aria-live="polite">
        {!result.ok ? (
          <Alert tone="danger" title="Confira os valores"><p>{result.message}</p></Alert>
        ) : (
          <dl className="grid grid-cols-2 gap-3">
            {(
              [
                ['Capacidade', `${result.r.capacity} diárias`],
                ['Ocupação', formatPercent(result.r.occupancy)],
                ['Margem por diária', formatBRL(result.r.contributionPerDaily)],
                ['Contribuição total', formatBRL(result.r.totalContribution)],
                ['Resultado operacional', formatBRL(result.r.operatingResult)],
                ['Ponto de equilíbrio', result.r.breakEvenDailies === null ? '—' : `${result.r.breakEvenDailies} diárias (${formatPercent(result.r.breakEvenOccupancy)})`],
              ] as const
            ).map(([l, v], i) => (
              <div key={l} className={`rounded-lg border p-3 ${i === 4 ? 'col-span-2 border-petroleo' : 'border-divisoria'}`}>
                <dt className="text-xs text-muted-foreground">{l}</dt>
                <dd className="font-mono text-xl">{v}</dd>
              </div>
            ))}
            <p className="col-span-2 text-sm font-semibold">
              {result.r.coversFixedCosts ? 'Cobre os custos fixos.' : 'Não cobre os custos fixos.'}
            </p>
            {result.r.warnings.map((w) => (
              <div key={w} className="col-span-2"><Alert tone="warning"><p>{w}</p></Alert></div>
            ))}
          </dl>
        )}
      </div>
    </div>
  )
}
