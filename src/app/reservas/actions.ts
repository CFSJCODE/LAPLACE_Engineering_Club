'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { currentUser } from '@/server/session'
import { createHold, cancelBooking } from '@/server/bookings'
import { startBookingCharge, simulateProviderEvent, demoExpireHold, simulateLatePayment, type SimulatedOutcome } from '@/server/payments/service'
import { requestUpgrade } from '@/server/upgrades'
import { toActionError, type ActionState } from '@/lib/action-state'
import { isPlanCode } from '@/domain/plans'
import { DomainError } from '@/domain/errors'

async function user() {
  const u = await currentUser()
  if (!u) throw new DomainError('NAO_AUTENTICADO', 'Sua sessão terminou. Entre de novo para continuar.')
  return u
}

const str = (fd: FormData, k: string) => String(fd.get(k) ?? '')

export async function holdAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  let bookingId: string
  try {
    const plan = str(fd, 'plano')
    if (!isPlanCode(plan)) throw new DomainError('ENTRADA_INVALIDA', 'Plano inválido.')
    const r = await createHold(await user(), {
      stationId: str(fd, 'estacao'),
      date: str(fd, 'data'),
      plan,
      policyAccepted: fd.get('politica') === 'on',
      requestKey: str(fd, 'chave') || undefined,
      useCredit: str(fd, 'credito') !== 'nao',
    })
    bookingId = r.bookingId
  } catch (err) {
    return toActionError(err)
  }
  redirect(`/reservas/${bookingId}`)
}

export async function payAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'reserva')
  try {
    const method = str(fd, 'metodo')
    if (method !== 'pix' && method !== 'cartao') throw new DomainError('ENTRADA_INVALIDA', 'Escolha Pix ou cartão.', { field: 'metodo' })
    await startBookingCharge(await user(), id, method)
  } catch (err) {
    return toActionError(err)
  }
  revalidatePath(`/reservas/${id}`)
  return { ok: true }
}

const OUTCOME_MSG: Record<string, string> = {
  confirmada: 'Pagamento aprovado. Reserva confirmada.',
  recusada: 'Pagamento recusado pelo emissor. O bloqueio continua; tente de novo.',
  expirada: 'A cobrança expirou sem pagamento. Gere uma nova enquanto o bloqueio durar.',
  valor_divergente: 'O provedor informou um valor diferente. A cobrança foi para conciliação e a reserva não foi confirmada.',
  duplicado: 'Evento repetido ignorado: nada foi lançado duas vezes.',
  ja_processada: 'Essa cobrança já tinha sido processada. Nada mudou.',
  conciliacao: 'Pagamento chegou fora do prazo. A vaga não foi reativada; o financeiro vai analisar o estorno.',
  upgrade_aplicado: 'Pagamento aprovado. Upgrade aplicado.',
}

export async function simulateAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'reserva')
  let message: string
  try {
    const action = str(fd, 'acao')
    const u = await user()
    if (action === 'expirar_bloqueio') {
      await demoExpireHold(u, id)
      message = 'O prazo do bloqueio foi antecipado: a reserva expirou e os recursos voltaram para a agenda.'
    } else if (action === 'pagamento_tardio') {
      const r = await simulateLatePayment(u, str(fd, 'cobranca'))
      message = OUTCOME_MSG[r.outcome] ?? `Resultado: ${r.outcome}.`
    } else if (['aprovar', 'recusar', 'expirar', 'reenviar', 'valor_errado'].includes(action)) {
      const r = await simulateProviderEvent(u, str(fd, 'cobranca'), action as SimulatedOutcome)
      message = OUTCOME_MSG[r.outcome] ?? `Resultado: ${r.outcome}.`
    } else throw new DomainError('ENTRADA_INVALIDA', 'Ação desconhecida.')
  } catch (err) {
    return toActionError(err)
  }
  revalidatePath(`/reservas/${id}`)
  return { ok: true, message }
}

export async function cancelAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'reserva')
  let message: string
  try {
    const r = await cancelBooking(await user(), id, str(fd, 'motivo'))
    message = r.refund ? 'Reserva cancelada. O estorno foi solicitado e aparece no extrato até a confirmação.' : 'Reserva cancelada. A vaga voltou para a agenda.'
  } catch (err) {
    return toActionError(err)
  }
  revalidatePath(`/reservas/${id}`)
  return { ok: true, message }
}

export async function upgradeAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'reserva')
  let message: string
  try {
    const plan = str(fd, 'plano')
    if (!isPlanCode(plan)) throw new DomainError('ENTRADA_INVALIDA', 'Escolha o novo plano.', { field: 'plano' })
    const method = str(fd, 'metodo') === 'cartao' ? 'cartao' : 'pix'
    const r = await requestUpgrade(await user(), { bookingId: id, toPlan: plan, method, idempotencyKey: str(fd, 'chave') })
    message = r.reused
      ? 'Este pedido de upgrade já tinha sido registrado. Nada foi lançado de novo.'
      : r.status === 'aplicado'
        ? 'Upgrade aplicado sem custo adicional.'
        : 'Upgrade reservado. Pague o adicional abaixo para aplicá-lo.'
  } catch (err) {
    return toActionError(err)
  }
  revalidatePath(`/reservas/${id}`)
  return { ok: true, message }
}
