// Dinheiro sempre em centavos inteiros. Formatação BRL só na borda (UI e documentos).

export type Cents = number

export function assertCents(value: number, label = 'valor'): Cents {
  if (!Number.isSafeInteger(value)) throw new RangeError(`${label} deve ser inteiro em centavos`)
  return value
}

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const brlWhole = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })

/** R$ 1.234,56 (com espaço não separável normalizado para espaço comum). */
export function formatBRL(cents: Cents, opts: { whole?: boolean } = {}): string {
  assertCents(cents)
  const f = opts.whole && cents % 100 === 0 ? brlWhole : brl
  return f.format(cents / 100).replace(/ /g, ' ')
}

export function reais(value: number): Cents {
  return assertCents(Math.round(value * 100))
}

export function sum(values: readonly Cents[]): Cents {
  return values.reduce((acc, v) => acc + assertCents(v), 0)
}
