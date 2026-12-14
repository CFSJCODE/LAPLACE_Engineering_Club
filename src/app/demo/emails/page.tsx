import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Mail } from 'lucide-react'
import { PageShell } from '@/components/layout/PageShell'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { isLocalDemo } from '@/server/config'
import { listDemoMailbox } from '@/server/mail'

export const metadata: Metadata = { title: 'Caixa de saída simulada', robots: { index: false } }

type Props = { searchParams: Promise<{ para?: string }> }

const dt = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' })

export default async function DemoEmailsPage({ searchParams }: Props) {
  if (!isLocalDemo()) notFound()
  const { para } = await searchParams
  const mails = await listDemoMailbox(para)
  return (
    <PageShell
      title="Caixa de saída simulada"
      lead="Só existe no ambiente de demonstração. Aqui aparecem os e-mails de confirmação e de redefinição de senha que o sistema enviaria."
      width="narrow"
    >
      <form className="mb-6 flex flex-wrap items-end gap-3" role="search">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Label htmlFor="para" className="text-ink-foreground">
            Filtrar por destinatário
          </Label>
          <Input id="para" name="para" type="email" defaultValue={para ?? ''} placeholder="nome@exemplo.com" />
        </div>
        <Button type="submit" variant="secondary">
          Filtrar
        </Button>
      </form>
      {mails.length === 0 ? (
        <Card className="items-start">
          <Mail className="size-6 text-ink-muted" aria-hidden />
          <p className="font-semibold">Nenhuma mensagem {para ? `para ${para}` : 'ainda'}.</p>
          <p className="text-sm text-muted-foreground">Crie uma conta ou peça a redefinição de senha para ver a mensagem aqui.</p>
        </Card>
      ) : (
        <ol className="flex flex-col gap-4">
          {mails.map((m) => (
            <li key={m.id}>
              <Card className="gap-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm text-muted-foreground">
                  <span className="font-mono">para {m.to}</span>
                  <time dateTime={m.createdAt}>{dt.format(new Date(m.createdAt))}</time>
                </div>
                <h2 className="text-lg">{m.subject}</h2>
                <p className="text-sm">{m.body}</p>
                {m.actionUrl && (
                  <Button asChild className="w-fit">
                    <a href={m.actionUrl.replace(/^https?:\/\/[^/]+/, '')}>Abrir link do e-mail</a>
                  </Button>
                )}
              </Card>
            </li>
          ))}
        </ol>
      )}
    </PageShell>
  )
}
