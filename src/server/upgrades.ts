import 'server-only'
import { db } from './firebase'
import { C, lockId, isLive, auditTx, type AllocationDoc } from './store'
import { loadSettings, nowMs } from './config'
import { planRequirements, priceVersion, type ResourceDoc, type MaintenanceDoc } from './catalog'
import { releaseExpiredHolds } from './sweeper'
import type { SessionUser } from './auth/service'
import type { BookingDoc, ChargeDoc, UpgradeDoc } from './model'
import { DomainError } from '@/domain/errors'
import { type PlanCode, PLAN_TIER, PLAN_LABEL, isPlanCode } from '@/domain/plans'
import { upgradeAdditional } from '@/domain/pricing'
import { getPaymentProvider } from './payments/provider'

const TYPE_LABEL: Record<string, string> = { osciloscopio: 'osciloscópio', microscopio: 'microscópio' }

/**
 * Upgrade no mesmo dia. Preserva a versão da tabela de preços da reserva, cobra apenas
 * max(0, destino − créditos de diária reconhecidos) e bloqueia só os recursos adicionais.
 * Sem recurso ou sem pagamento, a diária anterior continua válida.
 * A chave de idempotência (id do documento) impede lançar o mesmo upgrade duas vezes num reenvio.
 */
export async function requestUpgrade(
  user: SessionUser,
  input: { bookingId: string; toPlan: PlanCode; method: 'pix' | 'cartao'; idempotencyKey: string },
) {
  if (!isPlanCode(input.toPlan)) throw new DomainError('ENTRADA_INVALIDA', 'Plano inválido.')
  if (input.method !== 'pix' && input.method !== 'cartao') throw new DomainError('ENTRADA_INVALIDA', 'Forma de pagamento inválida.')
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(input.idempotencyKey)) throw new DomainError('ENTRADA_INVALIDA', 'Chave de idempotência inválida.')
  await releaseExpiredHolds()
  const [settings, reqs, bookingSnap] = await Promise.all([
    loadSettings(),
    planRequirements(),
    db().collection(C.bookings).doc(input.bookingId).get(),
  ])
  const pre = bookingSnap.data() as BookingDoc | undefined
  const staff = user.role === 'operacao' || user.role === 'admin'
  if (!pre || (pre.customerId !== user.id && !staff)) throw new DomainError('NAO_ENCONTRADO', 'Reserva não encontrada.')
  const version = await priceVersion(pre.priceVersionId)
  const provider = getPaymentProvider()

  const result = await db().runTransaction(async (tx) => {
    // ---- leituras ----
    const upRef = db().collection(C.upgrades).doc(`up_${input.idempotencyKey}`)
    const dup = (await tx.get(upRef)).data() as UpgradeDoc | undefined
    if (dup) {
      if (dup.bookingId !== input.bookingId) throw new DomainError('ENTRADA_INVALIDA', 'Chave já usada em outra reserva.')
      return { upgradeId: dup.id, additional: dup.additional, status: dup.status, reused: true, charge: null as ChargeDoc | null }
    }
    const bRef = db().collection(C.bookings).doc(input.bookingId)
    const b = (await tx.get(bRef)).data() as BookingDoc
    if (!['confirmada', 'em_uso'].includes(b.status)) throw new DomainError('ESTADO_INVALIDO', 'Upgrade só vale para reserva confirmada ou em uso.')
    const from = b.plan
    if (PLAN_TIER[input.toPlan] <= PLAN_TIER[from]) throw new DomainError('ENTRADA_INVALIDA', 'Escolha um plano acima do atual.')
    if (PLAN_TIER[input.toPlan] > b.stationMaxTier) {
      throw new DomainError('PLANO_INCOMPATIVEL', `A estação ${b.stationCode} não comporta ${PLAN_LABEL[input.toPlan]}.`)
    }
    const pendingSnap = await tx.get(db().collection(C.upgrades).where('bookingId', '==', b.id))
    const ups = pendingSnap.docs.map((d) => d.data() as UpgradeDoc)
    if (ups.some((u) => u.status === 'pendente' && u.expiresAt > nowMs())) {
      throw new DomainError('COBRANCA_DUPLICADA', 'Já existe um upgrade aguardando pagamento nesta reserva.')
    }

    // Créditos reconhecidos: diária original + adicionais de upgrades aplicados.
    const credits = b.baseAmount + (b.vipCreditValue ?? 0) + ups.filter((u) => u.status === 'aplicado').reduce((s, u) => s + u.additional, 0)
    const target = version.prices[input.toPlan]
    const additional = upgradeAdditional(target, credits)

    // Recursos adicionais: exigências do destino que o plano atual não tinha.
    const have = new Map((reqs.get(from) ?? []).map((r) => [r.type, r.quantity]))
    const extra = (reqs.get(input.toPlan) ?? [])
      .map((r) => ({ type: r.type, quantity: r.quantity - (have.get(r.type) ?? 0) }))
      .filter((r) => r.quantity > 0)
    const chosen: ResourceDoc[] = []
    if (extra.length > 0) {
      const [candSnap, maintSnap] = await Promise.all([
        tx.get(db().collection(C.resources).where('type', 'in', extra.map((e) => e.type))),
        tx.get(db().collection(C.maintenance).where('closedAt', '==', null)),
      ])
      const inMaint = new Set(
        maintSnap.docs.map((d) => d.data() as MaintenanceDoc).filter((m) => m.startsOn <= b.date && b.date <= m.endsOn).map((m) => m.resourceCode),
      )
      const cand = candSnap.docs.map((d) => d.data() as ResourceDoc).filter((r) => r.active && !inMaint.has(r.code)).sort((a, z) => a.code.localeCompare(z.code))
      const locks = cand.length ? await tx.getAll(...cand.map((r) => db().collection(C.allocations).doc(lockId(r.code, b.date)))) : []
      const busy = new Set(cand.filter((_, i) => isLive(locks[i]!.data() as AllocationDoc | undefined, nowMs())).map((r) => r.code))
      for (const need of extra) {
        const free = cand.filter((r) => r.type === need.type && !busy.has(r.code)).slice(0, need.quantity)
        if (free.length < need.quantity) {
          throw new DomainError('INDISPONIVEL', `Sem ${TYPE_LABEL[need.type] ?? need.type} livre nessa data. A diária ${PLAN_LABEL[from]} continua válida.`)
        }
        chosen.push(...free)
      }
    }

    // ---- escritas ----
    const now = nowMs()
    const expiresAt = now + settings.holdMinutes * 60_000
    const applied = additional === 0
    const up: UpgradeDoc = {
      id: upRef.id,
      bookingId: b.id,
      fromPlan: from,
      toPlan: input.toPlan,
      targetAmount: target,
      credit: credits,
      additional,
      status: applied ? 'aplicado' : 'pendente',
      expiresAt,
      createdBy: user.id,
      createdAt: now,
      appliedAt: applied ? now : null,
    }
    tx.create(upRef, { ...up, customerId: b.customerId })
    for (const r of chosen) {
      const lock: AllocationDoc = {
        resourceCode: r.code,
        resourceType: r.type,
        date: b.date,
        bookingId: b.id,
        upgradeId: up.id,
        status: applied ? 'ativa' : 'bloqueada',
        expiresAt: applied ? null : expiresAt,
      }
      tx.set(db().collection(C.allocations).doc(lockId(r.code, b.date)), lock)
    }
    tx.update(bRef, {
      plan: applied ? input.toPlan : b.plan,
      updatedAt: now,
      resources: [
        ...b.resources,
        ...chosen.map((r) => ({ code: r.code, name: r.name, type: r.type, status: applied ? ('ativa' as const) : ('bloqueada' as const), upgradeId: up.id })),
      ],
    })
    let charge: ChargeDoc | null = null
    if (!applied) {
      // Id do provedor determinístico pela chave: repetir a transação não cria outra cobrança.
      charge = {
        id: `sim_ch_up_${input.idempotencyKey}`.slice(0, 120),
        bookingId: b.id,
        bookingCode: b.code,
        customerId: b.customerId,
        customerName: b.customerName,
        businessDate: b.date,
        upgradeId: up.id,
        purpose: 'upgrade',
        method: input.method,
        amount: additional,
        currency: 'BRL',
        provider: provider.name,
        idempotencyKey: `upgrade:${up.id}`,
        status: 'pendente',
        createdAt: now,
        updatedAt: now,
        paidAt: null,
        expiresAt,
      }
      tx.create(db().collection(C.charges).doc(charge.id), charge)
    }
    auditTx(tx, {
      actorId: user.id,
      actorRole: user.role,
      action: 'upgrade_solicitado',
      entity: 'bookings',
      entityId: b.id,
      data: { from, to: input.toPlan, target, credits, additional },
    })
    return { upgradeId: up.id, additional, status: up.status, reused: false, charge }
  })

  const { charge, ...out } = result
  if (charge) {
    await provider.createCharge({
      idempotencyKey: charge.idempotencyKey,
      amountCents: charge.amount,
      currency: 'BRL',
      method: charge.method,
      expiresAt: new Date(charge.expiresAt),
      description: `Upgrade ${charge.bookingCode} para ${PLAN_LABEL[input.toPlan]}`,
    })
  }
  return out
}
