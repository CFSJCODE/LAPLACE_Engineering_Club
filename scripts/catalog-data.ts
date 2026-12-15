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
  { code: 'projeto', name: 'Projeto', tier: 1, purpose: 'Planejar e modelar', includes: ['Workstation de referência', 'Monitor ultrawide de 52"', 'Área de projeto', 'Programas autorizados da estação'], requirements: [] },
  { code: 'bancada', name: 'Bancada', tier: 2, purpose: 'Montar e testar', includes: ['Tudo de Projeto', 'Ferro de solda com suporte', 'Ferramentas manuais', 'Fonte de bancada', 'Multímetro'], requirements: [] },
  { code: 'instrumentacao', name: 'Instrumentação', tier: 3, purpose: 'Medir e inspecionar', includes: ['Tudo de Bancada', 'Osciloscópio reservado', 'Microscópio reservado'], requirements: [{ type: 'osciloscopio', quantity: 1 }, { type: 'microscopio', quantity: 1 }] },
]

/** Tabela anterior (hipóteses da proposta), mantida para o histórico das reservas feitas com ela. */
export const PRICE_VERSION_V1 = 'v1-2026-12'
/** Tabela vigente: custos reais pesquisados em dez/2026 (ver docs/CUSTOS.md). */
export const PRICE_VERSION_ID = 'v2-2026-12'
export const PRICES_V2 = { projeto: 36900, bancada: 38900, instrumentacao: 40900 }
/** Impressão 3D sob orçamento: preparo + massa + tempo de máquina, em centavos. */
export const IMPRESSAO_3D = { preparo: 1200, porGrama: 20, porHora: 350, maquina: 'Bambu Lab P2S Combo (AMS 2 Pro)', materiais: 'PLA e PETG' }
export const POLICY = {
  version: 'v1-demo',
  summary: 'Política de demonstração: cancelando até 24 horas antes da abertura do dia, o valor é estornado integralmente. Depois disso, a diária não é reembolsada. Bloqueios não pagos podem ser cancelados a qualquer momento, sem custo.',
  fullRefundHoursBefore: 24,
}

/** Grava o catálogo no lote. Datas de vigência só valem na primeira gravação (validFrom fixo). */
export function writeCatalog(db: Firestore, batch: WriteBatch, validFrom: number, v2From = validFrom + 1000) {
  batch.set(db.doc('settings/business'), { timezone: 'America/Sao_Paulo', opensAt: '09:00', closesAt: '18:00', openWeekdays: [1, 2, 3, 4, 5], horizonDays: 60, holdMinutes: Number(process.env.HOLD_MINUTES ?? 10) })
  for (const p of PLANS) batch.set(db.doc(`plans/${p.code}`), p)
  for (const r of RESOURCES) {
    batch.set(db.doc(`resources/${r.code}`), { ...r, typeName: TYPE_NAME[r.type], isStation: r.type === 'estacao', software: r.type === 'estacao' ? SOFTWARE : [], active: true })
  }
  batch.set(db.doc(`priceVersions/${PRICE_VERSION_V1}`), { label: 'Hipóteses v1 · dez/2026', validFrom, note: 'Valores de teste da proposta. Substituídos pela v2.', prices: { projeto: 6900, bancada: 10900, instrumentacao: 15900 } })
  batch.set(db.doc(`priceVersions/${PRICE_VERSION_ID}`), {
    label: 'custos reais · dez/2026',
    validFrom: v2From,
    note: 'Preços calculados sobre custos pesquisados em dez/2026, ocupação de 60% e margem de 15% (docs/CUSTOS.md).',
    prices: PRICES_V2,
    impressao3d: IMPRESSAO_3D,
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
