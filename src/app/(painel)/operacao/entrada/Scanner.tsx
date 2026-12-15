'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
import jsQR from 'jsqr'
import { Camera, CameraOff, CircleCheck, ScanLine } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Alert } from '@/components/ui/alert'
import { validatePassAction, type PassState } from './actions'

/** Lê o QR pela câmera (jsQR no próprio navegador) ou por texto colado; o servidor valida. */
export function Scanner() {
  const [state, action, pending] = useActionState<PassState, FormData>(validatePassAction, null)
  const [raw, setRaw] = useState('')
  const [camera, setCamera] = useState<'off' | 'on' | 'erro'>('off')
  const video = useRef<HTMLVideoElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const stream = useRef<MediaStream | null>(null)

  function stop() {
    stream.current?.getTracks().forEach((t) => t.stop())
    stream.current = null
    setCamera('off')
  }

  async function start() {
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
      setCamera('on')
    } catch {
      setCamera('erro')
    }
  }

  useEffect(() => {
    if (camera !== 'on' || !video.current || !stream.current) return
    const v = video.current
    v.srcObject = stream.current
    void v.play()
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    let raf = 0
    const tick = () => {
      if (v.readyState === v.HAVE_ENOUGH_DATA && ctx) {
        canvas.width = v.videoWidth
        canvas.height = v.videoHeight
        ctx.drawImage(v, 0, 0)
        const code = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)
        if (code?.data.startsWith('LAPLACE:')) {
          setRaw(code.data)
          stop()
          requestAnimationFrame(() => form.current?.requestSubmit())
          return
        }
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [camera])

  useEffect(() => () => stream.current?.getTracks().forEach((t) => t.stop()), [])

  const pass = state?.ok ? state.pass : null

  return (
    <div className="flex flex-col gap-5">
      <div className="overflow-hidden rounded-2xl border border-ink-line bg-ink-raised">
        {camera === 'on' ? (
          <video ref={video} muted playsInline className="aspect-[4/3] w-full bg-black object-cover" aria-label="Imagem da câmera para ler o QR code" />
        ) : (
          <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-3 p-6 text-center text-ink-muted">
            <ScanLine className="size-10" aria-hidden />
            <p>{camera === 'erro' ? 'A câmera não abriu. Libere o acesso no navegador ou cole o código abaixo.' : 'Abra a câmera e aponte para o QR code do cliente.'}</p>
          </div>
        )}
      </div>
      {camera === 'on' ? (
        <Button type="button" variant="outline" onClick={stop}><CameraOff aria-hidden /> Fechar câmera</Button>
      ) : (
        <Button type="button" onClick={start}><Camera aria-hidden /> Ler QR code</Button>
      )}

      <form ref={form} action={action} className="flex flex-col gap-2">
        <label htmlFor="passe" className="text-sm font-semibold">Ou cole o conteúdo do QR code</label>
        <div className="flex gap-2">
          <input id="passe" name="passe" value={raw} onChange={(e) => setRaw(e.target.value)} placeholder="LAPLACE:LAP-1001:…" className="min-w-0 flex-1 rounded-lg border border-ink-line bg-transparent px-3 py-2 font-mono text-sm" autoComplete="off" />
          <Button type="submit" variant="outline" disabled={pending || !raw}>Validar</Button>
        </div>
      </form>

      {state && !state.ok && <Alert tone="danger" title="Passe não aceito">{state.error}</Alert>}

      {pass && (
        <div className="rounded-2xl border border-turquesa/40 bg-ink-raised p-5">
          <p className="text-sm text-ink-muted">Reserva {pass.code}</p>
          <p className="mt-1 text-2xl">{pass.customerName}</p>
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-ink-muted">Estação</dt><dd className="font-semibold">{pass.stationName} ({pass.stationCode})</dd>
            <dt className="text-ink-muted">Diária</dt><dd>{pass.plan}</dd>
            {pass.resources.length > 1 && (<><dt className="text-ink-muted">Recursos</dt><dd>{pass.resources.map((r) => r.name).join(', ')}</dd></>)}
          </dl>
          {state?.ok && state.entered ? (
            <Alert tone="success" title="Entrada liberada" className="mt-4">Encaminhe {pass.customerName.split(' ')[0]} para a {pass.stationName}.</Alert>
          ) : pass.status === 'ja_entrou' ? (
            <Alert tone="info" title="Entrada já registrada" className="mt-4">Esta pessoa já entrou hoje. A estação continua liberada.</Alert>
          ) : (
            <form action={action} className="mt-4">
              <input type="hidden" name="passe" value={raw} />
              <input type="hidden" name="confirmar" value="sim" />
              <p className="mb-3 text-sm text-ink-muted">Confira o documento com foto e confirme.</p>
              <Button type="submit" disabled={pending} className="w-full"><CircleCheck aria-hidden /> Liberar entrada</Button>
            </form>
          )}
        </div>
      )}
    </div>
  )
}
