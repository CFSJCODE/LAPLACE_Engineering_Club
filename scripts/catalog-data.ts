// Catálogo da Laplace: expediente, diárias, preços, política e recursos.
// Usado pela carga do emulador (seed.ts) e pela carga do projeto real (seed-catalogo.ts).
import type { Firestore, WriteBatch } from 'firebase-admin/firestore'
import { WORKSTATION_REFERENCIA, MONITOR_REFERENCIA } from '../src/domain/workstation'
export { BENCH_KIT } from '../src/domain/bench'

export const SOFTWARE = ['KiCad', 'FreeCAD', 'LTspice', 'Python', 'Arduino IDE']
const WS = `Workstation de referência ${WORKSTATION_REFERENCIA.modelo} com monitor ${MONITOR_REFERENCIA.modelo.replace(' Thunderbolt Hub', '')}`
const BENCH_DESC = `${WS}. Bancada completa de eletrônica: osciloscópio, gerador de funções, fonte, multímetro, medidor LCR, analisador lógico, estação de solda e de ar quente, microscópio, transformador isolador e extrator de fumaça, com acessórios e insumos.`

export const RESOURCES = [
  { code: 'BC-01', type: 'estacao', name: 'Bancada 01', description: BENCH_DESC, maxTier: 2, restrictions: '' },
  { code: 'BC-02', type: 'estacao', name: 'Bancada 02', description: BENCH_DESC, maxTier: 2, restrictions: '' },
  { code: 'BC-03', type: 'estacao', name: 'Bancada 03', description: BENCH_DESC, maxTier: 2, restrictions: '' },
  { code: 'PC-01', type: 'estacao', name: 'Projeto 01', description: `${WS} para modelagem e simulação. Sem bancada.`, maxTier: 1, restrictions: 'Não comporta solda nem instrumentos.' },
  { code: 'PC-02', type: 'estacao', name: 'Projeto 02', description: `${WS} para modelagem e simulação. Sem bancada.`, maxTier: 1, restrictions: 'Não comporta solda nem instrumentos.' },
] as const
/** Instrumentos que eram compartilhados entre as bancadas; agora cada bancada tem os seus. Removidos do catálogo. */
export const RETIRED_RESOURCES = ['OSC-01', 'MIC-01', 'MIC-02']
const TYPE_NAME: Record<string, string> = { estacao: 'Estação' }

export const PLANS = [
  {
    code: 'projeto', name: 'Projeto', tier: 1,
    purpose: 'Modelar, simular e programar',
    includes: ['Estação com workstation de referência e monitor ultrawide de 52"', 'KiCad, FreeCAD, LTspice, Python e Arduino IDE', 'Área de projeto durante todo o expediente'],
    requirements: [],
  },
  {
    code: 'bancada', name: 'Execução e Testes', tier: 2,
    purpose: 'Construir, executar, testar e reparar',
    includes: [
      'Tudo do plano Projeto, numa bancada só sua',
      'Osciloscópio de 4 canais, gerador de funções, fonte e multímetro',
      'Medidor LCR e analisador lógico de 16 canais',
      'Estação de solda, estação de ar quente e microscópio estéreo',
      'Transformador isolador e extrator de fumaça',
      'Ferramentas, ponteiras, protoboards e gravador ST-Link',
      'Insumos inclusos: solda, fluxo, malha, fios e componentes comuns',
    ],
    requirements: [],
  },
]
/** Plano encerrado na tabela v4: a bancada completa já tem osciloscópio e microscópio. */
export const RETIRED_PLANS = ['instrumentacao']

/** Tabela anterior (hipóteses da proposta), mantida para o histórico das reservas feitas com ela. */
export const PRICE_VERSION_V1 = 'v1-2026-12'
/** Tabela v2: custos reais pesquisados em dez/2026, mantida para o histórico. */
export const PRICE_VERSION_V2 = 'v2-2026-12'
export const PRICES_V2 = { projeto: 36900, bancada: 38900, instrumentacao: 40900 }
/** Tabela v3: três planos e VIP, mantida para o histórico. */
export const PRICE_VERSION_V3 = 'v3-2026-12'
export const PRICES_V3 = { projeto: 36900, bancada: 39900, instrumentacao: 45900 }
/** Tabela vigente: Projeto e Execução e Testes, com a bancada completa (docs/CUSTOS.md). */
export const PRICE_VERSION_ID = 'v4-2026-12'
export const PRICES_V4 = { projeto: 36900, bancada: 43900 }
/** Assinaturas VIP: 6 diárias inclusas por ciclo mensal, em qualquer plano. */
export const VIP_V4 = {
  'vip-mensal': { name: 'VIP Mensal', price: 219000, months: 1, creditsPerCycle: 6, creditPlan: 'bancada', discount: 0.15, horizonDays: 90 },
  'vip-anual': { name: 'VIP Anual', price: 2190000, months: 12, creditsPerCycle: 6, creditPlan: 'bancada', discount: 0.2, horizonDays: 90 },
} as const
const VIP_V3 = {
  'vip-mensal': { name: 'VIP Mensal', price: 199000, months: 1, creditsPerCycle: 6, creditPlan: 'bancada', discount: 0.15, horizonDays: 90 },
  'vip-anual': { name: 'VIP Anual', price: 1990000, months: 12, creditsPerCycle: 6, creditPlan: 'bancada', discount: 0.2, horizonDays: 90 },
} as const
/** Impressão 3D sob orçamento: preparo + massa + tempo de máquina, em centavos. */
export const IMPRESSAO_3D = { preparo: 1200, porGrama: 20, porHora: 350, maquina: 'Bambu Lab P2S Combo (AMS 2 Pro)', materiais: 'PLA e PETG' }
export const POLICY = {
  version: 'v1-demo',
  summary: 'Política de demonstração: cancelando até 24 horas antes da abertura do dia, o valor é estornado integralmente. Depois disso, a diária não é reembolsada. Bloqueios não pagos podem ser cancelados a qualquer momento, sem custo.',
  fullRefundHoursBefore: 24,
}

/** Grava o catálogo no lote. Datas de vigência só valem na primeira gravação (validFrom fixo). */
export function writeCatalog(db: Firestore, batch: WriteBatch, validFrom: number, v2From = validFrom + 1000, v3From = v2From + 1000, v4From = v3From + 1000) {
  batch.set(db.doc('settings/business'), { timezone: 'America/Sao_Paulo', opensAt: '09:00', closesAt: '18:00', openWeekdays: [1, 2, 3, 4, 5], horizonDays: 60, holdMinutes: Number(process.env.HOLD_MINUTES ?? 10), vipMaxMembers: 8 })
  for (const p of PLANS) batch.set(db.doc(`plans/${p.code}`), p)
  for (const code of RETIRED_PLANS) batch.delete(db.doc(`plans/${code}`))
  for (const code of RETIRED_RESOURCES) batch.delete(db.doc(`resources/${code}`))
  for (const r of RESOURCES) {
    batch.set(db.doc(`resources/${r.code}`), { ...r, typeName: TYPE_NAME[r.type], isStation: r.type === 'estacao', software: r.type === 'estacao' ? SOFTWARE : [], active: true })
  }
  batch.set(db.doc(`priceVersions/${PRICE_VERSION_V1}`), { label: 'Hipóteses v1 · dez/2026', validFrom, note: 'Valores de teste da proposta. Substituídos pela v2.', prices: { projeto: 6900, bancada: 10900, instrumentacao: 15900 } })
  batch.set(db.doc(`priceVersions/${PRICE_VERSION_V2}`), {
    label: 'custos reais · dez/2026',
    validFrom: v2From,
    note: 'Preços calculados sobre custos pesquisados em dez/2026, ocupação de 60% e margem de 15% (docs/CUSTOS.md). Substituídos pela v3.',
    prices: PRICES_V2,
    impressao3d: IMPRESSAO_3D,
  })
  batch.set(db.doc(`priceVersions/${PRICE_VERSION_V3}`), {
    label: 'planos e VIP · dez/2026',
    validFrom: v3From,
    note: 'Três planos (Projeto, Bancada e Instrumentação) e assinatura VIP. Substituídos pela v4.',
    prices: PRICES_V3,
    impressao3d: IMPRESSAO_3D,
    vip: VIP_V3,
  })
  batch.set(db.doc(`priceVersions/${PRICE_VERSION_ID}`), {
    label: 'execução e testes · dez/2026',
    validFrom: v4From,
    note: 'Dois planos: Projeto e Execução e Testes, com bancada completa (osciloscópio, gerador, LCR, ar quente, microscópio e insumos em cada bancada). VIP recalculado (docs/CUSTOS.md).',
    prices: PRICES_V4,
    impressao3d: IMPRESSAO_3D,
    vip: VIP_V4,
  })
  batch.set(db.doc('policies/v1-demo'), { ...POLICY, validFrom })
}

/** Equipamentos simulados de referência para o painel técnico (5 workstations, a impressora 3D e o nobreak). */
export const SIMULATED_DEVICES = [
  { id: 'sim-nobreak', kind: 'nobreak', name: 'Nobreak principal', location: 'Rack' },
  { id: 'sim-p2s', kind: 'impressora', name: 'Bambu Lab P2S (AMS 2 Pro)', location: 'Área de fabricação' },
  ...['PC-01', 'PC-02', 'BC-01', 'BC-02', 'BC-03'].map((code) => ({ id: `sim-${code.toLowerCase()}`, kind: 'workstation', name: `Workstation ${code}`, location: `Estação ${code}` })),
] as const

export function simulatedDeviceDoc(d: (typeof SIMULATED_DEVICES)[number]) {
  return { kind: d.kind, name: d.name, location: d.location, simulated: true, tokenHash: null, tokenHint: null, lastSeenAt: null, reading: null, job: null, onBatterySince: null, createdAt: Date.now() }
}
