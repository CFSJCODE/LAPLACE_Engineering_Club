import type { Metadata } from 'next'
import { PageShell } from '@/components/layout/PageShell'
import { requireRole } from '@/server/session'
import { Scanner } from './Scanner'

export const metadata: Metadata = { title: 'Entrada por QR code' }
export const dynamic = 'force-dynamic'

export default async function EntradaPage() {
  await requireRole('/operacao/entrada', ['operacao'])
  return (
    <PageShell title="Entrada por QR code" lead="Leia o passe do cliente. O sistema confere a data, o pagamento e os equipamentos, e a entrada é registrada num passo só.">
      <div className="max-w-md">
        <Scanner />
      </div>
    </PageShell>
  )
}
