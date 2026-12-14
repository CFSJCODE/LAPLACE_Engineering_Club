import { cn } from '@/lib/utils'

/** Número de destaque com rótulo e explicação curta. `lead` marca o número principal da página (borda cobre). */
export function Stat({ label, value, hint, lead = false, tone }: { label: string; value: React.ReactNode; hint?: React.ReactNode; lead?: boolean; tone?: 'positive' | 'negative' }) {
  return (
    <div className={cn('flex flex-col gap-1 rounded-xl border bg-ink-raised p-4', lead ? 'border-cobre/70' : 'border-ink-line')}>
      <dt className="text-xs font-semibold text-ink-muted">{label}</dt>
      <dd className={cn('font-mono text-xl whitespace-nowrap xl:text-2xl', lead && 'text-cobre', tone === 'positive' && 'text-turquesa', tone === 'negative' && 'text-[#e8988d]')}>{value}</dd>
      {hint && <p className="text-xs text-ink-muted">{hint}</p>}
    </div>
  )
}
