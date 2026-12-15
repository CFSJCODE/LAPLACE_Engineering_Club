import { formatBRL } from '@/domain/money'

/**
 * Gráficos leves em SVG, desenhados no servidor. Uma só cor (cobre) por gráfico: o tamanho
 * da barra é a informação, não a cor. Cada barra tem dica ao passar o mouse e o dado também
 * aparece em tabela na própria página.
 */

type Point = { label: string; title: string; value: number }

function niceMax(v: number): number {
  if (v <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  const n = v / p
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p
}

export function ColumnChart({ data, format = 'brl', height = 200, ariaLabel }: { data: Point[]; format?: 'brl' | 'int'; height?: number; ariaLabel: string }) {
  const fmt = (v: number) => (format === 'brl' ? formatBRL(v, { whole: true }) : String(v))
  // Sem valores, a escala vai até R$ 100 (ou 10 unidades) para os rótulos continuarem inteiros.
  const max = niceMax(Math.max(format === 'brl' ? 10_000 : 10, ...data.map((d) => d.value)))
  const W = 720
  const padL = 64
  const padB = 24
  const plotW = W - padL - 8
  const plotH = height - padB - 8
  const slot = plotW / Math.max(1, data.length)
  const bar = Math.max(2, Math.min(28, slot - 2))
  const every = Math.max(1, Math.ceil(data.length / 10))
  const ticks = [0, 0.5, 1].map((t) => Math.round(t * max))
  return (
    <svg viewBox={`0 0 ${W} ${height}`} role="img" aria-label={ariaLabel} className="h-auto w-full overflow-visible">
      {ticks.map((t) => {
        const y = 8 + plotH - (t / max) * plotH
        return (
          <g key={t}>
            <line x1={padL} x2={W - 8} y1={y} y2={y} className="stroke-[var(--ink-line)]" strokeWidth={1} />
            <text x={padL - 8} y={y + 4} textAnchor="end" className="fill-[var(--ink-muted)] font-mono text-[11px]">{fmt(t)}</text>
          </g>
        )
      })}
      {data.map((d, i) => {
        const h = d.value > 0 ? Math.max(2, (d.value / max) * plotH) : 0
        const x = padL + i * slot + (slot - bar) / 2
        const y = 8 + plotH - h
        return (
          <g key={d.label + i} className="group">
            {/* Área de toque maior que a barra */}
            <rect x={padL + i * slot} y={8} width={slot} height={plotH} fill="transparent">
              <title>{`${d.title}: ${fmt(d.value)}`}</title>
            </rect>
            {h > 0 && (
              <rect x={x} y={y} width={bar} height={h} rx={Math.min(3, bar / 2)} className="pointer-events-none fill-[var(--lp-cobre)] opacity-85 transition-opacity group-hover:opacity-100" />
            )}
            {i % every === 0 && (
              <text x={padL + i * slot + slot / 2} y={height - 6} textAnchor="middle" className="fill-[var(--ink-muted)] font-mono text-[11px]">{d.label}</text>
            )}
          </g>
        )
      })}
      <line x1={padL} x2={W - 8} y1={8 + plotH} y2={8 + plotH} className="stroke-[var(--lp-ardosia-clara)]" strokeWidth={1} />
    </svg>
  )
}

/** Barras horizontais com rótulo e valor em texto: comparação entre poucas categorias. */
export function BarList({ data, format = 'brl' }: { data: { label: string; value: number; note?: string }[]; format?: 'brl' | 'int' }) {
  const fmt = (v: number) => (format === 'brl' ? formatBRL(v) : String(v))
  const max = Math.max(1, ...data.map((d) => d.value))
  return (
    <ul className="flex flex-col gap-3">
      {data.map((d) => (
        <li key={d.label} className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="font-semibold">{d.label}{d.note && <span className="font-medium text-muted-foreground"> · {d.note}</span>}</span>
            <span className="font-mono">{fmt(d.value)}</span>
          </div>
          <div className="h-2 rounded-full bg-marinho" aria-hidden>
            <div className="h-2 rounded-full bg-cobre" style={{ width: `${(d.value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  )
}
