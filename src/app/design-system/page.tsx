import type { Metadata } from 'next'
import { PageShell } from '@/components/layout/PageShell'
import { Button } from '@/components/ui/button'
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Alert } from '@/components/ui/alert'
import { Field } from '@/components/ui/label'
import { Input, Textarea, NativeSelect } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'

export const metadata: Metadata = { title: 'Sistema de design', robots: { index: false } }

const SWATCHES = [
  { name: 'Azul Corporativo', hex: '#1a2a4a', role: 'Base: fundo, navegação, barras laterais', fg: '#f5f1e8', ratio: '12,6:1 com marfim' },
  { name: 'Marfim', hex: '#f5f1e8', role: 'Superfícies de leitura e texto sobre azul', fg: '#111c33', ratio: '15,2:1 com azul profundo' },
  { name: 'Cobre', hex: '#b8860b', role: 'Ação principal, foco, destaque', fg: '#111c33', ratio: '5,2:1 com azul profundo' },
  { name: 'Turquesa', hex: '#17b4a8', role: 'Ação secundária, confirmação', fg: '#111c33', ratio: '6,2:1 com azul profundo' },
  { name: 'Cinza', hex: '#6b7280', role: 'Bordas e elementos gráficos', fg: '#ffffff', ratio: '4,8:1 com branco' },
]

const DERIVED = [
  { name: 'Cobre texto', hex: '#8a6408', use: 'Texto cobre sobre marfim', ratio: '4,8:1' },
  { name: 'Turquesa texto', hex: '#0b7068', use: 'Texto turquesa sobre marfim', ratio: '5,3:1' },
  { name: 'Cinza texto', hex: '#5a616d', use: 'Texto secundário sobre marfim', ratio: '5,5:1' },
  { name: 'Cobre claro', hex: '#d4a84a', use: 'Texto cobre pequeno sobre azul', ratio: '6,4:1' },
  { name: 'Azul profundo', hex: '#111c33', use: 'Texto sobre cobre e turquesa', ratio: '5,2:1 / 6,2:1' },
]

function Section({ title, children, note }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <div>
        <h2 className="text-2xl">{title}</h2>
        {note && <p className="mt-1 max-w-[68ch] text-sm text-ink-muted">{note}</p>}
      </div>
      {children}
    </section>
  )
}

export default function DesignSystemPage() {
  return (
    <PageShell
      title="Sistema de design"
      lead="Tokens e componentes base da Laplace, sobre shadcn/ui e Tailwind. Hierarquia 60/30/10: azul como base, marfim nas superfícies, cobre e turquesa nos destaques."
    >
      <div className="flex flex-col gap-14">
        <Section title="Cores" note="As quatro cores-base são obrigatórias. Os tons derivados existem só para texto, onde a cor-base não alcança 4,5:1.">
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {SWATCHES.map((s) => (
              <li key={s.hex} className="overflow-hidden rounded-xl border border-ink-line">
                <div className="flex h-24 items-end p-3 font-heading font-bold" style={{ background: s.hex, color: s.fg }}>
                  Aa
                </div>
                <div className="flex flex-col gap-1 bg-ink-raised p-3 text-sm">
                  <span className="font-bold">{s.name}</span>
                  <span className="font-mono text-xs text-ink-muted">{s.hex}</span>
                  <span className="text-xs text-ink-muted">{s.role}</span>
                  <span className="text-xs text-cobre-300">{s.ratio}</span>
                </div>
              </li>
            ))}
          </ul>
          <Card>
            <CardTitle className="text-lg">Tons derivados para contraste</CardTitle>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {DERIVED.map((d) => (
                <li key={d.hex} className="flex items-center gap-3">
                  <span className="size-10 shrink-0 rounded-md border" style={{ background: d.hex }} aria-hidden />
                  <span className="flex flex-col text-sm">
                    <span className="font-bold" style={{ color: d.hex === '#d4a84a' ? undefined : d.hex }}>
                      {d.name}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {d.hex} · {d.ratio}
                    </span>
                    <span className="text-xs text-muted-foreground">{d.use}</span>
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </Section>

        <Section title="Tipografia" note="Space Grotesk nos títulos, Manrope no texto e IBM Plex Mono em dados (códigos de reserva, valores, horários).">
          <Card className="gap-3">
            <p className="font-heading text-4xl font-bold">Seu projeto começa nesta bancada.</p>
            <p className="font-heading text-2xl font-bold">Diárias para modelagem, montagem e análise de sinais</p>
            <p className="max-w-[68ch]">
              Reserve uma estação por um dia, com os instrumentos que seu projeto exige. Se precisar de mais recursos, pague apenas a diferença.
            </p>
            <p className="font-mono text-sm">LAP-1042 · R$ 159,00 · 09h às 18h</p>
          </Card>
        </Section>

        <Section title="Botões" note="Primário cobre para a ação que avança. Secundário turquesa para a alternativa. Alvos de 44px (lei de Fitts).">
          <Card>
            <div className="flex flex-wrap items-center gap-3">
              <Button>Ver disponibilidade</Button>
              <Button variant="secondary">Comparar diárias</Button>
              <Button variant="outline">Voltar</Button>
              <Button variant="ghost">Detalhes</Button>
              <Button variant="destructive">Cancelar reserva</Button>
              <Button disabled>Indisponível</Button>
              <Button variant="link">Ver política</Button>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button size="sm">Pequeno</Button>
              <Button>Padrão</Button>
              <Button size="lg">Grande</Button>
            </div>
          </Card>
          <div className="flex flex-wrap gap-3">
            <Button>Primário sobre azul</Button>
            <Button variant="secondary">Secundário sobre azul</Button>
            <Button variant="outline-ink">Contorno sobre azul</Button>
            <Button variant="ghost-ink">Discreto sobre azul</Button>
          </div>
        </Section>

        <Section title="Estados" note="Todo estado tem ícone e rótulo: nenhuma informação depende só da cor.">
          <Card>
            <div className="flex flex-wrap gap-2">
              <Badge tone="success">Disponível</Badge>
              <Badge tone="warning">Aguardando pagamento</Badge>
              <Badge tone="info">Confirmada</Badge>
              <Badge tone="maintenance">Em manutenção</Badge>
              <Badge tone="danger">Ocupada</Badge>
              <Badge tone="neutral">Concluída</Badge>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <Alert tone="success" title="Pagamento aprovado">
                <p>A reserva LAP-1042 está confirmada.</p>
              </Alert>
              <Alert tone="warning" title="O bloqueio termina em 4 minutos">
                <p>Conclua o pagamento para manter a estação.</p>
              </Alert>
              <Alert tone="info" title="Sua seleção está guardada">
                <p>Depois de entrar, você volta para a revisão.</p>
              </Alert>
              <Alert tone="danger" title="Pagamento recusado">
                <p>Nada foi cobrado. Escolha outra forma de pagamento.</p>
              </Alert>
            </div>
          </Card>
        </Section>

        <Section title="Campos" note="Foco com anel cobre. Erros ligados ao campo por aria-describedby.">
          <Card>
            <div className="grid gap-5 md:grid-cols-2">
              <Field id="ds-nome" label="Nome do projeto" hint="Aparece na sua agenda.">
                <Input placeholder="Placa de aquisição v2" />
              </Field>
              <Field id="ds-email" label="E-mail" error="Informe um e-mail válido.">
                <Input type="email" defaultValue="ana@" />
              </Field>
              <Field id="ds-equip" label="Equipamento">
                <NativeSelect defaultValue="osciloscopio">
                  <option value="workstation">Workstation e monitor</option>
                  <option value="osciloscopio">Osciloscópio</option>
                </NativeSelect>
              </Field>
              <Field id="ds-obs" label="Observações">
                <Textarea placeholder="O que você pretende testar?" />
              </Field>
            </div>
            <label className="flex items-start gap-3 text-sm">
              <Checkbox defaultChecked />
              <span>Li e aceito a política de cancelamento v1-demo.</span>
            </label>
          </Card>
        </Section>

        <Section title="Abas" note="Sublinhado cobre que desliza em 300ms.">
          <Card>
            <Tabs defaultValue="bancada">
              <TabsList aria-label="Diárias">
                <TabsTrigger value="projeto">Projeto</TabsTrigger>
                <TabsTrigger value="bancada">Bancada</TabsTrigger>
                <TabsTrigger value="instrumentacao">Instrumentação</TabsTrigger>
              </TabsList>
              <TabsContent value="projeto">Workstation, monitor e softwares autorizados. R$ 69.</TabsContent>
              <TabsContent value="bancada">Tudo do Projeto, mais ferro de solda, fonte e multímetro. R$ 109.</TabsContent>
              <TabsContent value="instrumentacao">Tudo da Bancada, mais osciloscópio e microscópio. R$ 159.</TabsContent>
            </Tabs>
          </Card>
        </Section>

        <Section title="Cartões" note="Sólido para leitura. Vidro só para elementos flutuantes, como o resumo da reserva.">
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Bancada BC-01</CardTitle>
                <CardDescription>Estação completa para montagem e análise.</CardDescription>
              </CardHeader>
              <CardContent>
                <Badge tone="success">Disponível em 15 de dezembro</Badge>
              </CardContent>
              <CardFooter>
                <Button>Reservar</Button>
              </CardFooter>
            </Card>
            <Card blur>
              <CardHeader>
                <CardTitle>Resumo da reserva</CardTitle>
                <CardDescription>BC-01 · terça, 15 de dezembro</CardDescription>
              </CardHeader>
              <CardContent>
                <p className="font-mono text-2xl text-cobre-300">R$ 159,00</p>
              </CardContent>
            </Card>
          </div>
        </Section>

        <Section title="Carregamento" note="Esqueleto no formato final do conteúdo, no lugar de um indicador genérico.">
          <Card>
            <Skeleton className="h-6 w-1/3" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-11 w-40" />
          </Card>
        </Section>
      </div>
    </PageShell>
  )
}
