import { type Cents, assertCents } from './money'
import { type PlanCode, PLAN_TIER } from './plans'

/**
 * Assinatura VIP: diárias inclusas por ciclo mensal, desconto nas diárias além delas
 * e agenda aberta por mais tempo. Os valores ficam na tabela de preços vigente (versionados).
 */
export const VIP_CODES = ['vip-mensal', 'vip-anual'] as const
export type VipCode = (typeof VIP_CODES)[number]

export type VipTerms = {
  name: string
  /** Valor cobrado na contratação, em centavos. */
  price: Cents
  /** Duração da assinatura em meses. */
  months: number
  /** Diárias inclusas em cada ciclo mensal (não acumulam). */
  creditsPerCycle: number
  /** Plano mais alto que um crédito cobre por inteiro. Acima dele, paga-se a diferença. */
  creditPlan: PlanCode
  /** Desconto nas diárias pagas e na diferença de plano, de 0 a 1. */
  discount: number
  /** Antecedência máxima para reservar enquanto a assinatura vale. */
  horizonDays: number
}

export type VipTable = Readonly<Record<VipCode, VipTerms>>

export function isVipCode(v: unknown): v is VipCode {
  return typeof v === 'string' && (VIP_CODES as readonly string[]).includes(v)
}

/** Data ISO somada de meses, presa ao fim do mês (31/01 + 1 mês = 28/02 ou 29/02). */
export function addMonths(isoDate: string, months: number): string {
  const [y, m, d] = isoDate.split('-').map(Number) as [number, number, number]
  const total = y * 12 + (m - 1) + months
  const ny = Math.floor(total / 12)
  const nm = (total % 12) + 1
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate()
  return `${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`
}

/** Ciclo (0, 1, 2…) em que a data cai, contado a partir do início da assinatura. */
export function vipCycle(startDate: string, date: string): number {
  let n = 0
  while (addMonths(startDate, n + 1) <= date) n++
  return n
}

/** A assinatura cobre datas de startDate (inclusive) até endDate (exclusive). */
export function vipEndDate(startDate: string, months: number): string {
  return addMonths(startDate, months)
}

export type VipQuote = {
  /** Valor a pagar pela diária. Zero quando o crédito cobre tudo. */
  amount: Cents
  /** Usa um dos créditos do ciclo. */
  usesCredit: boolean
  /** Valor de tabela que o crédito representa (conta como já pago em upgrades). */
  creditValue: Cents
  /** Desconto aplicado, em centavos, para mostrar ao cliente. */
  discountAmount: Cents
}

/**
 * Preço de uma diária para quem é VIP.
 * Com crédito livre, o crédito cobre até o plano do crédito; acima dele, paga-se a diferença com desconto.
 * Sem crédito, paga-se a diária com desconto.
 */
export function vipQuote(prices: Readonly<Record<PlanCode, Cents>>, plan: PlanCode, terms: VipTerms, creditsLeft: number): VipQuote {
  const table = assertCents(prices[plan], 'preço do plano')
  const disc = (v: Cents) => Math.round(v * (1 - terms.discount))
  if (creditsLeft > 0) {
    const covered = PLAN_TIER[plan] <= PLAN_TIER[terms.creditPlan] ? table : prices[terms.creditPlan]
    const rest = table - covered
    const amount = disc(rest)
    return { amount, usesCredit: true, creditValue: covered, discountAmount: rest - amount }
  }
  const amount = disc(table)
  return { amount, usesCredit: false, creditValue: 0, discountAmount: table - amount }
}

/** Custo efetivo de cada diária inclusa, se todos os créditos forem usados. */
export function effectiveDailyPrice(terms: VipTerms): Cents {
  return Math.round(terms.price / (terms.months * terms.creditsPerCycle))
}
