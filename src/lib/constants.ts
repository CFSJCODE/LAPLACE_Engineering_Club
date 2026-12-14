// Constantes da identidade Laplace (espelham src/styles/laplace.css).

export const LAPLACE_COLORS = {
  primary: '#1a2a4a', // Azul Corporativo
  accent: '#b8860b', // Cobre
  secondary: '#17b4a8', // Turquesa
  neutral: '#f5f1e8', // Marfim
  gray: '#6b7280', // Cinza
} as const

/** Tons derivados usados apenas para atingir contraste WCAG 4,5:1 em texto. */
export const LAPLACE_ACCESSIBLE = {
  azulProfundo: '#111c33',
  cobreTexto: '#8a6408',
  cobreClaro: '#d4a84a',
  turquesaTexto: '#0b7068',
  cinzaTexto: '#5a616d',
  cinzaClaro: '#9aa3b2',
} as const

export const MOTION = {
  fast: '150ms cubic-bezier(0.17, 0.67, 0.83, 0.67)',
  standard: '300ms cubic-bezier(0.17, 0.67, 0.83, 0.67)',
  slow: '500ms cubic-bezier(0.17, 0.67, 0.83, 0.67)',
} as const

export const BREAKPOINTS = { mobile: 320, tablet: 768, desktop: 1024, wide: 1440 } as const
