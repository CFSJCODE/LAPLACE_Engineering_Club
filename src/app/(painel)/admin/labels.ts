/** Nomes legíveis das ações gravadas no registro de auditoria. */
export const ACTION_LABEL: Record<string, string> = {
  conta_criada: 'Conta criada',
  email_verificado: 'E-mail confirmado',
  recuperacao_solicitada: 'Recuperação de acesso pedida',
  senha_redefinida: 'Senha redefinida',
  papel_definido: 'Papel definido por script',
  papel_alterado: 'Papel alterado',
  bloqueio_criado: 'Estação bloqueada',
  bloqueio_expirado: 'Bloqueio expirado',
  demo_expirar_bloqueio: 'Bloqueio antecipado (demonstração)',
  cobranca_criada: 'Cobrança gerada',
  reserva_cancelada: 'Reserva cancelada',
  upgrade_solicitado: 'Upgrade pedido',
  equipamentos_conferidos: 'Equipamentos conferidos',
  entrada: 'Acesso à conta',
  entrada_recusada: 'Entrada recusada',
  visita_iniciada: 'Visita iniciada',
  visita_encerrada: 'Saída registrada',
  manutencao_aberta: 'Manutenção aberta',
  manutencao_encerrada: 'Manutenção encerrada',
  estorno_solicitado: 'Estorno solicitado',
  exportacao_financeira: 'Exportação financeira',
  tabela_precos_criada: 'Tabela de preços criada',
  parametros_custo_alterados: 'Parâmetros de custo alterados',
  equipamento_cadastrado: 'Equipamento cadastrado',
  assinatura_solicitada: 'Assinatura VIP solicitada',
  reserva_credito_vip: 'Reserva com crédito VIP',
  entrada_por_qr: 'Entrada por QR code',
  chave_equipamento_trocada: 'Chave de equipamento trocada',
  equipamento_removido: 'Equipamento removido',
}

export function actionLabel(action: string): string {
  if (ACTION_LABEL[action]) return ACTION_LABEL[action]
  if (action.startsWith('webhook_')) return `Evento do provedor: ${action.slice(8).replace(/[._]/g, ' ')}`
  return action.replace(/_/g, ' ')
}

/** Data e hora em São Paulo, curtas. */
export function auditWhen(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso))
}

/** Ações sensíveis: mudam acesso, dinheiro ou preço. */
export const SENSITIVE = new Set(['papel_alterado', 'papel_definido', 'tabela_precos_criada', 'parametros_custo_alterados', 'estorno_solicitado', 'exportacao_financeira', 'reserva_cancelada', 'equipamento_cadastrado', 'chave_equipamento_trocada', 'equipamento_removido'])
