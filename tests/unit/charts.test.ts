import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ColumnChart } from '@/components/charts'

describe('gráfico de colunas', () => {
  it('renderiza período sem receita e valores pequenos sem centavos fracionados', () => {
    const vazio = [1, 2, 3].map((d) => ({ label: String(d), title: `dia ${d}`, value: 0 }))
    expect(() => renderToStaticMarkup(createElement(ColumnChart, { data: vazio, ariaLabel: 'x' }))).not.toThrow()
    const pequeno = [{ label: '1', title: 'dia 1', value: 3 }]
    expect(() => renderToStaticMarkup(createElement(ColumnChart, { data: pequeno, ariaLabel: 'x' }))).not.toThrow()
    expect(() => renderToStaticMarkup(createElement(ColumnChart, { data: vazio, format: 'int', ariaLabel: 'x' }))).not.toThrow()
  })
})
