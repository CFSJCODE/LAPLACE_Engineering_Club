import { processWebhook } from '@/server/payments/service'
import { isDomainError } from '@/domain/errors'

export const dynamic = 'force-dynamic'

/**
 * Entrada de eventos do provedor. Só a assinatura HMAC sobre o corpo bruto autoriza mudança de estado.
 * Respostas: 200 processado (inclusive duplicado), 400 assinatura ou formato inválido.
 */
export async function POST(req: Request) {
  const raw = await req.text()
  if (raw.length > 64_000) return Response.json({ error: 'corpo grande demais' }, { status: 413 })
  try {
    const r = await processWebhook(raw, req.headers.get('x-laplace-signature'))
    return Response.json(r)
  } catch (err) {
    if (isDomainError(err)) return Response.json({ error: err.code }, { status: 400 })
    console.error('[webhook]', err)
    return Response.json({ error: 'erro interno' }, { status: 500 })
  }
}
