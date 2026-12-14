// Constantes da identidade Laplace (espelham src/styles/laplace.css).
// Paleta oficial da marca (Laplace/Leia-me.txt). Contrastes em docs/DESIGN-SYSTEM.md.

export const LAPLACE_COLORS = {
  marinho: '#0a1b2c', // base: fundo, navegação
  cobre: '#d8a171', // ação principal e marca
  cobreEscuro: '#965427', // texto cobre sobre fundo claro
  marfim: '#f6f4ef', // superfícies de leitura
  petroleo: '#195966', // ação secundária, links e confirmação sobre claro
  turquesa: '#90dad3', // destaque sobre o marinho
  ardosia: '#4b6272', // texto secundário
  divisoria: '#d4dfe1', // linhas e bordas
} as const

export const MOTION = {
  fast: '150ms cubic-bezier(0.17, 0.67, 0.83, 0.67)',
  standard: '300ms cubic-bezier(0.17, 0.67, 0.83, 0.67)',
  slow: '500ms cubic-bezier(0.17, 0.67, 0.83, 0.67)',
} as const

export const BREAKPOINTS = { mobile: 320, tablet: 768, desktop: 1024, wide: 1440 } as const
