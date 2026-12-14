'use server'

import { revalidatePath } from 'next/cache'
import { currentUser } from '@/server/session'
import { checkEquipment, checkIn, checkOut, openMaintenance, closeMaintenance } from '@/server/operations'
import { toActionError, type ActionState } from '@/lib/action-state'
import { DomainError } from '@/domain/errors'

const str = (fd: FormData, k: string) => String(fd.get(k) ?? '')

async function staff() {
  const u = await currentUser()
  if (!u) throw new DomainError('NAO_AUTENTICADO', 'Sua sessão terminou. Entre de novo.')
  return u
}

export async function visitAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, 'reserva')
  const step = str(fd, 'etapa')
  let message: string
  try {
    const u = await staff()
    if (step === 'conferir') {
      await checkEquipment(u, id)
      message = 'Equipamentos conferidos. A entrada já pode ser registrada.'
    } else if (step === 'entrada') {
      await checkIn(u, id)
      message = 'Entrada registrada. Visita em andamento.'
    } else if (step === 'saida') {
      await checkOut(u, id, str(fd, 'observacoes'))
      message = 'Saída registrada. Diária concluída.'
    } else throw new DomainError('ENTRADA_INVALIDA', 'Etapa desconhecida.')
  } catch (err) {
    return toActionError(err)
  }
  revalidatePath('/operacao')
  return { ok: true, message }
}

export async function maintenanceAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  let message: string
  try {
    const u = await staff()
    if (str(fd, 'acao') === 'encerrar') {
      const r = await closeMaintenance(u, str(fd, 'recurso'))
      message = r.closed ? `Manutenção de ${str(fd, 'recurso')} encerrada. O recurso voltou para a agenda.` : 'Não havia manutenção aberta.'
    } else {
      const r = await openMaintenance(u, { resourceCode: str(fd, 'recurso'), startsOn: str(fd, 'inicio'), endsOn: str(fd, 'fim'), reason: str(fd, 'motivo') })
      message = r.affected.length
        ? `Manutenção aberta. Reservas avisadas: ${r.affected.join(', ')}.`
        : 'Manutenção aberta. Nenhuma reserva foi afetada.'
    }
  } catch (err) {
    return toActionError(err)
  }
  revalidatePath('/operacao')
  revalidatePath('/operacao/equipamentos')
  return { ok: true, message }
}
