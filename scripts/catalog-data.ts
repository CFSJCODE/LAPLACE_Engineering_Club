// Catálogo da Laplace: expediente, diárias, preços, política e recursos.
// Usado pela carga do emulador (seed.ts) e pela carga do projeto real (seed-catalogo.ts).
import type { Firestore, WriteBatch } from 'firebase-admin/firestore'
import { WORKSTATION_REFERENCIA, MONITOR_REFERENCIA } from '../src/domain/workstation'

export const SOFTWARE = ['KiCad', 'FreeCAD', 'LTspice', 'Python', 'Arduino IDE']
const WS = `Workstation de referência ${WORKSTATION_REFERENCIA.modelo} com monitor ${MONITOR_REFERENCIA.modelo.replace(' Thunderbolt Hub', '')}`
const STATION_DESC = `${WS}, bancada antiestática, ferro de solda, fonte e multímetro.`

export const RESOURCES = [
  { code: 'BC-01', type: 'estacao', name: 'Bancada 01', description: STATION_DESC, maxTier: 3, restrictions: '' },
  { code: 'BC-02', type: 'estacao', name: 'Bancada 02', description: STATION_DESC, maxTier: 3, restrictions: '' },
  { code: 'BC-03', type: 'estacao', name: 'Bancada 03', description: STATION_DESC, maxTier: 3, restrictions: 'Sem exaustão dedicada: solda com fluxo sem chumbo apenas.' },
  { code: 'PC-01', type: 'estacao', name: 'Projeto 01', description: `${WS} para modelagem e simulação. Sem bancada.`, maxTier: 1, restrictions: 'Não comporta solda nem instrumentos.' },
  { code: 'PC-02', type: 'estacao', name: 'Projeto 02', description: `${WS} para modelagem e simulação. Sem bancada.`, maxTier: 1, restrictions: 'Não comporta solda nem instrumentos.' },
  { code: 'OSC-01', type: 'osciloscopio', name: 'Osciloscópio 01', description: 'Osciloscópio digital de 4 canais (único da unidade, compartilhado entre as bancadas).', maxTier: null, restrictions: 'Uso exclusivo por diária.' },
  { code: 'MIC-01', type: 'microscopio', name: 'Microscópio 01', description: 'Microscópio estéreo para inspeção de solda.', maxTier: null, restrictions: '' },
  { code: 'MIC-02', type: 'microscopio', name: 'Microscópio 02', description: 'Microscópio estéreo para inspeção de solda.', maxTier: null, restrictions: '' },
] as const
const TYPE_NAME: Record<string, string> = { estacao: 'Estação', osciloscopio: 'Osciloscópio', microscopio: 'Microscópio' }

export const PLANS = [
  {
    code: 'projeto', name: 'Projeto', tier: 1,
    purpose: 'Modelar, simular e programar',
    includes: ['Estação com workstation de referência e monitor ultrawide de 52"', 'KiCad, FreeCAD, LTspice, Python e Arduino IDE', 'Área de projeto durante todo o expediente'],
    requirements: [],
  },
  {
    code: 'bancada', name: 'Bancada', tier: 2,
    purpose: 'Montar, soldar e testar placas',
    includes: ['Tudo do plano Projeto', 'Bancada antiestática com ferro de solda e suporte', 'Fonte de bancada, multímetro e ferramentas manuais'],
    requirements: [],
  },
  {
    code: 'instrumentacao', name: 'Instrumentação', tier: 3,
    purpose: 'Medir sinais e inspecionar soldas',
    includes: ['Tudo do plano Bancada', 'Osciloscópio de 4 canais reservado para você', 'Microscópio estéreo reservado para você'],
    requirements: [{ type: 'osciloscopio', quantity: 1 }, { type: 'microscopio', quantity: 1 }],
  },
]

/** Tabela anterior (hipóteses da proposta), mantida para o histórico das reservas feitas com ela. */
export const PRICE_VERSION_V1 = 'v1-2026-12'
/** Tabela v2: custos reais pesquisados em dez/2026, mantida para o histórico. */
export const PRICE_VERSION_V2 = 'v2-2026-12'
export const PRICES_V2 = { projeto: 36900, bancada: 38900, instrumentacao: 40900 }
/** Tabela vigente: degraus que acompanham o custo e a escassez de cada plano, e assinatura VIP (docs/CUSTOS.md). */
export const PRICE_VERSION_ID = 'v3-2026-12'
export const PRICES_V3 = { projeto: 36900, bancada: 39900, instrumentacao: 45900 }
/** Assinaturas VIP: 6 diárias inclusas por ciclo mensal, até o plano Bancada. */
export const VIP_V3 = {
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
export function writeCatalog(db: Firestore, batch: WriteBatch, validFrom: number, v2From = validFrom + 1000, v3From = v2From + 1000) {
  batch.set(db.doc('settings/business'), { timezone: 'America/Sao_Paulo', opensAt: '09:00', closesAt: '18:00', openWeekdays: [1, 2, 3, 4, 5], horizonDays: 60, holdMinutes: Number(process.env.HOLD_MINUTES ?? 10), vipMaxMembers: 8 })
  for (const p of PLANS) batch.set(db.doc(`plans/${p.code}`), p)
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
  batch.set(db.doc(`priceVersions/${PRICE_VERSION_ID}`), {
    label: 'planos e VIP · dez/2026',
    validFrom: v3From,
    note: 'Degraus de R$ 30 e R$ 60 entre os planos (o osciloscópio é único e limita Instrumentação a uma diária por dia) e assinatura VIP mensal e anual (docs/CUSTOS.md).',
    prices: PRICES_V3,
    impressao3d: IMPRESSAO_3D,
    vip: VIP_V3,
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
