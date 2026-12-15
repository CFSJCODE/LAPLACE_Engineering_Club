import type { Cents } from './money'
import type { PlanCode } from './plans'
import { PLAN_CODES } from './plans'
import { addDays, daysBetween } from './dates'

/**
 * Parâmetros de custo do relatório financeiro. Os padrões vêm de docs/CUSTOS.md (dez/2026)
 * e podem ser trocados pela administração (settings/financeiro).
 */
export type FinanceParams = {
  /** Simples Nacional, Anexo III, primeira faixa. */
  taxRate: number
  /** Taxa do provedor de pagamento por método, sobre o valor recebido. */
  feeRate: { pix: number; cartao: number }
  /** Energia, consumíveis e desgaste por diária vendida, conforme o plano final da reserva. */
  variableCost: Record<PlanCode, Cents>
  /** Custos fixos do mês (aluguel, equipe, depreciação…), rateados pelos dias do período. */
  fixedMonthly: Cents
}

export const DEFAULT_FINANCE_PARAMS: FinanceParams = {
  taxRate: 0.06,
  feeRate: { pix: 0.0099, cartao: 0.0498 },
  variableCost: { projeto: 530, bancada: 1555, instrumentacao: 2166 },
  fixedMonthly: 1_807_359,
}

/** Dias usados para ratear o custo fixo mensal (média do calendário). */
export const DAYS_PER_MONTH = 30.4375

export type ReportCharge = {
  amount: Cents
  method: 'pix' | 'cartao'
  /** Assinatura VIP entra como parcela mensal (receita reconhecida no mês do ciclo). */
  purpose: 'diaria' | 'upgrade' | 'assinatura'
  /** Cobrança paga e mantida (paga ou com estorno ainda pendente). */
  paid: boolean
  refunded: boolean
  /** A reserva foi vendida (confirmada, em uso ou concluída). */
  sold: boolean
  bookingId: string
  plan: PlanCode | null
  businessDate: string
}

/** Diária coberta por crédito VIP: sem cobrança própria, mas com custo variável. */
export type CreditDay = { bookingId: string; plan: PlanCode; businessDate: string }

export type FinanceReport = {
  days: number
  receitaBruta: Cents
  impostos: Cents
  taxas: Cents
  receitaLiquida: Cents
  custoVariavel: Cents
  margemContribuicao: Cents
  custoFixo: Cents
  resultado: Cents
  /** Resultado ÷ receita bruta; null sem receita. */
  margem: number | null
  diarias: number
  ticketMedio: Cents | null
  upgrades: Cents
  /** Parcelas mensais das assinaturas VIP reconhecidas no período. */
  assinaturas: Cents
  estornado: Cents
  porPlano: { plan: PlanCode; diarias: number; receita: Cents; custoVariavel: Cents; margem: Cents }[]
  porMetodo: { method: 'pix' | 'cartao'; receita: Cents; taxas: Cents }[]
  serie: { date: string; receita: Cents; diarias: number }[]
}

const round = (v: number) => Math.round(v)

/**
 * Relatório por competência (data de uso): conta só cobranças pagas de reservas vendidas.
 * Impostos e taxas incidem sobre cada cobrança; o custo variável, uma vez por diária vendida.
 */
export function computeFinanceReport(charges: readonly ReportCharge[], from: string, to: string, p: FinanceParams = DEFAULT_FINANCE_PARAMS, creditDays: readonly CreditDay[] = []): FinanceReport {
  const days = daysBetween(from, to) + 1
  const sold = charges.filter((c) => c.paid && c.sold)
  const serie = new Map<string, { receita: Cents; diarias: Set<string> }>()
  for (let d = from; d <= to; d = addDays(d, 1)) serie.set(d, { receita: 0, diarias: new Set() })

  const porPlano = new Map(PLAN_CODES.map((plan) => [plan, { diarias: new Set<string>(), receita: 0 }]))
  const porMetodo = { pix: { receita: 0, taxas: 0 }, cartao: { receita: 0, taxas: 0 } }
  let receitaBruta = 0
  let taxas = 0
  let upgrades = 0
  let assinaturas = 0
  const bookings = new Map<string, PlanCode>()

  for (const c of sold) {
    receitaBruta += c.amount
    const fee = round(c.amount * p.feeRate[c.method])
    taxas += fee
    porMetodo[c.method].receita += c.amount
    porMetodo[c.method].taxas += fee
    if (c.purpose === 'assinatura' || !c.plan) {
      assinaturas += c.amount
      const day = serie.get(c.businessDate)
      if (day) day.receita += c.amount
      continue
    }
    if (c.purpose === 'upgrade') upgrades += c.amount
    bookings.set(c.bookingId, c.plan)
    const plan = porPlano.get(c.plan)!
    plan.receita += c.amount
    plan.diarias.add(c.bookingId)
    const day = serie.get(c.businessDate)
    if (day) {
      day.receita += c.amount
      day.diarias.add(c.bookingId)
    }
  }

  for (const d of creditDays) {
    if (d.businessDate < from || d.businessDate > to || bookings.has(d.bookingId)) continue
    bookings.set(d.bookingId, d.plan)
    porPlano.get(d.plan)!.diarias.add(d.bookingId)
    serie.get(d.businessDate)?.diarias.add(d.bookingId)
  }

  const impostos = round(receitaBruta * p.taxRate)
  const custoVariavel = [...bookings.values()].reduce((s, plan) => s + p.variableCost[plan], 0)
  const receitaLiquida = receitaBruta - impostos - taxas
  const margemContribuicao = receitaLiquida - custoVariavel
  const custoFixo = round((p.fixedMonthly * days) / DAYS_PER_MONTH)
  const resultado = margemContribuicao - custoFixo

  return {
    days,
    receitaBruta,
    impostos,
    taxas,
    receitaLiquida,
    custoVariavel,
    margemContribuicao,
    custoFixo,
    resultado,
    margem: receitaBruta > 0 ? resultado / receitaBruta : null,
    diarias: bookings.size,
    ticketMedio: bookings.size > 0 ? round(receitaBruta / bookings.size) : null,
    upgrades,
    assinaturas,
    estornado: charges.filter((c) => c.refunded).reduce((s, c) => s + c.amount, 0),
    porPlano: PLAN_CODES.map((plan) => {
      const v = porPlano.get(plan)!
      const cv = v.diarias.size * p.variableCost[plan]
      const ded = round(v.receita * p.taxRate) + sold.filter((c) => c.plan === plan).reduce((s, c) => s + round(c.amount * p.feeRate[c.method]), 0)
      return { plan, diarias: v.diarias.size, receita: v.receita, custoVariavel: cv, margem: v.receita - ded - cv }
    }),
    porMetodo: (['pix', 'cartao'] as const).map((method) => ({ method, ...porMetodo[method] })),
    serie: [...serie.entries()].map(([date, v]) => ({ date, receita: v.receita, diarias: v.diarias.size })),
  }
}
