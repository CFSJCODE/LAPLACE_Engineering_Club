import type { PlanCode } from '@/domain/plans'
import type { BookingStatus, ChargeStatus, VisitStatus } from '@/domain/states'

export type BookingResource = { code: string; name: string; type: string; status: 'bloqueada' | 'ativa' | 'liberada'; upgradeId: string | null }

export type BookingDoc = {
  id: string
  code: string
  customerId: string
  customerName: string
  customerEmail: string
  stationCode: string
  stationName: string
  stationMaxTier: number
  date: string
  plan: PlanCode
  originalPlan: PlanCode
  priceVersionId: string
  priceVersionLabel: string
  baseAmount: number
  /** Assinatura VIP que deu desconto ou crédito a esta diária. */
  vipMembershipId?: string | null
  /** Ciclo mensal da assinatura em que a diária caiu. */
  vipCycle?: number | null
  /** Valor de tabela coberto por um crédito VIP (conta como já pago em upgrades). */
  vipCreditValue?: number
  status: BookingStatus
  holdExpiresAt: number
  createdAt: number
  updatedAt: number
  confirmedAt: number | null
  cancelledAt: number | null
  cancelReason: string | null
  maintenanceAlert: boolean
  policy: { id: string; version: string; summary: string; fullRefundHoursBefore: number }
  policyAcceptedAt: number
  requestKey: string | null
  resources: BookingResource[]
  visit: {
    status: VisitStatus
    equipmentCheckedAt: number | null
    equipmentCheckedBy: string | null
    checkedInAt: number | null
    checkedInBy: string | null
    checkedOutAt: number | null
    checkedOutBy: string | null
    notes: string | null
  } | null
}

export type ChargeDoc = {
  id: string
  /** Vazio em cobranças de assinatura. */
  bookingId: string
  bookingCode: string
  customerId: string
  customerName: string
  businessDate: string
  upgradeId: string | null
  purpose: 'diaria' | 'upgrade' | 'assinatura'
  membershipId?: string | null
  method: 'pix' | 'cartao'
  amount: number
  currency: 'BRL'
  provider: string
  idempotencyKey: string
  status: ChargeStatus
  createdAt: number
  updatedAt: number
  paidAt: number | null
  expiresAt: number
}

export type UpgradeDoc = {
  id: string
  bookingId: string
  fromPlan: PlanCode
  toPlan: PlanCode
  targetAmount: number
  credit: number
  additional: number
  status: 'pendente' | 'aplicado' | 'recusado'
  expiresAt: number
  createdBy: string
  createdAt: number
  appliedAt: number | null
}

export type MembershipStatus = 'aguardando_pagamento' | 'ativa' | 'recusada' | 'expirada' | 'cancelada'

export type MembershipDoc = {
  id: string
  code: string
  customerId: string
  customerName: string
  customerEmail: string
  vipCode: import('@/domain/membership').VipCode
  terms: import('@/domain/membership').VipTerms
  priceVersionId: string
  status: MembershipStatus
  /** Primeiro dia coberto (dia do pagamento) e primeiro dia já não coberto. */
  startDate: string | null
  endDate: string | null
  chargeId: string | null
  createdAt: number
  updatedAt: number
  activatedAt: number | null
}
