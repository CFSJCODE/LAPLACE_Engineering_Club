'use client'

import * as React from 'react'
import { Tabs as TabsPrimitive } from 'radix-ui'
import { cn } from '@/lib/utils'

function Tabs({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return <TabsPrimitive.Root data-slot="tabs" className={cn('flex flex-col gap-4', className)} {...props} />
}

function TabsList({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) {
  return <TabsPrimitive.List data-slot="tabs-list" className={cn('flex gap-1 border-b border-border', className)} {...props} />
}

/** Aba ativa com sublinhado cobre que desliza (300ms). */
function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        'relative -mb-px px-4 py-2.5 text-sm font-bold text-muted-foreground transition-colors duration-300 ease-laplace hover:text-card-foreground',
        "after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:origin-left after:scale-x-0 after:bg-cobre-escuro after:transition-transform after:duration-300 after:ease-laplace after:content-['']",
        'data-[state=active]:text-card-foreground data-[state=active]:after:scale-x-100',
        className,
      )}
      {...props}
    />
  )
}

function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content data-slot="tabs-content" className={cn('animate-slide-in outline-none', className)} {...props} />
}

export { Tabs, TabsList, TabsTrigger, TabsContent }
