import { isDomainError } from '@/domain/errors'

/** Estado devolvido pelas ações de formulário (useActionState). */
export type ActionState = {
  ok?: boolean
  message?: string
  fieldErrors?: Record<string, string>
  code?: string
  data?: Record<string, unknown>
}

export const initialState: ActionState = {}

/** Converte erros de domínio em mensagem para a interface; erros inesperados viram mensagem genérica. */
export function toActionError(err: unknown): ActionState {
  if (isDomainError(err)) {
    const field = typeof err.details.field === 'string' ? err.details.field : null
    return { ok: false, code: err.code, message: err.message, fieldErrors: field ? { [field]: err.message } : undefined }
  }
  // zod
  if (err && typeof err === 'object' && 'issues' in err && Array.isArray((err as { issues: unknown[] }).issues)) {
    const fieldErrors: Record<string, string> = {}
    for (const i of (err as { issues: { path: (string | number)[]; message: string }[] }).issues) {
      const k = String(i.path[0] ?? 'form')
      fieldErrors[k] ??= i.message
    }
    return { ok: false, code: 'ENTRADA_INVALIDA', message: 'Revise os campos destacados.', fieldErrors }
  }
  console.error(err)
  return { ok: false, code: 'ERRO', message: 'Não foi possível concluir agora. Tente novamente em instantes.' }
}
