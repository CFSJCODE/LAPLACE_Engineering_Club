import 'server-only'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { DomainError } from '@/domain/errors'

// Interface de provedor de pagamento. A implementação local é um simulador identificável.
// Um provedor real (Pix/cartão) entra implementando a mesma interface e sua própria
// verificação de assinatura de webhook.

export type ProviderEvent = {
  id: string
  type: 'charge.paid' | 'charge.failed' | 'charge.expired' | 'refund.succeeded'
  created: number
  data: { charge_id: string; amount_cents: number; currency: string }
}

export type CreatedCharge = {
  providerChargeId: string
  pixCopyPaste?: string
  cardCheckoutRef?: string
}

export interface PaymentProvider {
  readonly name: string
  createCharge(input: {
    idempotencyKey: string
    amountCents: number
    currency: 'BRL'
    method: 'pix' | 'cartao'
    expiresAt: Date
    description: string
  }): Promise<CreatedCharge>
  cancelCharge(providerChargeId: string): Promise<void>
  requestRefund(input: { providerChargeId: string; amountCents: number }): Promise<void>
  /** Valida assinatura e formato. Lança DomainError('ASSINATURA_INVALIDA') se não conferir. */
  verifyWebhook(rawBody: string, signatureHeader: string | null): ProviderEvent
}

const eventSchema = z.object({
  id: z.string().min(8).max(100),
  type: z.enum(['charge.paid', 'charge.failed', 'charge.expired', 'refund.succeeded']),
  created: z.number().int().positive(),
  data: z.object({
    charge_id: z.string().min(4).max(100),
    amount_cents: z.number().int().positive(),
    currency: z.string().length(3),
  }),
})

export const SIGNATURE_HEADER = 'x-laplace-sim-signature'
const TOLERANCE_SECONDS = 300

function secret(): string {
  const s = process.env.PAYMENT_WEBHOOK_SECRET
  if (!s || s.length < 32) throw new Error('PAYMENT_WEBHOOK_SECRET ausente ou curto demais.')
  return s
}

export function signPayload(rawBody: string, timestamp = Math.floor(Date.now() / 1000)): string {
  const mac = createHmac('sha256', secret()).update(`${timestamp}.${rawBody}`).digest('hex')
  return `t=${timestamp},v1=${mac}`
}

/** Simulador local: não move dinheiro; gera identificadores com prefixo "sim_". */
export class SimulatedProvider implements PaymentProvider {
  readonly name = 'simulador'

  async createCharge(input: Parameters<PaymentProvider['createCharge']>[0]): Promise<CreatedCharge> {
    const providerChargeId = `sim_ch_${randomBytes(9).toString('base64url')}`
    if (input.method === 'pix') {
      return {
        providerChargeId,
        pixCopyPaste: `SIMULADO.PIX.LAPLACE.${providerChargeId}.${input.amountCents}BRL.NAO-PAGAR`,
      }
    }
    return { providerChargeId, cardCheckoutRef: `sim_checkout_${randomBytes(6).toString('hex')}` }
  }

  async cancelCharge(): Promise<void> {}

  async requestRefund(): Promise<void> {}

  verifyWebhook(rawBody: string, header: string | null): ProviderEvent {
    const fail = () => new DomainError('ASSINATURA_INVALIDA', 'Assinatura do evento inválida.')
    if (!header) throw fail()
    const parts = Object.fromEntries(header.split(',').map((kv) => kv.trim().split('=') as [string, string]))
    const t = Number(parts.t)
    if (!Number.isInteger(t) || !parts.v1) throw fail()
    if (Math.abs(Math.floor(Date.now() / 1000) - t) > TOLERANCE_SECONDS) throw fail()
    const expected = createHmac('sha256', secret()).update(`${t}.${rawBody}`).digest()
    const got = Buffer.from(parts.v1, 'hex')
    if (got.length !== expected.length || !timingSafeEqual(got, expected)) throw fail()
    let json: unknown
    try {
      json = JSON.parse(rawBody)
    } catch {
      throw fail()
    }
    const parsed = eventSchema.safeParse(json)
    if (!parsed.success) throw new DomainError('ENTRADA_INVALIDA', 'Evento com formato inesperado.')
    return parsed.data
  }
}

let provider: PaymentProvider | undefined
export function getPaymentProvider(): PaymentProvider {
  provider ??= new SimulatedProvider()
  return provider
}
