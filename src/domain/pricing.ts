import { type Cents, assertCents, sum } from './money'
import { type PlanCode, PLAN_TIER, PLAN_LABEL } from './plans'

export type PriceTable = Readonly<Record<PlanCode, Cents>>

/**
 * Adicional de um upgrade: max(0, preço de destino − créditos de diária já reconhecidos na visita).
 * Componentes e fabricação nunca entram como crédito.
 */
export function upgradeAdditional(targetPlanPrice: Cents, recognizedDailyCredits: Cents): Cents {
  assertCents(targetPlanPrice, 'preço de destino')
  assertCents(recognizedDailyCredits, 'créditos')
  if (recognizedDailyCredits < 0) throw new RangeError('créditos não podem ser negativos')
  return Math.max(0, targetPlanPrice - recognizedDailyCredits)
}

export function assertUpgradePath(from: PlanCode, to: PlanCode): void {
  if (PLAN_TIER[to] <= PLAN_TIER[from]) {
    throw new RangeError(`Upgrade precisa subir de nível (${PLAN_LABEL[from]} → ${PLAN_LABEL[to]})`)
  }
}

export type StatementLine = {
  kind: 'diaria' | 'upgrade' | 'componentes' | 'fabricacao'
  label: string
  amount: Cents
}

export type VisitStatement = {
  lines: StatementLine[]
  dailySubtotal: Cents
  extrasSubtotal: Cents
  total: Cents
}

/**
 * Extrato de uma visita: diária original, upgrades sucessivos (cada um cobra só a diferença)
 * e consumos. A soma das linhas de diária é sempre o preço do plano final.
 */
export function buildVisitStatement(input: {
  prices: PriceTable
  originalPlan: PlanCode
  upgrades: readonly PlanCode[]
  extras?: readonly { kind: 'componentes' | 'fabricacao'; label: string; amount: Cents }[]
}): VisitStatement {
  const lines: StatementLine[] = [
    { kind: 'diaria', label: `Diária ${PLAN_LABEL[input.originalPlan]}`, amount: input.prices[input.originalPlan] },
  ]
  let current = input.originalPlan
  let credits = input.prices[input.originalPlan]
  for (const next of input.upgrades) {
    assertUpgradePath(current, next)
    const add = upgradeAdditional(input.prices[next], credits)
    lines.push({ kind: 'upgrade', label: `${PLAN_LABEL[current]} para ${PLAN_LABEL[next]}`, amount: add })
    credits += add
    current = next
  }
  const dailySubtotal = sum(lines.map((l) => l.amount))
  const extras = (input.extras ?? []).map((e) => ({ ...e, amount: assertCents(e.amount) }))
  lines.push(...extras)
  const extrasSubtotal = sum(extras.map((e) => e.amount))
  return { lines, dailySubtotal, extrasSubtotal, total: dailySubtotal + extrasSubtotal }
}

/** Saldo de um cenário financeiro: total menos o que já foi recebido. */
export function outstandingBalance(total: Cents, paid: Cents): Cents {
  assertCents(total)
  assertCents(paid)
  return total - paid
}

/** Preço com acréscimo percentual sobre custo de reposição (componentes), arredondado ao centavo. */
export function markupPrice(replacementCost: Cents, markupPercent: number): Cents {
  assertCents(replacementCost)
  if (!Number.isFinite(markupPercent) || markupPercent < 0) throw new RangeError('acréscimo inválido')
  return Math.round(replacementCost * (1 + markupPercent / 100))
}
