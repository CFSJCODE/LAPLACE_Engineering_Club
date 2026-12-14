import type { Metadata, Viewport } from 'next'
import { Space_Grotesk, Manrope, IBM_Plex_Mono } from 'next/font/google'
import './globals.css'
import { SiteHeader } from '@/components/layout/SiteHeader'
import { SiteFooter } from '@/components/layout/SiteFooter'
import { currentUser } from '@/server/session'
import { isDemoMode, isLocalDemo } from '@/server/config'

const space = Space_Grotesk({ subsets: ['latin'], weight: ['500', '700'], variable: '--ff-space', display: 'swap' })
const manrope = Manrope({ subsets: ['latin'], weight: ['500', '600', '700', '800'], variable: '--ff-manrope', display: 'swap' })
const plex = IBM_Plex_Mono({ subsets: ['latin'], weight: ['500'], variable: '--ff-plex', display: 'swap' })

export const metadata: Metadata = {
  title: { default: 'Laplace Engineering Club · Laboratório de engenharia por diária', template: '%s · Laplace' },
  description:
    'Laboratório compartilhado de elétrica e eletrônica. Reserve uma estação por um dia, com os instrumentos que seu projeto exige.',
  icons: { icon: '/brand/Laplace-Simbolo-Cobre.svg' },
}

export const viewport: Viewport = { themeColor: '#0a1b2c' }

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser()
  return (
    <html lang="pt-BR" className={`${space.variable} ${manrope.variable} ${plex.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <a href="#conteudo" className="skip-link">
          Pular para o conteúdo
        </a>
        {isDemoMode() && (
          <div role="note" className="bg-cobre text-marinho">
            <p className="mx-auto max-w-[1200px] px-4 py-1.5 text-xs font-semibold sm:px-6">
              {isLocalDemo() ? 'Ambiente de demonstração com dados sintéticos. Pagamentos e e-mails são simulados e nenhum valor é cobrado.' : 'Ambiente de demonstração: o espaço ainda não está em operação. Pagamentos são simulados e nenhum valor é cobrado.'}
            </p>
          </div>
        )}
        <SiteHeader user={user ? { name: user.fullName, role: user.role } : null} />
        <main id="conteudo" className="flex-1">
          {children}
        </main>
        <SiteFooter />
      </body>
    </html>
  )
}
