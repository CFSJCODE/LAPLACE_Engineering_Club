import 'server-only'
import pg from 'pg'

// Datas comerciais (`date`) voltam como string 'AAAA-MM-DD', sem conversão de fuso.
pg.types.setTypeParser(1082, (v) => v)
// bigint (contagens) como number: os valores do domínio cabem com folga.
pg.types.setTypeParser(20, (v) => Number(v))

export type Role = 'cliente' | 'operacao' | 'financeiro' | 'admin'
export type DbContext =
  | { kind: 'usuario'; userId: string; role: Role }
  | { kind: 'sistema'; actorId?: string | null }
  | { kind: 'anonimo' }

type Global = typeof globalThis & { __laplacePool?: pg.Pool }
const g = globalThis as Global

export function pool(): pg.Pool {
  if (!g.__laplacePool) {
    const connectionString = process.env.DATABASE_URL
    if (!connectionString) throw new Error('DATABASE_URL não definida. Rode `npm run db:init`.')
    g.__laplacePool = new pg.Pool({ connectionString, max: 10, idleTimeoutMillis: 10_000 })
    g.__laplacePool.on('error', (err) => console.error('[db] erro em conexão ociosa', err.message))
  }
  return g.__laplacePool
}

/** Substitui o pool (usado pelos testes para apontar ao banco de teste). */
export function setPool(p: pg.Pool | undefined) {
  g.__laplacePool = p
}

export type Tx = pg.PoolClient

/**
 * Executa `fn` em uma transação com o contexto de segurança aplicado via set_config local.
 * As políticas por linha leem app.user_id e app.role. O contexto vem sempre do servidor
 * (sessão validada), nunca de dados enviados pelo navegador.
 */
export async function withTx<T>(ctx: DbContext, fn: (tx: Tx) => Promise<T>, client?: pg.Pool): Promise<T> {
  const conn = await (client ?? pool()).connect()
  try {
    await conn.query('BEGIN')
    const role = ctx.kind === 'usuario' ? ctx.role : ctx.kind === 'sistema' ? 'sistema' : 'anonimo'
    const userId = ctx.kind === 'usuario' ? ctx.userId : ctx.kind === 'sistema' ? (ctx.actorId ?? '') : ''
    await conn.query("SELECT set_config('app.role', $1, true), set_config('app.user_id', $2, true)", [role, userId])
    const out = await fn(conn)
    await conn.query('COMMIT')
    return out
  } catch (err) {
    await conn.query('ROLLBACK').catch(() => {})
    throw err
  } finally {
    conn.release()
  }
}

export async function audit(
  tx: Tx,
  entry: { actorId: string | null; actorRole: string; action: string; entity: string; entityId?: string; data?: unknown },
) {
  await tx.query(
    'INSERT INTO audit_log (actor_id, actor_role, action, entity, entity_id, data) VALUES ($1, $2, $3, $4, $5, $6)',
    [entry.actorId, entry.actorRole, entry.action, entry.entity, entry.entityId ?? null, JSON.stringify(entry.data ?? {})],
  )
}

/** Código SQLSTATE de violação de unicidade. */
export const UNIQUE_VIOLATION = '23505'
export function pgCode(err: unknown): string | undefined {
  return typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : undefined
}
