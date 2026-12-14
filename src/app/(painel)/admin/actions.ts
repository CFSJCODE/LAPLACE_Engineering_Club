'use server'

import { revalidatePath } from 'next/cache'
import { currentUser } from '@/server/session'
import { setUserRole, createPriceVersion, saveFinanceParams } from '@/server/admin'
import { toActionError, type ActionState } from '@/lib/action-state'
import { DomainError } from '@/domain/errors'

async function admin() {
  const u = await currentUser()
  if (!u) throw new DomainError('NAO_AUTENTICADO', 'Sua sessão terminou. Entre de novo.')
  return u
}

const field = (fd: FormData, k: string) => String(fd.get(k) ?? '')

export async function roleAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  try {
    await setUserRole(await admin(), field(fd, 'conta'), field(fd, 'papel'))
  } catch (err) {
    return toActionError(err)
  }
  revalidatePath('/admin/pessoas')
  return { ok: true, message: 'Papel atualizado.' }
}

export async function priceVersionAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  try {
    await createPriceVersion(await admin(), {
      label: field(fd, 'label'),
      note: field(fd, 'note'),
      validFrom: field(fd, 'validFrom'),
      projeto: field(fd, 'projeto'),
      bancada: field(fd, 'bancada'),
      instrumentacao: field(fd, 'instrumentacao'),
    })
  } catch (err) {
    return toActionError(err)
  }
  revalidatePath('/admin/precos')
  revalidatePath('/')
  return { ok: true, message: 'Nova tabela criada. As reservas já feitas mantêm a tabela com que foram feitas.' }
}

export async function financeParamsAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const raw = Object.fromEntries(['taxRate', 'feePix', 'feeCartao', 'fixedMonthly', 'var_projeto', 'var_bancada', 'var_instrumentacao'].map((k) => [k, field(fd, k)]))
    await saveFinanceParams(await admin(), raw)
  } catch (err) {
    return toActionError(err)
  }
  revalidatePath('/admin/precos')
  revalidatePath('/financeiro/faturamento')
  return { ok: true, message: 'Parâmetros de custo salvos. O faturamento já usa os novos valores.' }
}
