import { PanelNav } from '@/components/layout/PanelNav'
import { currentUser } from '@/server/session'

/**
 * Casca do painel interno: navegação lateral por papel e o conteúdo ao lado.
 * Cada página continua conferindo o papel no servidor; esta casca só organiza.
 */
export default async function PainelLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser()
  if (!user || user.role === 'cliente') return <>{children}</>
  return (
    <div className="mx-auto grid w-full max-w-[1440px] grid-cols-[minmax(0,1fr)] gap-2 px-4 pt-6 sm:px-6 lg:grid-cols-[232px_minmax(0,1fr)] lg:gap-8 lg:pt-10">
      <aside className="min-w-0 border-b border-ink-line pb-3 lg:border-b-0 lg:border-r lg:pb-0 lg:pr-4">
        <PanelNav role={user.role} />
      </aside>
      <div className="min-w-0 [&>div]:px-0 [&>div]:pt-4 lg:[&>div]:pt-0">{children}</div>
    </div>
  )
}
