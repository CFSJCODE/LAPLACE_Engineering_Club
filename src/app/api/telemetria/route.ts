import { ingestReading } from '@/server/telemetry'
import { isDomainError } from '@/domain/errors'

export const dynamic = 'force-dynamic'

/**
 * Leituras dos coletores do laboratório (workstations, impressora 3D, nobreak).
 * Autorização: `Authorization: Bearer <chave do equipamento>`. Corpo: `{ "reading": { … } }`.
 * Respostas: 204 gravado, 400 formato inválido, 401 chave ausente ou inválida, 403 equipamento simulado.
 */
export async function POST(req: Request) {
  const raw = await req.text()
  if (raw.length > 16_000) return Response.json({ error: 'corpo grande demais' }, { status: 413 })
  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    return Response.json({ error: 'JSON inválido' }, { status: 400 })
  }
  try {
    await ingestReading(req.headers.get('authorization'), body)
    return new Response(null, { status: 204 })
  } catch (err) {
    if (isDomainError(err)) {
      const status = err.code === 'NAO_AUTENTICADO' ? 401 : err.code === 'SEM_PERMISSAO' ? 403 : 400
      return Response.json({ error: err.code, message: err.message }, { status })
    }
    console.error('[telemetria]', err)
    return Response.json({ error: 'erro interno' }, { status: 500 })
  }
}
