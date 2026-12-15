'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Pause, Play } from 'lucide-react'
import { Button } from '@/components/ui/button'

const fmt = (ms: number, seconds = true) =>
  new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', second: seconds ? '2-digit' : undefined }).format(ms)

/** Relógio do laboratório e atualização automática das leituras a cada 15 s (pode ser pausada). */
export function LiveClock({ renderedAt }: { renderedAt: number }) {
  const router = useRouter()
  const [now, setNow] = useState(renderedAt)
  const [paused, setPaused] = useState(false)
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(tick)
  }, [])
  useEffect(() => {
    if (paused) return
    const refresh = setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh()
    }, 15_000)
    return () => clearInterval(refresh)
  }, [paused, router])
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="text-sm text-ink-muted">
        Agora <time className="font-mono text-base text-ink-foreground" suppressHydrationWarning>{fmt(now)}</time>
        <span className="ml-2" suppressHydrationWarning>· leituras de {fmt(renderedAt)}</span>
      </p>
      <Button type="button" size="sm" variant="outline-ink" onClick={() => setPaused((p) => !p)} aria-pressed={paused}>
        {paused ? <Play aria-hidden /> : <Pause aria-hidden />}
        {paused ? 'Retomar atualização' : 'Pausar atualização'}
      </Button>
    </div>
  )
}
