import type { Metadata } from 'next'
import Link from 'next/link'
import { CalendarPlus } from 'lucide-react'
import { PageShell } from '@/components/layout/PageShell'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { requireUser } from '@/server/session'
import { listMyBookings, type BookingSummary } from '@/server/bookings'
import { loadSettings, nowMs } from '@/server/config'
import { businessToday, formatBusinessDate } from '@/domain/dates'
import { formatBRL } from '@/domain/money'
import { PLAN_LABEL } from '@/domain/plans'
import { BOOKING_LABEL, BOOKING_TONE } from '@/domain/states'

export const metadata: Metadata = { title: 'Minhas reservas' }
export const dynamic = 'force-dynamic'

type Props = { searchParams: Promise<{ verificado?: string }> }

export default async function MinhasReservasPage({ searchParams }: Props) {
  const sp = await searchParams
  const user = await requireUser('/minhas-reservas')
  const [list, settings] = await Promise.all([listMyBookings(user), loadSettings()])
  const today = businessToday(new Date(nowMs()), settings)
  const upcoming = list.filter((b) => b.date >= today && ['aguardando_pagamento', 'confirmada', 'em_uso'].includes(b.status)).reverse()
  const past = list.filter((b) => !upcoming.includes(b))

  return (
    <PageShell
      title="Minhas reservas"
      lead={`Olá, ${user.fullName.split(' ')[0]}. Aqui ficam suas diárias, pagamentos e recibos.`}
      actions={<Button asChild><Link href="/disponibilidade"><CalendarPlus aria-hidden /> Nova reserva</Link></Button>}
    >
      <div className="flex flex-col gap-8">
        {sp.verificado === '1' && <Alert tone="success" title="E-mail confirmado"><p>Agora você pode bloquear estações.</p></Alert>}
        {!user.emailVerified && (
          <Alert tone="info" title="Confirme seu e-mail">
            <p>Você precisa confirmar o e-mail antes de bloquear uma estação. <Link className="font-semibold text-turquesa underline underline-offset-4" href="/verificar-email">Reenviar link</Link></p>
          </Alert>
        )}
        {list.length === 0 ? (
          <Card className="items-start">
            <h2 className="text-xl">Nenhuma reserva ainda</h2>
            <p className="text-sm text-muted-foreground">Escolha uma data e uma estação. O bloqueio segura a vaga por alguns minutos enquanto você paga.</p>
            <Button asChild><Link href="/disponibilidade">Ver disponibilidade</Link></Button>
          </Card>
        ) : (
          <>
            <Section title="Próximas" items={upcoming} empty="Nenhuma reserva futura." />
            {past.length > 0 && <Section title="Histórico" items={past} empty="" />}
          </>
        )}
      </div>
    </PageShell>
  )
}

function Section({ title, items, empty }: { title: string; items: BookingSummary[]; empty: string }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-2xl">{title}</h2>
      {items.length === 0 ? (
        <p className="text-ink-muted">{empty}</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {items.map((b) => (
            <li key={b.id}>
              <Link href={`/reservas/${b.id}`} className="block rounded-xl focus-visible:outline-3 focus-visible:outline-turquesa">
                <Card className="gap-3 transition-transform duration-150 hover:-translate-y-0.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-sm text-ink-muted">{b.code}</span>
                    <Badge tone={BOOKING_TONE[b.status]}>{BOOKING_LABEL[b.status]}</Badge>
                  </div>
                  <p className="text-lg font-bold">{formatBusinessDate(b.date)}</p>
                  <p className="text-sm">
                    {b.stationCode} · {PLAN_LABEL[b.plan]} · <span className="font-mono">{formatBRL(b.amount)}</span>
                  </p>
                  {b.maintenanceAlert && <Badge tone="maintenance">Aviso de manutenção</Badge>}
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
