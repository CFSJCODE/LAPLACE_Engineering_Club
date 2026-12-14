import 'server-only'
import { randomBytes } from 'node:crypto'
import { withTx, audit, type Tx } from '../db'
import { isDemoMode } from '../config'
import type { SessionUser } from '../auth/service'
import { DomainError } from '@/domain/errors'
import { getPaymentProvider, signPayload, type ProviderEvent } from './provider'
import { applyPaidUpgrade, failUpgrade } from '../upgrades'

export type ChargeStart = { chargeId: string; providerChargeId: string; method: 'pix' | 'cartao'; amount: number; pixCopyPaste?: string }

/**
 * Inicia (ou reaproveita) a cobrança da diária. O valor vem da reserva gravada no servidor,
 * nunca do navegador. Só existe uma cobrança pendente por reserva.
 */
export async function startBookingCharge(user: SessionUser, bookingId: string, method: 'pix' | 'cartao'): Promise<ChargeStart> {
  if (method !== 'pix' && method !== 'cartao') throw new DomainError('ENTRADA_INVALIDA', 'Forma de pagamento inválida.')
  const provider = getPaymentProvider()
  return withTx({ kind: 'sistema', actorId: user.id }, async (tx) => {
    await tx.query('SELECT app.release_expired_holds()')
    const { rows } = await tx.query('SELECT * FROM bookings WHERE id = $1 FOR UPDATE', [bookingId])
    const b = rows[0]
    if (!b || b.customer_id !== user.id) throw new DomainError('NAO_ENCONTRADO', 'Reserva não encontrada.')
    if (b.status === 'expirada') throw new DomainError('BLOQUEIO_EXPIRADO', 'O prazo do bloqueio terminou e os recursos foram liberados.')
    if (b.status !== 'aguardando_pagamento') throw new DomainError('ESTADO_INVALIDO', 'Esta reserva não aguarda pagamento.')

    const { rows: pending } = await tx.query(
      `SELECT * FROM charges WHERE booking_id = $1 AND purpose = 'diaria' AND status = 'pendente' FOR UPDATE`,
      [bookingId],
    )
    const existing = pending[0]
    if (existing && existing.method === method) {
      return { chargeId: existing.id, providerChargeId: existing.provider_charge_id, method, amount: existing.amount_cents, pixCopyPaste: pixFor(existing) }
    }
    if (existing) {
      await provider.cancelCharge(existing.provider_charge_id)
      await tx.query(`UPDATE charges SET status = 'expirada', updated_at = now() WHERE id = $1`, [existing.id])
    }
    const { rows: n } = await tx.query('SELECT count(*)::int AS n FROM charges WHERE booking_id = $1', [bookingId])
    const idempotencyKey = `diaria:${bookingId}:${n[0].n + 1}`
    const created = await provider.createCharge({
      idempotencyKey,
      amountCents: b.base_amount_cents,
      currency: 'BRL',
      method,
      expiresAt: b.hold_expires_at,
      description: `Diária ${b.code}`,
    })
    const { rows: ins } = await tx.query(
      `INSERT INTO charges (booking_id, purpose, method, amount_cents, provider, provider_charge_id, idempotency_key, expires_at)
       VALUES ($1, 'diaria', $2, $3, $4, $5, $6, $7) RETURNING id`,
      [bookingId, method, b.base_amount_cents, provider.name, created.providerChargeId, idempotencyKey, b.hold_expires_at],
    )
    await audit(tx, { actorId: user.id, actorRole: user.role, action: 'cobranca_criada', entity: 'charges', entityId: ins[0].id, data: { method, amount: b.base_amount_cents } })
    return { chargeId: ins[0].id, providerChargeId: created.providerChargeId, method, amount: b.base_amount_cents, pixCopyPaste: created.pixCopyPaste }
  })
}

function pixFor(c: { method: string; provider_charge_id: string; amount_cents: number }) {
  return c.method === 'pix' ? `SIMULADO.PIX.LAPLACE.${c.provider_charge_id}.${c.amount_cents}BRL.NAO-PAGAR` : undefined
}

async function openCase(tx: Tx, chargeId: string, reason: string, details: string) {
  await tx.query(
    `INSERT INTO reconciliation_cases (charge_id, reason, details) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
    [chargeId, reason, details],
  )
}

export type WebhookOutcome =
  | 'confirmada'
  | 'upgrade_aplicado'
  | 'recusada'
  | 'expirada'
  | 'conciliacao'
  | 'duplicado'
  | 'ja_processada'
  | 'valor_divergente'
  | 'cobranca_desconhecida'
  | 'estorno_confirmado'
  | 'ignorado'

/**
 * Processa um evento do provedor. O retorno do navegador nunca confirma pagamento:
 * só este caminho, com assinatura válida, muda o estado de uma cobrança.
 * Idempotência em dois níveis: id do evento (tabela payment_events) e operação de negócio
 * (estado atual da cobrança e da reserva).
 */
export async function processWebhook(rawBody: string, signatureHeader: string | null): Promise<{ outcome: WebhookOutcome; eventId: string }> {
  const provider = getPaymentProvider()
  const event = provider.verifyWebhook(rawBody, signatureHeader)
  const outcome = await withTx({ kind: 'sistema' }, async (tx): Promise<WebhookOutcome> => {
    await tx.query('SELECT app.release_expired_holds()')
    const { rows: ins } = await tx.query(
      `INSERT INTO payment_events (provider, provider_event_id, event_type, payload, outcome)
       VALUES ($1, $2, $3, $4, 'recebido') ON CONFLICT (provider, provider_event_id) DO NOTHING RETURNING id`,
      [provider.name, event.id, event.type, rawBody],
    )
    const eventRowId = ins[0]?.id
    if (!eventRowId) return 'duplicado'

    const result = await handleEvent(tx, provider.name, event)
    await tx.query(`UPDATE payment_events SET outcome = $2, charge_id = $3 WHERE id = $1`, [eventRowId, result.outcome, result.chargeId])
    await audit(tx, {
      actorId: null,
      actorRole: 'sistema',
      action: `webhook_${event.type}`,
      entity: 'charges',
      entityId: result.chargeId ?? undefined,
      data: { eventId: event.id, outcome: result.outcome },
    })
    return result.outcome
  })
  return { outcome, eventId: event.id }
}

async function handleEvent(tx: Tx, providerName: string, event: ProviderEvent): Promise<{ outcome: WebhookOutcome; chargeId: string | null }> {
  const { rows } = await tx.query(
    `SELECT * FROM charges WHERE provider = $1 AND provider_charge_id = $2 FOR UPDATE`,
    [providerName, event.data.charge_id],
  )
  const c = rows[0]
  if (!c) return { outcome: 'cobranca_desconhecida', chargeId: null }

  if (event.type === 'refund.succeeded') {
    if (c.status !== 'estorno_pendente') return { outcome: 'ignorado', chargeId: c.id }
    await tx.query(`UPDATE refunds SET status = 'confirmado', confirmed_at = now() WHERE charge_id = $1 AND status = 'pendente'`, [c.id])
    await tx.query(`UPDATE charges SET status = 'estornada', updated_at = now() WHERE id = $1`, [c.id])
    await tx.query(`UPDATE reconciliation_cases SET status = 'resolvido', resolved_at = now() WHERE charge_id = $1 AND status = 'aberto'`, [c.id])
    return { outcome: 'estorno_confirmado', chargeId: c.id }
  }

  if (event.data.amount_cents !== c.amount_cents || event.data.currency !== c.currency) {
    if (c.status === 'pendente') await tx.query(`UPDATE charges SET status = 'em_conciliacao', updated_at = now() WHERE id = $1`, [c.id])
    await openCase(tx, c.id, 'valor_divergente',
      `Evento ${event.id} informou ${event.data.amount_cents} ${event.data.currency}; cobrança registrada com ${c.amount_cents} ${c.currency}.`)
    if (c.upgrade_id) await failUpgrade(tx, c.upgrade_id)
    return { outcome: 'valor_divergente', chargeId: c.id }
  }

  if (event.type === 'charge.failed') {
    if (c.status !== 'pendente') return { outcome: 'ja_processada', chargeId: c.id }
    await tx.query(`UPDATE charges SET status = 'recusada', updated_at = now() WHERE id = $1`, [c.id])
    if (c.upgrade_id) await failUpgrade(tx, c.upgrade_id)
    return { outcome: 'recusada', chargeId: c.id }
  }

  if (event.type === 'charge.expired') {
    if (c.status !== 'pendente') return { outcome: 'ja_processada', chargeId: c.id }
    await tx.query(`UPDATE charges SET status = 'expirada', updated_at = now() WHERE id = $1`, [c.id])
    if (c.upgrade_id) await failUpgrade(tx, c.upgrade_id)
    return { outcome: 'expirada', chargeId: c.id }
  }

  // charge.paid
  if (['paga', 'estorno_pendente', 'estornada', 'em_conciliacao'].includes(c.status)) {
    return { outcome: 'ja_processada', chargeId: c.id }
  }

  const { rows: bk } = await tx.query('SELECT * FROM bookings WHERE id = $1 FOR UPDATE', [c.booking_id])
  const b = bk[0]

  if (c.purpose === 'upgrade') {
    if (c.status === 'pendente') {
      const applied = await applyPaidUpgrade(tx, c)
      if (applied) return { outcome: 'upgrade_aplicado', chargeId: c.id }
    }
    await tx.query(`UPDATE charges SET status = 'em_conciliacao', updated_at = now() WHERE id = $1`, [c.id])
    await openCase(tx, c.id, 'pagamento_tardio', `Pagamento de upgrade recebido após o prazo. A diária anterior foi mantida.`)
    return { outcome: 'conciliacao', chargeId: c.id }
  }

  if (c.status === 'pendente' && b.status === 'aguardando_pagamento') {
    await tx.query(`UPDATE charges SET status = 'paga', paid_at = now(), updated_at = now() WHERE id = $1`, [c.id])
    await tx.query(`UPDATE bookings SET status = 'confirmada', confirmed_at = now(), updated_at = now() WHERE id = $1`, [b.id])
    await tx.query(
      `UPDATE allocations SET status = 'ativa', expires_at = NULL WHERE booking_id = $1 AND status = 'bloqueada'`,
      [b.id],
    )
    await tx.query(`INSERT INTO visits (booking_id) VALUES ($1) ON CONFLICT (booking_id) DO NOTHING`, [b.id])
    return { outcome: 'confirmada', chargeId: c.id }
  }

  // Pagamento tardio (bloqueio expirado, reserva cancelada ou cobrança vencida): não reativa a vaga.
  await tx.query(`UPDATE charges SET status = 'em_conciliacao', updated_at = now() WHERE id = $1`, [c.id])
  const reason = b.status === 'cancelada' ? 'reserva_cancelada' : 'pagamento_tardio'
  await openCase(tx, c.id, reason,
    `Pagamento confirmado pelo provedor com a reserva ${b.code} em "${b.status}". A vaga não foi reativada; analisar estorno.`)
  return { outcome: 'conciliacao', chargeId: c.id }
}

// ---------------------------------------------------------------------------
// Simulador (somente com DEMO_MODE=true). Gera eventos assinados e os entrega
// pelo mesmo caminho de verificação usado pelo endpoint de webhook.
// ---------------------------------------------------------------------------
export type SimulatedOutcome = 'aprovar' | 'recusar' | 'expirar' | 'reenviar' | 'valor_errado'

export async function simulateProviderEvent(user: SessionUser, chargeId: string, action: SimulatedOutcome) {
  if (!isDemoMode()) throw new DomainError('SEM_PERMISSAO', 'Simulador disponível apenas no ambiente de demonstração.')
  const charge = await withTx({ kind: 'usuario', userId: user.id, role: user.role }, async (tx) => {
    const { rows } = await tx.query('SELECT c.* FROM charges c WHERE c.id = $1', [chargeId])
    return rows[0]
  })
  if (!charge) throw new DomainError('NAO_ENCONTRADO', 'Cobrança não encontrada.')

  let raw: string
  if (action === 'reenviar') {
    const last = await withTx({ kind: 'sistema' }, async (tx) => {
      const { rows } = await tx.query(
        `SELECT payload FROM payment_events WHERE charge_id = $1 ORDER BY received_at DESC LIMIT 1`,
        [chargeId],
      )
      return rows[0]?.payload
    })
    if (!last) throw new DomainError('ESTADO_INVALIDO', 'Nenhum evento anterior para reenviar.')
    raw = JSON.stringify(last)
  } else {
    const type = action === 'aprovar' || action === 'valor_errado' ? 'charge.paid' : action === 'recusar' ? 'charge.failed' : 'charge.expired'
    const ev: ProviderEvent = {
      id: `sim_evt_${randomBytes(9).toString('base64url')}`,
      type,
      created: Math.floor(Date.now() / 1000),
      data: {
        charge_id: charge.provider_charge_id,
        amount_cents: action === 'valor_errado' ? charge.amount_cents - 100 : charge.amount_cents,
        currency: 'BRL',
      },
    }
    raw = JSON.stringify(ev)
  }
  return processWebhook(raw, signPayload(raw))
}

/** Demonstração: antecipa o vencimento do bloqueio para testar expiração e pagamento tardio sem esperar. */
export async function demoExpireHold(user: SessionUser, bookingId: string) {
  if (!isDemoMode()) throw new DomainError('SEM_PERMISSAO', 'Disponível apenas no ambiente de demonstração.')
  await withTx({ kind: 'sistema', actorId: user.id }, async (tx) => {
    const { rows } = await tx.query(
      `UPDATE bookings SET hold_expires_at = now() WHERE id = $1 AND customer_id = $2 AND status = 'aguardando_pagamento' RETURNING id`,
      [bookingId, user.id],
    )
    if (!rows[0]) throw new DomainError('ESTADO_INVALIDO', 'Esta reserva não está em bloqueio.')
    await tx.query(`UPDATE allocations SET expires_at = now() WHERE booking_id = $1 AND status = 'bloqueada'`, [bookingId])
    await tx.query(`UPDATE charges SET expires_at = now() WHERE booking_id = $1 AND status = 'pendente'`, [bookingId])
    await tx.query('SELECT app.release_expired_holds()')
    await audit(tx, { actorId: user.id, actorRole: user.role, action: 'demo_expirar_bloqueio', entity: 'bookings', entityId: bookingId })
  })
}

/**
 * Demonstração de pagamento tardio: o provedor confirma depois do fim do bloqueio.
 * A cobrança já está "expirada" localmente; o evento pago chega mesmo assim.
 */
export async function simulateLatePayment(user: SessionUser, chargeId: string) {
  if (!isDemoMode()) throw new DomainError('SEM_PERMISSAO', 'Disponível apenas no ambiente de demonstração.')
  const charge = await withTx({ kind: 'usuario', userId: user.id, role: user.role }, async (tx) => {
    const { rows } = await tx.query('SELECT * FROM charges WHERE id = $1', [chargeId])
    return rows[0]
  })
  if (!charge) throw new DomainError('NAO_ENCONTRADO', 'Cobrança não encontrada.')
  const ev: ProviderEvent = {
    id: `sim_evt_${randomBytes(9).toString('base64url')}`,
    type: 'charge.paid',
    created: Math.floor(Date.now() / 1000),
    data: { charge_id: charge.provider_charge_id, amount_cents: charge.amount_cents, currency: 'BRL' },
  }
  const raw = JSON.stringify(ev)
  return processWebhook(raw, signPayload(raw))
}

/** Demonstração: o provedor confirma um estorno pendente. Restrito ao financeiro. */
export async function simulateRefundConfirmation(user: SessionUser, chargeId: string) {
  if (!isDemoMode()) throw new DomainError('SEM_PERMISSAO', 'Disponível apenas no ambiente de demonstração.')
  if (user.role !== 'financeiro' && user.role !== 'admin') throw new DomainError('SEM_PERMISSAO', 'Acesso restrito ao financeiro.')
  const charge = await withTx({ kind: 'usuario', userId: user.id, role: user.role }, async (tx) => {
    const { rows } = await tx.query('SELECT * FROM charges WHERE id = $1', [chargeId])
    return rows[0]
  })
  if (!charge) throw new DomainError('NAO_ENCONTRADO', 'Cobrança não encontrada.')
  const ev: ProviderEvent = {
    id: `sim_evt_${randomBytes(9).toString('base64url')}`,
    type: 'refund.succeeded',
    created: Math.floor(Date.now() / 1000),
    data: { charge_id: charge.provider_charge_id, amount_cents: charge.amount_cents, currency: 'BRL' },
  }
  const raw = JSON.stringify(ev)
  return processWebhook(raw, signPayload(raw))
}
