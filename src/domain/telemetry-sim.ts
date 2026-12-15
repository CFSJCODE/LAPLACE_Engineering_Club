import type { PrintJob, PrinterReading, UpsReading, WorkstationReading } from './telemetry'

/**
 * Leituras sintéticas para equipamentos marcados como simulados (o espaço ainda não opera).
 * Determinísticas: dependem só do equipamento e do relógio, então a página se mexe sem gravar nada.
 */

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return (h >>> 0) / 2 ** 32
}

const wave = (now: number, periodMin: number, phase: number) => Math.sin((now / 60_000 / periodMin) * 2 * Math.PI + phase * 2 * Math.PI)
const r1 = (v: number) => Math.round(v * 10) / 10

export function simWorkstation(id: string, now: number): WorkstationReading {
  const s = hash(id)
  const busy = 0.5 + 0.5 * wave(now, 37, s)
  const cpuLoad = 8 + 70 * busy * (0.7 + 0.3 * wave(now, 3, s * 3))
  const gpuLoad = 5 + 80 * Math.max(0, wave(now, 53, s + 0.3))
  const day = 86_400_000
  return {
    cpuLoad: r1(Math.min(100, Math.max(0, cpuLoad))),
    cpuTempC: r1(38 + cpuLoad * 0.45),
    cpuName: 'Intel Core Ultra 9 285',
    gpuLoad: r1(gpuLoad),
    gpuTempC: r1(34 + gpuLoad * 0.42),
    gpuName: 'NVIDIA RTX PRO 4000 Blackwell',
    gpuMemUsedMB: Math.round(1200 + gpuLoad * 180),
    gpuMemTotalMB: 24_576,
    ramUsedGB: r1(9 + 30 * busy),
    ramTotalGB: 64,
    diskFreeGB: r1(3400 - s * 900),
    diskTotalGB: 3726,
    uptimeS: Math.floor(((now / 1000) % (3 * 86_400)) + s * 3600),
    osName: 'Windows 11 Pro for Workstations',
    osBuild: '26200.7462',
    osInstalledAt: new Date(Date.UTC(2026, 10, 3 + Math.floor(s * 20), 14, 0)).toISOString(),
    lastUpdateAt: new Date(now - (2 + Math.floor(s * 9)) * day).toISOString(),
  }
}

const CYCLE = 6 * 60 // min: 4 h imprimindo, 20 min concluído, o resto ocioso
const JOB = 240
const JOB_GRAMS = 186

export function simPrinter(id: string, now: number): { reading: PrinterReading; job: PrintJob | null } {
  const s = hash(id)
  const t = (now / 60_000 + s * CYCLE) % CYCLE
  const cycleStart = now - t * 60_000
  const cycleNo = Math.floor((now / 60_000 + s * CYCLE) / CYCLE)
  const spool = 1000
  const startPct = 92 - ((cycleNo * 19) % 70) // o rolo vai esvaziando e é trocado
  const humidity = r1(17 + 4 * wave(now, 180, s))
  const base = {
    nozzleTargetC: null,
    bedTargetC: null,
    chamberTempC: r1(27 + 2 * wave(now, 90, s)),
    layer: null,
    totalLayers: null,
    startedAt: null,
  }
  if (t < JOB) {
    const progress = (t / JOB) * 100
    const remainPct = startPct - ((JOB_GRAMS * progress) / 100 / spool) * 100
    return {
      reading: {
        ...base,
        state: 'imprimindo',
        jobName: `Suporte de sonda ${String.fromCharCode(65 + (cycleNo % 6))}.3mf`,
        progress: r1(progress),
        remainingMin: Math.round(JOB - t),
        startedAt: new Date(cycleStart).toISOString(),
        layer: Math.round(progress * 3.12),
        totalLayers: 312,
        nozzleTempC: r1(219 + wave(now, 1, s)),
        nozzleTargetC: 220,
        bedTempC: r1(64.6 + 0.4 * wave(now, 2, s)),
        bedTargetC: 65,
        filament: { type: 'PETG', color: '#195966', remainPct: r1(remainPct), spoolWeightG: spool, dryerTempC: r1(30 + wave(now, 60, s)), humidityPct: humidity },
      },
      job: { name: null, startedAt: cycleStart, remainPctAtStart: startPct },
    }
  }
  const done = t < JOB + 20
  const remainPct = startPct - (JOB_GRAMS / spool) * 100
  return {
    reading: {
      ...base,
      state: done ? 'concluido' : 'ocioso',
      jobName: done ? `Suporte de sonda ${String.fromCharCode(65 + (cycleNo % 6))}.3mf` : null,
      progress: done ? 100 : 0,
      remainingMin: 0,
      nozzleTempC: done ? r1(120 - (t - JOB) * 4) : r1(26 + wave(now, 30, s)),
      bedTempC: done ? r1(60 - (t - JOB) * 1.5) : r1(26 + wave(now, 30, s)),
      filament: { type: 'PETG', color: '#195966', remainPct: r1(remainPct), spoolWeightG: spool, dryerTempC: r1(29 + wave(now, 60, s)), humidityPct: humidity },
    },
    job: null,
  }
}

/** Uma queda simulada de 6 minutos a cada 12 horas, para o painel mostrar o nobreak em operação. */
export function simUps(id: string, now: number): UpsReading {
  const s = hash(id)
  const t = (now / 60_000 + s * 720) % 720
  const outage = t < 6
  const recharge = !outage && t < 60
  const battery = outage ? 100 - t * 6 : recharge ? Math.min(100, 64 + (t - 6) * 0.8) : 100
  const load = r1(38 + 6 * wave(now, 20, s))
  return {
    status: outage ? 'OB DISCHRG' : recharge && battery < 100 ? 'OL CHRG' : 'OL',
    batteryPct: r1(battery),
    runtimeS: Math.round((battery / 100) * 1500 * (45 / load)),
    inputVoltage: outage ? 0 : r1(127 + 2 * wave(now, 7, s)),
    outputVoltage: r1(120 + wave(now, 5, s)),
    loadPct: load,
    batteryVoltage: r1(24 + (battery - 50) * 0.06),
    model: 'Nobreak senoidal 3 kVA (simulado)',
  }
}
