'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { currentUser } from '@/server/session'
import { subscribeVip } from '@/server/memberships'
import { simulateProviderEvent, type SimulatedOutcome } from '@/server/payments/service'
import { toActionError, type ActionState } from '@/lib/action-state'
import { DomainError } from '@/domain/errors'

const str = (fd: FormData, k: string) => String(fd.get(k) ?? '')

async function user() {
  const u = await currentUser()
  if (!u) throw new DomainError('NAO_AUTENTICADO', 'Entre na sua conta para assinar.')
  return u
}

export async function subscribeAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  let id: string
  try {
    const method = str(fd, 'metodo')
    if (method !== 'pix' && method !== 'cartao') throw new DomainError('ENTRADA_INVALIDA', 'Escolha Pix ou cartão.')
    const r = await subscribeVip(await user(), str(fd, 'plano'), method)
    id = r.membershipId
  } catch (err) {
    return toActionError(err)
  }
  redirect(`/vip/${id}`)
}

const MSG: Record<string, string> = {
  assinatura_ativada: 'Pagamento aprovado. Sua assinatura VIP está ativa.',
  recusada: 'Pagamento recusado. Assine de novo para gerar outra cobrança.',
  expirada: 'A cobrança expirou sem pagamento.',
  valor_divergente: 'O provedor informou um valor diferente. A cobrança foi para conciliação.',
  ja_processada: 'Essa cobrança já tinha sido processada. Nada mudou.',
  duplicado: 'Evento repetido ignorado.',
  conciliacao: 'Pagamento fora do prazo: a assinatura não foi ativada e o financeiro vai analisar o estorno.',
}

export async function vipSimulateAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'assinatura')
  let message: string
  try {
    const action = str(fd, 'acao')
    if (!['aprovar', 'recusar', 'expirar', 'valor_errado'].includes(action)) throw new DomainError('ENTRADA_INVALIDA', 'Ação desconhecida.')
    const r = await simulateProviderEvent(await user(), str(fd, 'cobranca'), action as SimulatedOutcome)
    message = MSG[r.outcome] ?? `Resultado: ${r.outcome}.`
  } catch (err) {
    return toActionError(err)
  }
  revalidatePath(`/vip/${id}`)
  revalidatePath('/vip')
  return { ok: true, message }
}
