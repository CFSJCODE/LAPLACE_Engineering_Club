import * as React from 'react'
import { cn } from '@/lib/utils'

/** Superfície de leitura (marinho elevado, borda discreta). Com `blur`, vira o cartão flutuante de vidro sobre o marinho. */
function Card({ className, blur = false, ...props }: React.ComponentProps<'div'> & { blur?: boolean }) {
  return (
    <div
      data-slot="card"
      className={cn(
        'flex flex-col gap-5 rounded-xl p-6',
        blur ? 'glass shadow-[0_20px_48px_-24px_rgba(0,0,0,0.6)]' : 'border border-ink-line bg-card text-card-foreground shadow-[0_12px_32px_-20px_rgba(0,0,0,0.7)]',
        className,
      )}
      {...props}
    />
  )
}

function CardHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="card-header" className={cn('flex flex-col gap-1.5', className)} {...props} />
}

function CardTitle({ className, ...props }: React.ComponentProps<'h3'>) {
  return <h3 data-slot="card-title" className={cn('font-heading text-xl font-bold', className)} {...props} />
}

function CardDescription({ className, ...props }: React.ComponentProps<'p'>) {
  return <p data-slot="card-description" className={cn('text-sm text-muted-foreground in-[.glass]:text-ink-muted', className)} {...props} />
}

function CardContent({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="card-content" className={cn('flex flex-col gap-4', className)} {...props} />
}

function CardFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="card-footer" className={cn('flex flex-wrap items-center gap-3', className)} {...props} />
}

export { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter }
