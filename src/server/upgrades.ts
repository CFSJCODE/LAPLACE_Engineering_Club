import 'server-only'
import { withTx, audit, pgCode, UNIQUE_VIOLATION, type Tx } from './db'
import { loadSettings } from './config'
import { planRequirements } from './catalog'
import type { SessionUser } from './auth/service'
import { DomainError } from '@/domain/errors'
import { type PlanCode, PLAN_TIER, PLAN_LABEL, isPlanCode } from '@/domain/plans'
import { upgradeAdditional } from '@/domain/pricing'
import { getPaymentProvider } from './payments/provider'

/**
 * Upgrade no mesmo dia. Preserva a versão da tabela de preços da reserva, cobra apenas
 * max(0, destino − créditos de diária reconhecidos) e bloqueia só os recursos adicionais.
 * Sem recurso ou sem pagamento, a diária anterior continua válida.
 * A chave de idempotência impede lançar o mesmo upgrade duas vezes em um reenvio.
 */
export async function requestUpgrade(
  user: SessionUser,
  input: { bookingId: string; toPlan: PlanCode; method: 'pix' | 'cartao'; idempotencyKey: string },
) {
  if (!isPlanCode(input.toPlan)) throw new DomainError('ENTRADA_INVALIDA', 'Plano inválido.')
  if (!/^[A-Za-z0-9:_-]{8,80}$/.test(input.idempotencyKey)) throw new DomainError('ENTRADA_INVALIDA', 'Chave de idempotência inválida.')
  const provider = getPaymentProvider()
  try {
    return await withTx({ kind: 'sistema', actorId: user.id }, async (tx) => {
      const { rows: dup } = await tx.query('SELECT * FROM booking_upgrades WHERE idempotency_key = $1', [input.idempotencyKey])
      if (dup[0]) {
        if (dup[0].booking_id !== input.bookingId) throw new DomainError('ENTRADA_INVALIDA', 'Chave já usada em outra reserva.')
        return { upgradeId: dup[0].id as string, additional: dup[0].additional_cents as number, status: dup[0].status as string, reused: true }
      }

      await tx.query('SELECT app.release_expired_holds()')
      const { rows } = await tx.query(
        `SELECT b.*, s.max_plan_tier, s.code AS station_code FROM bookings b JOIN resources s ON s.id = b.station_id
          WHERE b.id = $1 FOR UPDATE OF b`,
        [input.bookingId],
      )
      const b = rows[0]
      const isStaff = user.role === 'operacao' || user.role === 'admin'
      if (!b || (b.customer_id !== user.id && !isStaff)) throw new DomainError('NAO_ENCONTRADO', 'Reserva não encontrada.')
      if (!['confirmada', 'em_uso'].includes(b.status)) throw new DomainError('ESTADO_INVALIDO', 'Upgrade só vale para reserva confirmada ou em uso.')
      const from = b.plan_code as PlanCode
      if (PLAN_TIER[input.toPlan] <= PLAN_TIER[from]) throw new DomainError('ENTRADA_INVALIDA', 'Escolha um plano acima do atual.')
      if (PLAN_TIER[input.toPlan] > b.max_plan_tier) {
        throw new DomainError('PLANO_INCOMPATIVEL', `A estação ${b.station_code} não comporta ${PLAN_LABEL[input.toPlan]}.`)
      }

      // Preço do destino na MESMA versão de tabela da reserva.
      const { rows: price } = await tx.query(
        'SELECT amount_cents FROM price_items WHERE version_id = $1 AND plan_code = $2',
        [b.price_version_id, input.toPlan],
      )
      const target = price[0].amount_cents as number
      const { rows: cr } = await tx.query(
        `SELECT $2::int + coalesce(sum(additional_cents), 0)::int AS credits FROM booking_upgrades
          WHERE booking_id = $1 AND status = 'aplicado'`,
        [b.id, b.base_amount_cents],
      )
      const credits = cr[0].credits as number
      const additional = upgradeAdditional(target, credits)
      const settings = await loadSettings(tx)

      const { rows: up } = await tx.query(
        `INSERT INTO booking_upgrades (booking_id, from_plan_code, to_plan_code, target_amount_cents, credit_cents,
                                       additional_cents, idempotency_key, expires_at, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, now() + make_interval(mins => $8), $9) RETURNING id, expires_at`,
        [b.id, from, input.toPlan, target, credits, additional, input.idempotencyKey, settings.holdMinutes, user.id],
      )
      const upgrade = up[0]

      // Recursos adicionais: exigências do destino que o plano atual não tinha.
      const reqs = await planRequirements(tx)
      const have = new Map((reqs.get(from) ?? []).map((r) => [r.type, r.quantity]))
      const extra = (reqs.get(input.toPlan) ?? [])
        .map((r) => ({ type: r.type, quantity: r.quantity - (have.get(r.type) ?? 0) }))
        .filter((r) => r.quantity > 0)

      if (extra.length > 0) {
        const { rows: cand } = await tx.query(
          `SELECT r.id, r.code, r.type_code FROM resources r
            WHERE r.active AND r.type_code = ANY($1::text[])
              AND NOT EXISTS (SELECT 1 FROM maintenance_windows mw WHERE mw.resource_id = r.id AND mw.closed_at IS NULL
                               AND $2::date BETWEEN mw.starts_on AND mw.ends_on)`,
          [extra.map((e) => e.type), b.business_date],
        )
        const ids = cand.map((c) => c.id as string).sort()
        await tx.query('SELECT id FROM resources WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE', [ids])
        const { rows: busy } = await tx.query(
          `SELECT resource_id FROM allocations WHERE resource_id = ANY($1::uuid[]) AND business_date = $2 AND status IN ('bloqueada', 'ativa')`,
          [ids, b.business_date],
        )
        const busySet = new Set(busy.map((x) => x.resource_id))
        const chosen: { id: string }[] = []
        for (const need of extra) {
          const free = cand.filter((c) => c.type_code === need.type && !busySet.has(c.id)).slice(0, need.quantity)
          if (free.length < need.quantity) {
            throw new DomainError('INDISPONIVEL', `Sem ${need.type === 'osciloscopio' ? 'osciloscópio' : need.type} livre hoje. A diária ${PLAN_LABEL[from]} continua válida.`)
          }
          chosen.push(...free)
        }
        for (const r of chosen.sort((a, z) => (a.id < z.id ? -1 : 1))) {
          await tx.query(
            `INSERT INTO allocations (booking_id, upgrade_id, resource_id, business_date, status, expires_at)
             VALUES ($1, $2, $3, $4, 'bloqueada', $5)`,
            [b.id, upgrade.id, r.id, b.business_date, upgrade.expires_at],
          )
        }
      }

      if (additional === 0) {
        await finalizeUpgrade(tx, upgrade.id)
      } else {
        const created = await provider.createCharge({
          idempotencyKey: `upgrade:${upgrade.id}`,
          amountCents: additional,
          currency: 'BRL',
          method: input.method,
          expiresAt: upgrade.expires_at,
          description: `Upgrade ${b.code} para ${PLAN_LABEL[input.toPlan]}`,
        })
        await tx.query(
          `INSERT INTO charges (booking_id, upgrade_id, purpose, method, amount_cents, provider, provider_charge_id, idempotency_key, expires_at)
           VALUES ($1, $2, 'upgrade', $3, $4, $5, $6, $7, $8)`,
          [b.id, upgrade.id, input.method, additional, provider.name, created.providerChargeId, `upgrade:${upgrade.id}`, upgrade.expires_at],
        )
      }
      await audit(tx, {
        actorId: user.id,
        actorRole: user.role,
        action: 'upgrade_solicitado',
        entity: 'bookings',
        entityId: b.id,
        data: { from, to: input.toPlan, target, credits, additional },
      })
      return { upgradeId: upgrade.id as string, additional, status: additional === 0 ? 'aplicado' : 'pendente', reused: false }
    })
  } catch (err) {
    if (pgCode(err) === UNIQUE_VIOLATION) {
      throw new DomainError('COBRANCA_DUPLICADA', 'Este upgrade já foi solicitado para a reserva.')
    }
    throw err
  }
}

async function finalizeUpgrade(tx: Tx, upgradeId: string) {
  const { rows } = await tx.query(
    `UPDATE booking_upgrades SET status = 'aplicado', applied_at = now() WHERE id = $1 AND status = 'pendente' RETURNING booking_id, to_plan_code`,
    [upgradeId],
  )
  if (!rows[0]) return false
  await tx.query(`UPDATE allocations SET status = 'ativa', expires_at = NULL WHERE upgrade_id = $1 AND status = 'bloqueada'`, [upgradeId])
  await tx.query(`UPDATE bookings SET plan_code = $2, updated_at = now() WHERE id = $1`, [rows[0].booking_id, rows[0].to_plan_code])
  return true
}

/** Chamado pelo webhook com a cobrança já travada. Retorna false se o upgrade não está mais pendente. */
export async function applyPaidUpgrade(tx: Tx, charge: { id: string; upgrade_id: string }) {
  const { rows } = await tx.query(
    `SELECT status FROM booking_upgrades WHERE id = $1 AND expires_at > now() FOR UPDATE`,
    [charge.upgrade_id],
  )
  if (rows[0]?.status !== 'pendente') return false
  await tx.query(`UPDATE charges SET status = 'paga', paid_at = now(), updated_at = now() WHERE id = $1`, [charge.id])
  return finalizeUpgrade(tx, charge.upgrade_id)
}

/** Cobrança de upgrade recusada ou vencida: mantém o plano original e libera os recursos extras. */
export async function failUpgrade(tx: Tx, upgradeId: string) {
  await tx.query(`UPDATE booking_upgrades SET status = 'recusado' WHERE id = $1 AND status = 'pendente'`, [upgradeId])
  await tx.query(
    `UPDATE allocations SET status = 'liberada', released_at = now(), release_reason = 'upgrade_nao_pago', expires_at = NULL
      WHERE upgrade_id = $1 AND status = 'bloqueada'`,
    [upgradeId],
  )
}
