'use server'

import { revalidatePath } from 'next/cache'
import { currentUser } from '@/server/session'
import { refundReconciliation } from '@/server/finance'
import { simulateRefundConfirmation } from '@/server/payments/service'
import { toActionError, type ActionState } from '@/lib/action-state'
import { DomainError } from '@/domain/errors'

export async function financeAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  let message: string
  try {
    const u = await currentUser()
    if (!u) throw new DomainError('NAO_AUTENTICADO', 'Sua sessão terminou. Entre de novo.')
    const acao = String(fd.get('acao'))
    if (acao === 'estornar_caso') {
      await refundReconciliation(u, String(fd.get('caso')))
      message = 'Estorno solicitado ao provedor. A cobrança fica como "estorno pendente" até a confirmação.'
    } else if (acao === 'confirmar_estorno') {
      const r = await simulateRefundConfirmation(u, String(fd.get('cobranca')))
      message = r.outcome === 'estorno_confirmado' ? 'Estorno confirmado pelo provedor (simulado).' : 'Nada a confirmar para esta cobrança.'
    } else throw new DomainError('ENTRADA_INVALIDA', 'Ação desconhecida.')
  } catch (err) {
    return toActionError(err)
  }
  revalidatePath('/financeiro')
  return { ok: true, message }
}
