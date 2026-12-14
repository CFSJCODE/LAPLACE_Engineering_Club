import { currentUser } from '@/server/session'
import { exportChargesCsv } from '@/server/finance'
import { isDomainError } from '@/domain/errors'
import { isIsoDate } from '@/domain/dates'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const user = await currentUser()
  if (!user) return new Response('Entre para exportar.', { status: 401 })
  const url = new URL(req.url)
  const from = url.searchParams.get('de') ?? ''
  const to = url.searchParams.get('ate') ?? ''
  if (!isIsoDate(from) || !isIsoDate(to)) return new Response('Período inválido.', { status: 400 })
  try {
    const csv = await exportChargesCsv(user, from, to)
    return new Response('﻿' + csv, {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="laplace-cobrancas-${from}-a-${to}.csv"`,
        'cache-control': 'no-store',
      },
    })
  } catch (err) {
    if (isDomainError(err)) return new Response(err.message, { status: err.code === 'SEM_PERMISSAO' ? 403 : 400 })
    throw err
  }
}
