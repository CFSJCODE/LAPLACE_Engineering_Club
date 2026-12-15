import type { Metadata } from 'next'
import Link from 'next/link'
import { CircleCheck, CircleX, TriangleAlert, Plug, BatteryCharging, BatteryWarning, Printer, Monitor, Zap, WifiOff, FlaskConical } from 'lucide-react'
import { PageShell } from '@/components/layout/PageShell'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { LiveClock } from './LiveClock'
import { requireRole } from '@/server/session'
import { loadTechPanel, type DeviceCard, type PrinterCard, type UpsCard, type WorkstationCard } from '@/server/telemetry'
import { formatDuration, formatMass, type Severity } from '@/domain/telemetry'
import { cn } from '@/lib/utils'

export const metadata: Metadata = { title: 'Painel técnico' }
export const dynamic = 'force-dynamic'

const TZ = 'America/Sao_Paulo'
const hm = (ms: number) => new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(ms)
const dateOnly = (iso: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, dateStyle: 'short' }).format(new Date(iso))
const n1 = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
const pctFmt = (v: number) => `${n1(v)}%`

const PRINTER_STATE: Record<string, string> = { ocioso: 'Ociosa', preparando: 'Preparando', imprimindo: 'Imprimindo', pausado: 'Pausada', concluido: 'Concluída', falhou: 'Falhou', offline: 'Desligada' }

/* ------------------------------------ Peças ------------------------------------- */

function SeverityTag({ s, online = true }: { s: Severity; online?: boolean }) {
  if (!online) return <span className="inline-flex items-center gap-1.5 rounded-full border border-[#e8988d]/40 bg-[#3a1d22] px-2.5 py-0.5 text-xs font-bold text-[#f3c3bb]"><WifiOff className="size-3.5" aria-hidden /> Sem comunicação</span>
  const map = {
    ok: { icon: CircleCheck, label: 'Normal', cls: 'border-turquesa/30 bg-[#123a45] text-turquesa' },
    atencao: { icon: TriangleAlert, label: 'Atenção', cls: 'border-cobre/40 bg-[#2e2a2a] text-cobre' },
    critico: { icon: CircleX, label: 'Crítico', cls: 'border-[#e8988d]/40 bg-[#3a1d22] text-[#f3c3bb]' },
  }[s]
  return <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold', map.cls)}><map.icon className="size-3.5" aria-hidden /> {map.label}</span>
}

function Meter({ label, value, max = 100, display, tone }: { label: string; value: number | null; max?: number; display?: string; tone?: 'warn' | 'crit' }) {
  const pct = value === null ? 0 : Math.min(100, Math.max(0, (value / max) * 100))
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-mono">{value === null ? '—' : (display ?? pctFmt(value))}</span>
      </div>
      <div className="h-1.5 rounded-full bg-marinho" role="presentation">
        <div className={cn('h-1.5 rounded-full', tone === 'crit' ? 'bg-[#e8988d]' : tone === 'warn' ? 'bg-cobre' : 'bg-turquesa')} style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

function Row({ k, v, mono = true }: { k: string; v: React.ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-t border-ink-line py-1.5 text-sm first:border-t-0">
      <dt className="text-muted-foreground">{k}</dt>
      <dd className={cn('text-right', mono && 'font-mono')}>{v}</dd>
    </div>
  )
}

function Header({ d, icon: Icon }: { d: DeviceCard; icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }> }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="flex items-center gap-3">
        <Icon className="size-5 text-cobre" aria-hidden />
        <div>
          <h3 className="text-lg font-bold leading-tight">{d.name}</h3>
          <p className="text-xs text-muted-foreground">{d.location}{d.simulated && ' · dados simulados'}</p>
        </div>
      </div>
      <SeverityTag s={d.severity} online={d.online} />
    </div>
  )
}

function Alerts({ d }: { d: DeviceCard }) {
  if (!d.alerts.length) return null
  return (
    <ul className="flex flex-col gap-1">
      {d.alerts.map((a) => (
        <li key={a.message} className={cn('flex items-start gap-2 text-sm', a.severity === 'critico' ? 'text-[#f3c3bb]' : 'text-cobre')}>
          {a.severity === 'critico' ? <CircleX className="mt-0.5 size-4 shrink-0" aria-hidden /> : <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />}
          {a.message}
        </li>
      ))}
    </ul>
  )
}

const tempTone = (v: number | null, warn: number, crit: number) => (v === null ? undefined : v >= crit ? 'crit' : v >= warn ? 'warn' : undefined)

/* ------------------------------------ Cartões ------------------------------------ */

function UpsPanel({ d }: { d: UpsCard }) {
  const r = d.reading
  const v = d.view
  return (
    <Card className={cn('gap-4', v?.onBattery && 'border-[#e8988d]/60')}>
      <Header d={d} icon={Zap} />
      {!r || !v ? (
        <p className="text-sm text-muted-foreground">Sem leituras ainda.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-4">
            <p className={cn('flex items-center gap-2 text-xl font-bold', v.onBattery ? 'text-[#f3c3bb]' : 'text-turquesa')}>
              {v.onBattery ? <BatteryWarning className="size-6" aria-hidden /> : <Plug className="size-6" aria-hidden />}
              {v.label}
            </p>
            {v.onBattery && d.onBatterySince && <p className="text-sm text-muted-foreground">desde {hm(d.onBatterySince)}</p>}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-3">
              <Meter label="Bateria" value={r.batteryPct} tone={r.batteryPct <= 20 ? 'crit' : r.batteryPct <= 50 ? 'warn' : undefined} />
              <Meter label="Carga do nobreak" value={r.loadPct} tone={r.loadPct !== null && r.loadPct >= 80 ? 'warn' : undefined} />
            </div>
            <dl>
              <Row k="Carregando" v={v.charging ? <span className="inline-flex items-center gap-1"><BatteryCharging className="size-4 text-turquesa" aria-hidden /> Sim</span> : 'Não'} />
              <Row k="Autonomia estimada" v={r.runtimeS === null ? '—' : formatDuration(r.runtimeS / 60)} />
              <Row k="Tensão de entrada" v={r.inputVoltage === null ? '—' : `${n1(r.inputVoltage)} V`} />
              <Row k="Tensão de saída" v={r.outputVoltage === null ? '—' : `${n1(r.outputVoltage)} V`} />
              <Row k="Tensão da bateria" v={r.batteryVoltage === null ? '—' : `${n1(r.batteryVoltage)} V`} />
              <Row k="Estado informado" v={r.status} />
            </dl>
          </div>
        </>
      )}
      <Alerts d={d} />
    </Card>
  )
}

function PrinterPanel({ d, now }: { d: PrinterCard; now: number }) {
  const r = d.reading
  const v = d.view
  const f = r?.filament
  return (
    <Card className="gap-4">
      <Header d={d} icon={Printer} />
      {!r || !v ? (
        <p className="text-sm text-muted-foreground">Sem leituras ainda.</p>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-xl font-bold">{PRINTER_STATE[r.state]}{r.jobName && <span className="ml-2 text-base font-semibold text-muted-foreground">{r.jobName}</span>}</p>
              {v.printing && <p className="font-mono text-2xl text-cobre">{pctFmt(r.progress)}</p>}
            </div>
            {v.printing && (
              <div className="h-2.5 rounded-full bg-marinho" role="progressbar" aria-valuenow={Math.round(r.progress)} aria-valuemin={0} aria-valuemax={100} aria-label="Progresso da impressão">
                <div className="h-2.5 rounded-full bg-cobre" style={{ width: `${r.progress}%` }} />
              </div>
            )}
          </div>

          <div className="grid gap-x-8 gap-y-2 md:grid-cols-3">
            <dl>
              <p className="mb-1 text-xs font-bold text-ink-muted">Tempo</p>
              <Row k="Começou" v={v.startedAt ? hm(v.startedAt) : '—'} />
              <Row k="Agora" v={hm(now)} />
              <Row k="Decorrido" v={v.elapsedMin === null ? '—' : formatDuration(v.elapsedMin)} />
              <Row k="Falta" v={v.remainingMin === null ? '—' : formatDuration(v.remainingMin)} />
              <Row k="Previsão de término" v={v.etaAt ? hm(v.etaAt) : '—'} />
              <Row k="Camada" v={r.layer !== null && r.totalLayers ? `${r.layer} de ${r.totalLayers}` : '—'} />
            </dl>
            <dl>
              <p className="mb-1 text-xs font-bold text-ink-muted">Filamento</p>
              <Row
                k="Rolo"
                mono={false}
                v={f ? <span className="inline-flex items-center gap-2">{f.color && <span className="size-3 rounded-full border border-ink-line" style={{ background: f.color.startsWith('#') ? f.color.slice(0, 7) : `#${f.color.slice(0, 6)}` }} aria-hidden />}{f.type} · {formatMass(f.spoolWeightG)}</span> : '—'}
              />
              <Row k="Restante no rolo" v={v.spoolLeftG === null ? '—' : `${formatMass(v.spoolLeftG)} · ${pctFmt(v.spoolLeftPct!)}`} />
              <Row k="Gasto nesta impressão" v={v.usedG === null ? '—' : `${formatMass(v.usedG)} · ${pctFmt(v.usedPctOfSpool!)}`} />
              <Row k="Previsto até o fim" v={v.predictedLeftG === null ? '—' : `${formatMass(v.predictedLeftG)} · ${pctFmt(v.predictedLeftPctOfSpool!)}`} />
              <Row k="Total previsto do trabalho" v={v.predictedTotalG === null ? '—' : formatMass(v.predictedTotalG)} />
              <Row k="Umidade · temperatura" v={f ? `${f.humidityPct === null ? '—' : pctFmt(f.humidityPct)} · ${f.dryerTempC === null ? '—' : `${n1(f.dryerTempC)} °C`}` : '—'} />
            </dl>
            <dl>
              <p className="mb-1 text-xs font-bold text-ink-muted">Temperaturas</p>
              <Row k="Bico" v={`${n1(r.nozzleTempC)} °C${r.nozzleTargetC ? ` / ${n1(r.nozzleTargetC)}` : ''}`} />
              <Row k="Mesa" v={`${n1(r.bedTempC)} °C${r.bedTargetC ? ` / ${n1(r.bedTargetC)}` : ''}`} />
              <Row k="Câmara" v={r.chamberTempC === null ? '—' : `${n1(r.chamberTempC)} °C`} />
            </dl>
          </div>
          {v.printing && v.predictedTotalG === null && f?.remainPct != null && <p className="text-xs text-muted-foreground">A previsão de filamento aparece a partir de 3% de progresso.</p>}
          {f && f.remainPct === null && <p className="text-xs text-muted-foreground">O AMS só informa o restante de rolos Bambu com etiqueta. Para outros rolos, o gasto não é estimado.</p>}
        </>
      )}
      <Alerts d={d} />
    </Card>
  )
}

function WorkstationPanel({ d, now }: { d: WorkstationCard; now: number }) {
  const r = d.reading
  return (
    <Card className="gap-4">
      <Header d={d} icon={Monitor} />
      {!r ? (
        <p className="text-sm text-muted-foreground">Sem leituras ainda.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Meter label="CPU" value={r.cpuLoad} />
            <Meter label="Temp. CPU" value={r.cpuTempC} max={105} display={r.cpuTempC === null ? undefined : `${n1(r.cpuTempC)} °C`} tone={tempTone(r.cpuTempC, 85, 95)} />
            <Meter label="GPU" value={r.gpuLoad} />
            <Meter label="Temp. GPU" value={r.gpuTempC} max={100} display={r.gpuTempC === null ? undefined : `${n1(r.gpuTempC)} °C`} tone={tempTone(r.gpuTempC, 83, 90)} />
            <Meter label="Memória" value={r.ramUsedGB} max={r.ramTotalGB} display={`${n1(r.ramUsedGB)} de ${n1(r.ramTotalGB)} GB`} />
            <Meter
              label="Memória de vídeo"
              value={r.gpuMemUsedMB}
              max={r.gpuMemTotalMB ?? 1}
              display={r.gpuMemUsedMB === null || r.gpuMemTotalMB === null ? undefined : `${n1(r.gpuMemUsedMB / 1024)} de ${n1(r.gpuMemTotalMB / 1024)} GB`}
            />
          </div>
          <dl>
            <Row k="Disco livre" v={`${n1(r.diskFreeGB)} de ${n1(r.diskTotalGB)} GB`} />
            <Row k="Ligada há" v={formatDuration(r.uptimeS / 60)} />
            <Row k="Sistema" mono={false} v={`${r.osName} (${r.osBuild})`} />
            <Row k="Windows instalado em" v={dateOnly(r.osInstalledAt)} />
            <Row k="Última atualização" v={r.lastUpdateAt ? `${dateOnly(r.lastUpdateAt)} · há ${Math.floor((now - Date.parse(r.lastUpdateAt)) / 86_400_000)} d` : '—'} />
          </dl>
        </>
      )}
      <Alerts d={d} />
    </Card>
  )
}

/* ------------------------------------- Página ------------------------------------ */

export default async function TecnicoPage() {
  const user = await requireRole('/tecnico', ['operacao'])
  const p = await loadTechPanel(user)
  const ups = p.devices.filter((d): d is UpsCard => d.kind === 'nobreak')
  const printers = p.devices.filter((d): d is PrinterCard => d.kind === 'impressora')
  const ws = p.devices.filter((d): d is WorkstationCard => d.kind === 'workstation')
  const anySim = p.devices.some((d) => d.simulated)
  const count = (s: Severity) => p.devices.filter((d) => d.online && d.severity === s).length
  const offline = p.devices.filter((d) => !d.online).length

  return (
    <PageShell
      width="wide"
      title="Painel técnico"
      lead="Energia, impressora 3D e workstations em tempo real. Atualiza sozinho a cada 15 segundos."
      actions={user.role === 'admin' ? <Button asChild variant="outline-ink" size="sm"><Link href="/admin/equipamentos">Cadastrar equipamentos</Link></Button> : undefined}
    >
      <div className="flex flex-col gap-6">
        <LiveClock renderedAt={p.now} />
        {anySim && (
          <p className="flex items-start gap-2 rounded-lg border border-cobre/40 bg-[#2e2a2a] p-3 text-sm">
            <FlaskConical className="mt-0.5 size-4 shrink-0 text-cobre" aria-hidden />
            <span>Equipamentos marcados com “dados simulados” mostram leituras sintéticas: o laboratório ainda não está em operação. Ao cadastrar a chave de um equipamento real, ele passa a mostrar os dados do coletor.</span>
          </p>
        )}
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            { k: 'Normais', v: count('ok'), cls: 'text-turquesa' },
            { k: 'Em atenção', v: count('atencao'), cls: 'text-cobre' },
            { k: 'Críticos', v: count('critico'), cls: 'text-[#f3c3bb]' },
            { k: 'Sem comunicação', v: offline, cls: '' },
          ].map((x) => (
            <div key={x.k} className="rounded-xl border border-ink-line bg-ink-raised p-4">
              <dt className="text-xs font-semibold text-ink-muted">{x.k}</dt>
              <dd className={cn('font-mono text-2xl', x.v > 0 && x.cls)}>{x.v}</dd>
            </div>
          ))}
        </dl>

        {p.devices.length === 0 && <Card><p>Nenhum equipamento cadastrado.</p></Card>}

        {(ups.length > 0 || printers.length > 0) && (
          <section aria-labelledby="energia-fab" className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <h2 id="energia-fab" className="sr-only">Energia e impressão 3D</h2>
            <div className="flex flex-col gap-6">{ups.map((d) => <UpsPanel key={d.id} d={d} />)}</div>
            <div className="flex flex-col gap-6">{printers.map((d) => <PrinterPanel key={d.id} d={d} now={p.now} />)}</div>
          </section>
        )}

        {ws.length > 0 && (
          <section aria-labelledby="estacoes" className="flex flex-col gap-3">
            <h2 id="estacoes" className="text-xl">Workstations</h2>
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {ws.map((d) => <li key={d.id}><WorkstationPanel d={d} now={p.now} /></li>)}
            </ul>
          </section>
        )}

        <section aria-labelledby="eventos" className="flex flex-col gap-3">
          <h2 id="eventos" className="text-xl">Eventos recentes</h2>
          {p.events.length === 0 ? (
            <p className="text-sm text-ink-muted">Nenhum evento registrado. Quedas de energia, retornos e início ou fim de impressões dos equipamentos reais aparecem aqui.</p>
          ) : (
            <Card className="gap-0 py-2">
              <ul className="divide-y divide-ink-line">
                {p.events.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm">
                    <span><span className="font-semibold">{e.deviceName}:</span> {e.message}</span>
                    <time className="font-mono text-xs text-muted-foreground">{new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, dateStyle: 'short', timeStyle: 'short' }).format(e.createdAt)}</time>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </section>
      </div>
    </PageShell>
  )
}
