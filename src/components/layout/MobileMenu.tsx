'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { Menu, X } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** Menu recolhível abaixo de 900px. Fecha com Esc, ao navegar e ao clicar fora. */
export function MobileMenu({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const pathname = usePathname()
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => setOpen(false), [pathname])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    const onClick = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false)
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onClick)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onClick)
    }
  }, [open])

  return (
    <div ref={ref} className="lg:hidden">
      <Button variant="ghost-ink" size="icon" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
        {open ? <X aria-hidden /> : <Menu aria-hidden />}
        <span className="sr-only">{open ? 'Fechar menu' : 'Abrir menu'}</span>
      </Button>
      {open && (
        <div id={id} className="glass absolute inset-x-3 top-[calc(100%+6px)] z-40 animate-pop-in rounded-xl p-4">
          {children}
        </div>
      )}
    </div>
  )
}
