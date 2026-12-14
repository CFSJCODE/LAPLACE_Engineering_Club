// Máquinas de estado separadas para reserva, cobrança e visita.
// Espelha a tabela allowed_transitions do banco (que é a defesa final).

export const BOOKING_STATUS = ['aguardando_pagamento', 'confirmada', 'em_uso', 'concluida', 'expirada', 'cancelada'] as const
export type BookingStatus = (typeof BOOKING_STATUS)[number]

export const CHARGE_STATUS = ['pendente', 'paga', 'recusada', 'expirada', 'em_conciliacao', 'estorno_pendente', 'estornada'] as const
export type ChargeStatus = (typeof CHARGE_STATUS)[number]

export const VISIT_STATUS = ['agendada', 'em_andamento', 'encerrada', 'nao_realizada'] as const
export type VisitStatus = (typeof VISIT_STATUS)[number]

const bookingT: Record<BookingStatus, readonly BookingStatus[]> = {
  aguardando_pagamento: ['confirmada', 'expirada', 'cancelada'],
  confirmada: ['em_uso', 'cancelada'],
  em_uso: ['concluida'],
  concluida: [],
  expirada: [],
  cancelada: [],
}

const chargeT: Record<ChargeStatus, readonly ChargeStatus[]> = {
  pendente: ['paga', 'recusada', 'expirada', 'em_conciliacao'],
  paga: ['estorno_pendente'],
  recusada: ['em_conciliacao'],
  expirada: ['em_conciliacao'],
  em_conciliacao: ['estorno_pendente'],
  estorno_pendente: ['estornada'],
  estornada: [],
}

const visitT: Record<VisitStatus, readonly VisitStatus[]> = {
  agendada: ['em_andamento', 'nao_realizada'],
  em_andamento: ['encerrada'],
  encerrada: [],
  nao_realizada: [],
}

export const TRANSITIONS = { reserva: bookingT, cobranca: chargeT, visita: visitT } as const

export function canTransition<M extends keyof typeof TRANSITIONS>(
  machine: M,
  from: keyof (typeof TRANSITIONS)[M],
  to: keyof (typeof TRANSITIONS)[M],
): boolean {
  const table = TRANSITIONS[machine] as Record<string, readonly string[]>
  return table[from as string]?.includes(to as string) ?? false
}

/** Rótulos textuais: a situação nunca depende só de cor. */
export const BOOKING_LABEL: Record<BookingStatus, string> = {
  aguardando_pagamento: 'Aguardando pagamento',
  confirmada: 'Confirmada',
  em_uso: 'Em uso',
  concluida: 'Concluída',
  expirada: 'Expirada',
  cancelada: 'Cancelada',
}

export const CHARGE_LABEL: Record<ChargeStatus, string> = {
  pendente: 'Pendente',
  paga: 'Paga',
  recusada: 'Recusada',
  expirada: 'Expirada',
  em_conciliacao: 'Em conciliação',
  estorno_pendente: 'Estorno pendente',
  estornada: 'Estornada',
}

export const VISIT_LABEL: Record<VisitStatus, string> = {
  agendada: 'Agendada',
  em_andamento: 'Em andamento',
  encerrada: 'Encerrada',
  nao_realizada: 'Não realizada',
}

/** Tom visual de cada situação (sempre acompanhado do rótulo). */
export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger'
export const BOOKING_TONE: Record<BookingStatus, Tone> = {
  aguardando_pagamento: 'warning',
  confirmada: 'success',
  em_uso: 'info',
  concluida: 'neutral',
  expirada: 'neutral',
  cancelada: 'danger',
}
export const CHARGE_TONE: Record<ChargeStatus, Tone> = {
  pendente: 'warning',
  paga: 'success',
  recusada: 'danger',
  expirada: 'neutral',
  em_conciliacao: 'warning',
  estorno_pendente: 'warning',
  estornada: 'neutral',
}
