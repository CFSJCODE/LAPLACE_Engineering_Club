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
  bookingId: string
  bookingCode: string
  customerId: string
  customerName: string
  businessDate: string
  upgradeId: string | null
  purpose: 'diaria' | 'upgrade'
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
