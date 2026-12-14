import { WORKSTATION_REFERENCIA as WS, MONITOR_REFERENCIA as MON } from '@/domain/workstation'

type Spec = { modelo: string; itens: readonly (readonly [string, string])[] }

/** Ficha do computador e do monitor de referência, comuns às estações Projeto, Bancada e Instrumentação. */
export function WorkstationSpec({ headingLevel = 'h3', framed = true }: { headingLevel?: 'h2' | 'h3'; framed?: boolean }) {
  const H = headingLevel
  return (
    <div className={framed ? 'rounded-2xl border border-ink-line p-6' : ''}>
      <div className="mb-4 flex flex-col gap-1">
        <H className="text-xl">Equipamento de referência das estações</H>
        <p className="text-sm text-ink-muted">
          A mesma configuração em todas as estações. É a especificação planejada para o espaço, que ainda não está em operação.
        </p>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <SpecList title={`Workstation: ${WS.modelo}`} spec={WS} />
        <SpecList title={`Monitor: ${MON.modelo}`} spec={MON} />
      </div>
    </div>
  )
}

function SpecList({ title, spec }: { title: string; spec: Spec }) {
  return (
    <section className="flex flex-col gap-3">
      <p className="font-semibold">{title}</p>
      <dl className="flex flex-col gap-3 text-sm">
        {spec.itens.map(([label, value]) => (
          <div key={label} className="flex flex-col gap-0.5 border-t border-ink-line pt-3">
            <dt className="text-ink-muted">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
