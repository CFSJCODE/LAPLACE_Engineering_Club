// Ponte local do LAPLACE: impressora Bambu Lab (modo LAN, MQTT) e nobreak (NUT) → /api/telemetria.
// Roda num computador sempre ligado da rede do laboratório (pode ser uma workstation).
// Variáveis: LAPLACE_URL, IMPRESSORA_IP, IMPRESSORA_SERIAL, IMPRESSORA_CODIGO (código de acesso LAN),
// IMPRESSORA_CHAVE, NUT_HOST (padrão 127.0.0.1), NUT_UPS (padrão "ups"), NOBREAK_CHAVE, ROLO_GRAMAS (padrão 1000).
import mqtt from 'mqtt'
import net from 'node:net'

const env = process.env
const URL_ = env.LAPLACE_URL ?? 'https://laplaceengineeringclub.vercel.app/api/telemetria'
const INTERVALO = 30_000

async function enviar(chave, reading) {
  const r = await fetch(URL_, { method: 'POST', headers: { authorization: `Bearer ${chave}`, 'content-type': 'application/json' }, body: JSON.stringify({ reading }) })
  if (!r.ok) console.error(new Date().toISOString(), 'envio recusado', r.status, await r.text())
}

/* ------------------------------ Impressora (Bambu Lab) ------------------------------ */

const ESTADO = { IDLE: 'ocioso', PREPARE: 'preparando', SLICING: 'preparando', RUNNING: 'imprimindo', PAUSE: 'pausado', FINISH: 'concluido', FAILED: 'falhou' }
const impressora = {} // estado acumulado: a impressora manda só o que mudou

function mesclar(alvo, novo) {
  for (const [k, v] of Object.entries(novo)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) mesclar((alvo[k] ??= {}), v)
    else alvo[k] = v
  }
}

function leituraImpressora() {
  const p = impressora
  if (!p.gcode_state) return null
  const ams = p.ams?.ams ?? []
  const atual = Number(p.ams?.tray_now ?? 255)
  const unidade = ams[Math.floor(atual / 4)]
  const rolo = unidade?.tray?.find((t) => Number(t.id) === atual % 4)
  const umidade = unidade?.humidity_raw != null ? Number(unidade.humidity_raw) : null
  const inicio = Number(p.gcode_start_time ?? 0)
  return {
    state: ESTADO[p.gcode_state] ?? 'ocioso',
    jobName: p.subtask_name || null,
    progress: Number(p.mc_percent ?? 0),
    // A Bambu informa o restante em minutos (conferir no firmware instalado; algumas versões antigas mandavam segundos).
    remainingMin: Number(p.mc_remaining_time ?? 0),
    startedAt: inicio > 0 ? new Date(inicio * 1000).toISOString() : null,
    layer: p.layer_num != null ? Number(p.layer_num) : null,
    totalLayers: p.total_layer_num != null ? Number(p.total_layer_num) : null,
    nozzleTempC: Number(p.nozzle_temper ?? 0),
    nozzleTargetC: p.nozzle_target_temper != null ? Number(p.nozzle_target_temper) : null,
    bedTempC: Number(p.bed_temper ?? 0),
    bedTargetC: p.bed_target_temper != null ? Number(p.bed_target_temper) : null,
    chamberTempC: p.chamber_temper != null ? Number(p.chamber_temper) : null,
    filament: rolo && rolo.tray_type
      ? {
          type: rolo.tray_type,
          color: rolo.tray_color ? `#${String(rolo.tray_color).slice(0, 6)}` : null,
          // remain = -1 quando o AMS não sabe (rolo sem etiqueta Bambu).
          remainPct: Number(rolo.remain) >= 0 ? Number(rolo.remain) : null,
          spoolWeightG: Number(rolo.tray_weight) > 0 ? Number(rolo.tray_weight) : Number(env.ROLO_GRAMAS ?? 1000),
          dryerTempC: unidade?.temp != null ? Number(unidade.temp) : null,
          humidityPct: Number.isFinite(umidade) ? umidade : null,
        }
      : null,
  }
}

if (env.IMPRESSORA_IP && env.IMPRESSORA_SERIAL && env.IMPRESSORA_CODIGO && env.IMPRESSORA_CHAVE) {
  const sn = env.IMPRESSORA_SERIAL
  const cli = mqtt.connect(`mqtts://${env.IMPRESSORA_IP}:8883`, { username: 'bblp', password: env.IMPRESSORA_CODIGO, rejectUnauthorized: false, reconnectPeriod: 5000 })
  cli.on('connect', () => {
    cli.subscribe(`device/${sn}/report`)
    cli.publish(`device/${sn}/request`, JSON.stringify({ pushing: { sequence_id: '0', command: 'pushall' } }))
    console.log('impressora conectada')
  })
  cli.on('message', (_t, msg) => {
    try {
      const m = JSON.parse(msg.toString())
      if (m.print) mesclar(impressora, m.print)
    } catch {}
  })
  cli.on('error', (e) => console.error('impressora:', e.message))
  setInterval(() => {
    const r = leituraImpressora()
    if (r) enviar(env.IMPRESSORA_CHAVE, r).catch((e) => console.error('impressora envio:', e.message))
  }, INTERVALO)
  // A cada 5 min pede o estado completo de novo, para não depender só das mudanças.
  setInterval(() => cli.connected && cli.publish(`device/${sn}/request`, JSON.stringify({ pushing: { sequence_id: '0', command: 'pushall' } })), 300_000)
}

/* ------------------------------------ Nobreak (NUT) ---------------------------------- */

function nut(host, ups) {
  return new Promise((resolve, reject) => {
    const s = net.createConnection({ host, port: 3493 })
    let buf = ''
    s.setTimeout(5000, () => { s.destroy(); reject(new Error('NUT sem resposta')) })
    s.on('data', (d) => {
      buf += d
      if (buf.includes('END LIST VAR') || buf.startsWith('ERR')) { s.end('LOGOUT\n'); s.destroy() }
    })
    s.on('close', () => {
      if (buf.startsWith('ERR')) return reject(new Error(buf.trim()))
      const vars = {}
      for (const linha of buf.split('\n')) {
        const m = linha.match(/^VAR \S+ (\S+) "(.*)"$/)
        if (m) vars[m[1]] = m[2]
      }
      resolve(vars)
    })
    s.on('error', reject)
    s.write(`LIST VAR ${ups}\n`)
  })
}

const num = (v) => (v == null || v === '' ? null : Number(v))

if (env.NOBREAK_CHAVE) {
  setInterval(async () => {
    try {
      const v = await nut(env.NUT_HOST ?? '127.0.0.1', env.NUT_UPS ?? 'ups')
      await enviar(env.NOBREAK_CHAVE, {
        status: v['ups.status'] ?? 'desconhecido',
        batteryPct: num(v['battery.charge']) ?? 0,
        runtimeS: num(v['battery.runtime']),
        inputVoltage: num(v['input.voltage']),
        outputVoltage: num(v['output.voltage']),
        loadPct: num(v['ups.load']),
        batteryVoltage: num(v['battery.voltage']),
        model: [v['device.mfr'] ?? v['ups.mfr'], v['device.model'] ?? v['ups.model']].filter(Boolean).join(' ') || undefined,
      })
    } catch (e) {
      console.error('nobreak:', e.message)
    }
  }, INTERVALO)
}

console.log('Ponte LAPLACE em execução. Ctrl+C para parar.')
