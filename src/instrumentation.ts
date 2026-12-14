// Varredura periódica de bloqueios vencidos enquanto o servidor Node está de pé.
// Em hospedagem sem processo contínuo (Vercel), a mesma função roda antes de cada leitura e
// pode ser agendada por Vercel Schedules; a disponibilidade já ignora travas vencidas de todo modo.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  // Na Vercel não há processo contínuo e as credenciais vêm de cada requisição: a varredura roda nas leituras.
  if (process.env.VERCEL) return
  const g = globalThis as typeof globalThis & { __laplaceSweeper?: NodeJS.Timeout }
  if (g.__laplaceSweeper) return
  const { releaseExpiredHolds } = await import('./server/sweeper')
  g.__laplaceSweeper = setInterval(() => {
    releaseExpiredHolds().catch((err) => console.error('[varredura]', err instanceof Error ? err.message : err))
  }, 60_000)
  g.__laplaceSweeper.unref?.()
}
