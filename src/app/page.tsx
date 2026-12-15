import Link from 'next/link'
import type { Impressao3D } from '@/server/catalog'
import { WorkstationSpec } from '@/components/WorkstationSpec'
import Image from 'next/image'
import { ArrowDownRight, Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { currentPrices } from '@/server/catalog'
import { loadSettings } from '@/server/config'
import { formatBRL } from '@/domain/money'
import { formatHours } from '@/domain/dates'
import { BENCH_KIT } from '@/domain/bench'
import { upgradeAdditional } from '@/domain/pricing'

export const dynamic = 'force-dynamic'

const STEPS = [
  ['Escolha o dia', 'Veja quais estações e instrumentos estão livres, já filtrando pelo que o seu projeto precisa.'],
  ['Bloqueie a vaga', 'A estação e os instrumentos ficam separados para você enquanto paga. Se desistir, tudo volta para a agenda.'],
  ['Pague com Pix ou cartão', 'A reserva só é confirmada quando o pagamento é aprovado. Você recebe código e recibo.'],
  ['Chegue e trabalhe', 'A recepção confere os equipamentos com você e libera a bancada no horário.'],
] as const

export default async function HomePage() {
  const [prices, settings] = await Promise.all([currentPrices(), loadSettings()])
  const p = Object.fromEntries(prices.plans.map((x) => [x.code, x.price])) as Record<'projeto' | 'bancada', number>
  const up1 = upgradeAdditional(p.bancada, p.projeto)

  return (
    <>
      <section className="relative overflow-hidden border-b border-ink-line">
        <div className="mx-auto grid max-w-[1320px] gap-10 px-4 pb-16 pt-12 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:items-center lg:pb-24 lg:pt-20">
          <div className="flex flex-col gap-6">
            <p className="font-mono text-sm text-turquesa">Laboratório de engenharia por diária · {formatHours(settings.opensAt, settings.closesAt)}</p>
            <h1 className="max-w-[14ch] text-5xl leading-[1.02] sm:text-6xl lg:text-7xl">Seu projeto começa nesta bancada.</h1>
            <p className="max-w-[52ch] text-lg text-ink-muted">
              Workstation, ferro de solda, fonte, multímetro, osciloscópio e microscópio, reservados para você por um dia inteiro.
              Pague só a diária que o trabalho pede e suba de plano no mesmo dia se precisar de mais.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button asChild size="lg"><Link href="/disponibilidade">Ver disponibilidade</Link></Button>
              <Button asChild size="lg" variant="outline-ink"><Link href="#diarias">Comparar diárias <ArrowDownRight aria-hidden /></Link></Button>
            </div>
          </div>
          <figure className="relative">
            <Image
              src="/img/bancada-conceito.png"
              alt="Ilustração conceitual de uma bancada de eletrônica com osciloscópio, ferro de solda e placa em montagem"
              width={1536}
              height={1024}
              priority
              sizes="(min-width: 1024px) 50vw, 100vw"
              className="rounded-2xl border border-ink-line"
            />
            <figcaption className="mt-2 text-xs text-ink-muted">Imagem conceitual. O espaço físico ainda não está em operação.</figcaption>
          </figure>
        </div>
        <svg className="signal-rule absolute inset-x-0 bottom-0 h-6 w-full" viewBox="0 0 1200 24" preserveAspectRatio="none" aria-hidden>
          <path d="M0 12 H420 L432 2 L444 22 L456 2 L468 22 L480 12 H1200" fill="none" stroke="#d8a171" strokeWidth="1.5" />
        </svg>
      </section>

      <section id="diarias" className="mx-auto max-w-[1320px] scroll-mt-20 px-4 py-16 sm:px-6">
        <div className="mb-8 flex max-w-[68ch] flex-col gap-2">
          <h2 className="text-3xl sm:text-4xl">Duas diárias: projetar ou executar</h2>
          <p className="text-ink-muted">Projeto para modelar e simular. Execução e Testes para construir, medir e consertar, numa bancada que já tem tudo. Preços da tabela {prices.label}.</p>
        </div>
        <ol className="grid gap-4 md:grid-cols-2">
          {prices.plans.map((plan, i) => (
            <li key={plan.code} className={`flex flex-col gap-4 rounded-2xl border p-6 ${i === 1 ? 'border-cobre bg-ink-raised' : 'border-ink-line'}`}>
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-2xl">{plan.name}</h3>
                <p className="font-mono text-3xl text-cobre">{formatBRL(plan.price, { whole: true })}</p>
              </div>
              <p className="text-ink-muted">{plan.purpose}</p>
              <ul className="flex flex-col gap-2 text-sm">
                {plan.includes.map((it) => (
                  <li key={it} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-turquesa" aria-hidden />{it}</li>
                ))}
              </ul>
              <Button asChild variant={i === 1 ? 'default' : 'outline-ink'} className="mt-auto">
                <Link href={`/disponibilidade?plano=${plan.code}`}>Ver datas para {plan.name}</Link>
              </Button>
            </li>
          ))}
        </ol>
        <div className="mt-8 rounded-2xl border border-ink-line p-6">
          <h3 className="text-xl">Subiu a exigência no meio do dia? Pague só a diferença.</h3>
          <p className="mt-2 text-ink-muted">
            Começou em Projeto por {formatBRL(p.projeto, { whole: true })} e o projeto ficou pronto para ir à bancada? Passe para Execução e Testes por mais {formatBRL(up1, { whole: true })}.
            No fim do dia, {formatBRL(p.projeto + up1, { whole: true })}, o mesmo preço de quem reservou a bancada desde cedo.
          </p>
        </div>
        <div className="mt-4 rounded-2xl border border-ink-line p-6">
          <h3 className="text-xl">O que tem em cada bancada</h3>
          <p className="mt-2 max-w-[68ch] text-ink-muted">Cada uma das três bancadas tem o próprio conjunto completo. Nada é dividido com a bancada ao lado, e os insumos de uso comum já estão no preço.</p>
          <div className="mt-5 grid gap-6 md:grid-cols-3">
            {([['Equipamentos', BENCH_KIT.equipamentos], ['Ferramentas e acessórios', BENCH_KIT.acessorios], ['Insumos inclusos', BENCH_KIT.insumos]] as const).map(([title, items]) => (
              <div key={title}>
                <h4 className="font-semibold">{title}</h4>
                <ul className="mt-2 flex flex-col gap-1.5 text-sm text-ink-muted">
                  {items.map((it) => <li key={it} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-turquesa" aria-hidden />{it}</li>)}
                </ul>
              </div>
            ))}
          </div>
          <p className="mt-4 text-sm text-ink-muted">Componentes específicos do seu projeto, como microcontroladores, sensores e módulos, você traz.</p>
        </div>
        {prices.vip && (
          <div className="mt-4 flex flex-col gap-4 rounded-2xl border border-cobre/60 bg-ink-raised p-6 md:flex-row md:items-center md:justify-between">
            <div className="max-w-[68ch]">
              <h3 className="text-xl">Vem toda semana? Assine o VIP.</h3>
              <p className="mt-2 text-ink-muted">
                {prices.vip['vip-mensal'].creditsPerCycle} diárias por mês já pagas, desconto no que passar disso e agenda aberta {prices.vip['vip-mensal'].horizonDays} dias à frente.
                VIP Mensal por {formatBRL(prices.vip['vip-mensal'].price, { whole: true })} ou VIP Anual por {formatBRL(prices.vip['vip-anual'].price, { whole: true })}, 12 meses pelo preço de {Math.round(prices.vip['vip-anual'].price / prices.vip['vip-mensal'].price)}.
              </p>
            </div>
            <Button asChild className="shrink-0"><Link href="/vip">Conhecer o VIP</Link></Button>
          </div>
        )}
        {prices.impressao3d && <Impressao3DBox t={prices.impressao3d} />}
        <div className="mt-4">
          <WorkstationSpec />
        </div>
      </section>

      <section className="border-t border-ink-line bg-ink-raised">
        <div className="mx-auto max-w-[1320px] px-4 py-16 sm:px-6">
          <h2 className="mb-8 text-3xl sm:text-4xl">Como funciona</h2>
          <ol className="grid gap-6 md:grid-cols-4">
            {STEPS.map(([t, d], i) => (
              <li key={t} className="flex flex-col gap-2">
                <span className="font-mono text-sm text-cobre">Passo {i + 1}</span>
                <h3 className="text-lg">{t}</h3>
                <p className="text-sm text-ink-muted">{d}</p>
              </li>
            ))}
          </ol>
          <div className="mt-10 flex flex-wrap items-center gap-4">
            <Button asChild size="lg"><Link href="/disponibilidade">Ver disponibilidade</Link></Button>
            <p className="text-sm text-ink-muted">Cancelamento com estorno integral até 24 horas antes da abertura do dia.</p>
          </div>
        </div>
      </section>
    </>
  )
}

function Impressao3DBox({ t }: { t: Impressao3D }) {
  // Exemplo fixo de 60 g e 1 hora de máquina, para quem nunca orçou uma impressão.
  const exemplo = t.preparo + 60 * t.porGrama + t.porHora
  return (
    <div className="mt-4 rounded-2xl border border-ink-line p-6">
      <h3 className="text-xl">Impressão 3D sob orçamento</h3>
      <p className="mt-2 text-ink-muted">
        Na {t.maquina}, em {t.materiais}. O orçamento soma preparo do arquivo ({formatBRL(t.preparo)}), material ({formatBRL(t.porGrama)} por grama) e
        tempo de máquina ({formatBRL(t.porHora)} por hora). Uma peça de 60 g impressa em 1 hora sai por {formatBRL(exemplo)}.
      </p>
    </div>
  )
}
