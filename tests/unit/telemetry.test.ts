import { describe, expect, it } from 'vitest'
import { formatMass, formatDuration, printerView, nextJob, upsView, upsAlerts, workstationAlerts, printerAlerts, READING_SCHEMA, type PrinterReading } from '@/domain/telemetry'
import { simPrinter, simUps, simWorkstation } from '@/domain/telemetry-sim'

const printing: PrinterReading = {
  state: 'imprimindo',
  jobName: 'peca.3mf',
  progress: 40,
  remainingMin: 90,
  startedAt: null,
  layer: 100,
  totalLayers: 250,
  nozzleTempC: 220,
  nozzleTargetC: 220,
  bedTempC: 65,
  bedTargetC: 65,
  chamberTempC: 28,
  filament: { type: 'PETG', color: '#195966', remainPct: 50, spoolWeightG: 1000, dryerTempC: 30, humidityPct: 20 },
}

describe('formatos', () => {
  it('massa em g até 999 e em kg a partir de 1000', () => {
    expect(formatMass(999.4)).toBe('999 g')
    expect(formatMass(1000)).toBe('1,00 kg')
    expect(formatMass(1250)).toBe('1,25 kg')
  })
  it('duração em min, h e dias', () => {
    expect(formatDuration(45)).toBe('45 min')
    expect(formatDuration(125)).toBe('2 h 05 min')
    expect(formatDuration(1500)).toBe('1 d 1 h')
  })
})

describe('impressora', () => {
  it('estima gasto, total, restante e previsão de término pelo rolo', () => {
    const now = Date.UTC(2026, 11, 14, 15)
    const job = { name: 'peca.3mf', startedAt: now - 60 * 60_000, remainPctAtStart: 60 }
    const v = printerView(printing, job, now)
    expect(v.usedG).toBeCloseTo(100) // 60% → 50% de 1 kg
    expect(v.predictedTotalG).toBeCloseTo(250) // 100 g em 40%
    expect(v.predictedLeftG).toBeCloseTo(150)
    expect(v.spoolLeftG).toBeCloseTo(500)
    expect(v.usedPctOfSpool).toBeCloseTo(10)
    expect(v.predictedLeftPctOfSpool).toBeCloseTo(15)
    expect(v.elapsedMin).toBe(60)
    expect(v.etaAt).toBe(now + 90 * 60_000)
    expect(v.runsOut).toBe(false)
  })
  it('avisa quando o rolo não chega ao fim', () => {
    const r = { ...printing, filament: { ...printing.filament!, remainPct: 5 } }
    const v = printerView(r, { name: 'peca.3mf', startedAt: 0, remainPctAtStart: 25 }, 1)
    expect(v.runsOut).toBe(true)
    expect(printerAlerts(r, v).some((a) => a.severity === 'critico')).toBe(true)
  })
  it('novo trabalho começa ao trocar de arquivo e termina fora de impressão', () => {
    const a = nextJob(null, printing, 1000)
    expect(a).toEqual({ name: 'peca.3mf', startedAt: 1000, remainPctAtStart: 50 })
    expect(nextJob(a, { ...printing, filament: { ...printing.filament!, remainPct: 40 } }, 5000)).toBe(a)
    expect(nextJob(a, { ...printing, jobName: 'outra.3mf' }, 9000)?.startedAt).toBe(9000)
    expect(nextJob(a, { ...printing, state: 'concluido' }, 9000)).toBeNull()
  })
})

describe('nobreak', () => {
  it('interpreta os estados do NUT e alerta na queda de energia', () => {
    const ob = { status: 'OB DISCHRG', batteryPct: 80, runtimeS: 900, inputVoltage: 0, outputVoltage: 120, loadPct: 40, batteryVoltage: 25 }
    expect(upsView(ob)).toMatchObject({ onBattery: true, charging: false })
    expect(upsAlerts(ob, upsView(ob))[0]?.severity).toBe('critico')
    const chrg = { ...ob, status: 'OL CHRG', inputVoltage: 127 }
    expect(upsView(chrg)).toMatchObject({ onBattery: false, charging: true, label: 'Na rede, carregando' })
    expect(upsAlerts({ ...chrg, status: 'OL', batteryPct: 100 }, upsView({ ...chrg, status: 'OL', batteryPct: 100 }))).toEqual([])
  })
})

describe('workstation', () => {
  it('alerta temperatura, disco e Windows desatualizado', () => {
    const now = Date.UTC(2026, 11, 14)
    const r = { ...simWorkstation('PC-01', now), cpuTempC: 96, diskFreeGB: 100, diskTotalGB: 3726, lastUpdateAt: new Date(now - 60 * 86_400_000).toISOString() }
    const msgs = workstationAlerts(r, now).map((a) => a.message)
    expect(msgs).toContain('Processador em 96 °C')
    expect(msgs.some((m) => m.startsWith('Disco com'))).toBe(true)
    expect(msgs).toContain('Windows sem atualização há 60 dias')
  })
})

describe('simulação', () => {
  it('gera leituras válidas pelo mesmo contrato dos equipamentos reais', () => {
    for (let i = 0; i < 48; i++) {
      const now = Date.UTC(2026, 11, 14) + i * 17 * 60_000
      expect(READING_SCHEMA.workstation.safeParse(simWorkstation('PC-02', now)).success).toBe(true)
      expect(READING_SCHEMA.impressora.safeParse(simPrinter('P2S', now).reading).success).toBe(true)
      expect(READING_SCHEMA.nobreak.safeParse(simUps('UPS', now)).success).toBe(true)
    }
  })
})
