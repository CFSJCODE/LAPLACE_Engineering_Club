// Erros de domínio com código estável e mensagem pronta para a interface.

export type DomainErrorCode =
  | 'NAO_AUTENTICADO'
  | 'SEM_PERMISSAO'
  | 'EMAIL_NAO_VERIFICADO'
  | 'NAO_ENCONTRADO'
  | 'DATA_INVALIDA'
  | 'PLANO_INCOMPATIVEL'
  | 'RECURSO_EM_MANUTENCAO'
  | 'INDISPONIVEL'
  | 'BLOQUEIO_EXPIRADO'
  | 'ESTADO_INVALIDO'
  | 'COBRANCA_DUPLICADA'
  | 'ASSINATURA_INVALIDA'
  | 'VALOR_DIVERGENTE'
  | 'ENTRADA_INVALIDA'
  | 'LIMITE_DE_TENTATIVAS'

export class DomainError extends Error {
  constructor(
    readonly code: DomainErrorCode,
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message)
    this.name = 'DomainError'
  }
}

export function isDomainError(e: unknown): e is DomainError {
  return e instanceof DomainError
}
