import { z } from 'zod'

/**
 * Monitoramento técnico: o que cada equipamento envia, como o painel interpreta e quando alerta.
 * Funções puras; o servidor só grava e lê.
 */

export const DEVICE_KINDS = ['workstation', 'impressora', 'nobreak'] as const
export type DeviceKind = (typeof DEVICE_KINDS)[number]

/** Sem leitura há mais que isso, o equipamento aparece como sem comunicação. */
export const OFFLINE_AFTER_MS = 3 * 60_000

/* ------------------------------------ Leituras ----------------------------------- */

const pct = z.number().min(0).max(100)
const temp = z.number().min(-40).max(150)
/** Bico e mesa da impressora passam de 150 °C. */
const hot = z.number().min(-40).max(400)
const iso = z.string().datetime({ offset: true })

export const workstationReading = z.object({
  cpuLoad: pct,
  cpuTempC: temp.nullable(),
  cpuName: z.string().max(120).optional(),
  gpuLoad: pct.nullable(),
  gpuTempC: temp.nullable(),
  gpuName: z.string().max(120).optional(),
  gpuMemUsedMB: z.number().min(0).nullable(),
  gpuMemTotalMB: z.number().min(0).nullable(),
  ramUsedGB: z.number().min(0),
  ramTotalGB: z.number().positive(),
  diskFreeGB: z.number().min(0),
  diskTotalGB: z.number().positive(),
  uptimeS: z.number().int().min(0),
  osName: z.string().max(120),
  osBuild: z.string().max(40),
  osInstalledAt: iso,
  lastUpdateAt: iso.nullable(),
})
export type WorkstationReading = z.infer<typeof workstationReading>

export const PRINTER_STATES = ['ocioso', 'preparando', 'imprimindo', 'pausado', 'concluido', 'falhou', 'offline'] as const
export type PrinterState = (typeof PRINTER_STATES)[number]

export const printerReading = z.object({
  state: z.enum(PRINTER_STATES),
  jobName: z.string().max(200).nullable(),
  progress: pct,
  remainingMin: z.number().min(0).max(60 * 24 * 14),
  /** Início informado pela impressora; sem ele, vale a primeira leitura imprimindo. */
  startedAt: iso.nullable().optional(),
  layer: z.number().int().min(0).nullable(),
  totalLayers: z.number().int().min(0).nullable(),
  nozzleTempC: hot,
  nozzleTargetC: hot.nullable(),
  bedTempC: hot,
  bedTargetC: hot.nullable(),
  chamberTempC: temp.nullable(),
  /** Rolo em uso no AMS. */
  filament: z.object({
    type: z.string().max(40),
    color: z.string().regex(/^#?[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/).nullable(),
    /** % restante informado pelo AMS (só para rolos Bambu com RFID). */
    remainPct: pct.nullable(),
    /** Peso líquido do rolo cheio, em gramas. */
    spoolWeightG: z.number().positive().max(5000),
    dryerTempC: temp.nullable(),
    humidityPct: pct.nullable(),
  }).nullable(),
})
export type PrinterReading = z.infer<typeof printerReading>

/** Estados do NUT (Network UPS Tools): OL na rede, OB na bateria, LB bateria baixa, CHRG carregando… */
export const upsReading = z.object({
  status: z.string().max(80),
  batteryPct: pct,
  runtimeS: z.number().min(0).nullable(),
  inputVoltage: z.number().min(0).max(400).nullable(),
  outputVoltage: z.number().min(0).max(400).nullable(),
  loadPct: pct.nullable(),
  batteryVoltage: z.number().min(0).max(400).nullable(),
  model: z.string().max(120).optional(),
})
export type UpsReading = z.infer<typeof upsReading>

export const READING_SCHEMA = { workstation: workstationReading, impressora: printerReading, nobreak: upsReading } as const

/* ------------------------------------ Formatos ------------------------------------ */

/** Massa em gramas; de 1000 g para cima, em kg com duas casas. */
export function formatMass(grams: number): string {
  if (Math.abs(grams) >= 1000) return `${(grams / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg`
  return `${Math.round(grams).toLocaleString('pt-BR')} g`
}

export function formatDuration(totalMin: number): string {
  const m = Math.max(0, Math.round(totalMin))
  const d = Math.floor(m / 1440)
  const h = Math.floor((m % 1440) / 60)
  const min = m % 60
  if (d > 0) return `${d} d ${h} h`
  if (h > 0) return `${h} h ${String(min).padStart(2, '0')} min`
  return `${min} min`
}

/* ----------------------------------- Impressora ---------------------------------- */

export type PrintJob = { name: string | null; startedAt: number; remainPctAtStart: number | null }

export type PrinterView = {
  printing: boolean
  startedAt: number | null
  elapsedMin: number | null
  remainingMin: number | null
  etaAt: number | null
  /** Filamento no rolo agora. */
  spoolLeftG: number | null
  spoolLeftPct: number | null
  /** Gasto desde o início do trabalho e previsão total e até o fim, em gramas e em % do rolo. */
  usedG: number | null
  predictedTotalG: number | null
  predictedLeftG: number | null
  usedPctOfSpool: number | null
  predictedLeftPctOfSpool: number | null
  /** O rolo não chega ao fim do trabalho. */
  runsOut: boolean
}

const ACTIVE: PrinterState[] = ['preparando', 'imprimindo', 'pausado']

/**
 * Previsão de filamento pelo rolo: o AMS informa o % restante; a diferença desde o início
 * do trabalho é o gasto, e o gasto dividido pelo progresso estima o total do trabalho.
 * Abaixo de 3% de progresso a estimativa ainda é instável e fica em branco.
 */
export function printerView(r: PrinterReading, job: PrintJob | null, now: number): PrinterView {
  const printing = ACTIVE.includes(r.state)
  const f = r.filament
  const spoolLeftPct = f?.remainPct ?? null
  const spoolLeftG = f && spoolLeftPct !== null ? (spoolLeftPct / 100) * f.spoolWeightG : null
  const startedAt = printing && job ? job.startedAt : null
  let usedG: number | null = null
  let predictedTotalG: number | null = null
  if (printing && f && job?.remainPctAtStart != null && spoolLeftPct !== null) {
    usedG = Math.max(0, ((job.remainPctAtStart - spoolLeftPct) / 100) * f.spoolWeightG)
    if (r.progress >= 3) predictedTotalG = usedG / (r.progress / 100)
  }
  const predictedLeftG = predictedTotalG !== null && usedG !== null ? Math.max(0, predictedTotalG - usedG) : null
  const ofSpool = (g: number | null) => (g !== null && f ? (g / f.spoolWeightG) * 100 : null)
  return {
    printing,
    startedAt,
    elapsedMin: startedAt ? (now - startedAt) / 60_000 : null,
    remainingMin: printing ? r.remainingMin : null,
    etaAt: printing ? now + r.remainingMin * 60_000 : null,
    spoolLeftG,
    spoolLeftPct,
    usedG,
    predictedTotalG,
    predictedLeftG,
    usedPctOfSpool: ofSpool(usedG),
    predictedLeftPctOfSpool: ofSpool(predictedLeftG),
    runsOut: predictedLeftG !== null && spoolLeftG !== null && predictedLeftG > spoolLeftG,
  }
}

/** Atualiza o trabalho em andamento a cada leitura: começa quando a impressora passa a imprimir outro arquivo. */
export function nextJob(prev: PrintJob | null, r: PrinterReading, now: number): PrintJob | null {
  if (!ACTIVE.includes(r.state)) return null
  if (prev && prev.name === r.jobName) return prev
  const started = r.startedAt ? Date.parse(r.startedAt) : now
  return { name: r.jobName, startedAt: Math.min(started, now), remainPctAtStart: r.filament?.remainPct ?? null }
}

/* ------------------------------------- Nobreak ----------------------------------- */

export type UpsView = {
  onBattery: boolean
  charging: boolean
  lowBattery: boolean
  replaceBattery: boolean
  overload: boolean
  label: string
}

export function upsView(r: UpsReading): UpsView {
  const flags = new Set(r.status.toUpperCase().split(/\s+/).filter(Boolean))
  const onBattery = flags.has('OB')
  const charging = flags.has('CHRG') || (!onBattery && flags.has('OL') && r.batteryPct < 100 && !flags.has('DISCHRG'))
  const lowBattery = flags.has('LB')
  return {
    onBattery,
    charging,
    lowBattery,
    replaceBattery: flags.has('RB'),
    overload: flags.has('OVER'),
    label: onBattery ? (lowBattery ? 'Na bateria, carga baixa' : 'Na bateria (sem energia da rede)') : flags.has('OL') ? (charging ? 'Na rede, carregando' : 'Na rede') : flags.has('OFF') ? 'Desligado' : 'Estado desconhecido',
  }
}

/* ------------------------------------- Alertas ----------------------------------- */

export type Severity = 'ok' | 'atencao' | 'critico'
export type Alert = { severity: Exclude<Severity, 'ok'>; message: string }

export const LIMITS = {
  cpuTemp: { atencao: 85, critico: 95 },
  gpuTemp: { atencao: 83, critico: 90 },
  diskFreePct: { atencao: 10, critico: 5 },
  /** PLA e PETG absorvem umidade: acima disso, secar o rolo antes de imprimir. */
  filamentHumidity: { atencao: 30, critico: 45 },
  ups: { bateria: { atencao: 50, critico: 20 } },
  /** Windows sem atualização há mais de 45 dias. */
  updateDays: 45,
}

export function workstationAlerts(r: WorkstationReading, now: number): Alert[] {
  const a: Alert[] = []
  const level = (v: number | null, l: { atencao: number; critico: number }, what: string) => {
    if (v === null) return
    if (v >= l.critico) a.push({ severity: 'critico', message: `${what} em ${Math.round(v)} °C` })
    else if (v >= l.atencao) a.push({ severity: 'atencao', message: `${what} em ${Math.round(v)} °C` })
  }
  level(r.cpuTempC, LIMITS.cpuTemp, 'Processador')
  level(r.gpuTempC, LIMITS.gpuTemp, 'Placa de vídeo')
  const freePct = (r.diskFreeGB / r.diskTotalGB) * 100
  if (freePct < LIMITS.diskFreePct.critico) a.push({ severity: 'critico', message: `Disco com ${Math.round(freePct)}% livre` })
  else if (freePct < LIMITS.diskFreePct.atencao) a.push({ severity: 'atencao', message: `Disco com ${Math.round(freePct)}% livre` })
  if (r.lastUpdateAt && now - Date.parse(r.lastUpdateAt) > LIMITS.updateDays * 86_400_000) {
    a.push({ severity: 'atencao', message: `Windows sem atualização há ${Math.floor((now - Date.parse(r.lastUpdateAt)) / 86_400_000)} dias` })
  }
  return a
}

export function printerAlerts(r: PrinterReading, v: PrinterView): Alert[] {
  const a: Alert[] = []
  if (r.state === 'falhou') a.push({ severity: 'critico', message: 'A impressão falhou' })
  if (r.state === 'pausado') a.push({ severity: 'atencao', message: 'Impressão pausada' })
  if (v.runsOut) a.push({ severity: 'critico', message: 'O filamento do rolo não deve chegar ao fim da impressão' })
  const h = r.filament?.humidityPct ?? null
  if (h !== null && h >= LIMITS.filamentHumidity.critico) a.push({ severity: 'critico', message: `Filamento com umidade de ${Math.round(h)}%: secar antes de imprimir` })
  else if (h !== null && h >= LIMITS.filamentHumidity.atencao) a.push({ severity: 'atencao', message: `Filamento com umidade de ${Math.round(h)}%` })
  return a
}

export function upsAlerts(r: UpsReading, v: UpsView): Alert[] {
  const a: Alert[] = []
  if (v.onBattery) a.push({ severity: 'critico', message: 'Queda de energia: o nobreak está alimentando o laboratório' })
  if (v.lowBattery || r.batteryPct <= LIMITS.ups.bateria.critico) a.push({ severity: 'critico', message: `Bateria em ${Math.round(r.batteryPct)}%` })
  else if (r.batteryPct <= LIMITS.ups.bateria.atencao) a.push({ severity: 'atencao', message: `Bateria em ${Math.round(r.batteryPct)}%` })
  if (v.replaceBattery) a.push({ severity: 'atencao', message: 'O nobreak pede troca de bateria' })
  if (v.overload) a.push({ severity: 'critico', message: 'Nobreak em sobrecarga' })
  return a
}

export function worst(alerts: Alert[]): Severity {
  return alerts.some((x) => x.severity === 'critico') ? 'critico' : alerts.length ? 'atencao' : 'ok'
}
