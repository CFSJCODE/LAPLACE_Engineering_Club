import * as React from 'react'
import { Slot } from 'radix-ui'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

// Primário cobre com texto marinho profundo (5,2:1). Secundário turquesa com texto marinho (6,2:1).
const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md font-semibold transition-[background-color,box-shadow,transform,color] duration-150 ease-laplace select-none disabled:pointer-events-none disabled:opacity-55 aria-disabled:pointer-events-none aria-disabled:opacity-55 active:translate-y-px [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=size-])]:size-4',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground shadow-sm hover:bg-[#e3b58b] active:bg-[#c98f5c]',
        secondary: 'bg-secondary text-secondary-foreground shadow-sm hover:bg-[#1f6b7a] active:bg-[#134752]',
        'secondary-ink': 'bg-turquesa text-marinho shadow-sm hover:bg-[#a8e4de] active:bg-[#7cc9c2]',
        outline: 'border border-input bg-transparent text-card-foreground hover:bg-accent',
        'outline-ink': 'border border-ink-line bg-transparent text-ink-foreground hover:bg-ink-raised',
        ghost: 'text-card-foreground hover:bg-accent',
        'ghost-ink': 'text-ink-foreground hover:bg-ink-raised',
        destructive: 'bg-destructive text-destructive-foreground shadow-sm hover:bg-[#7a231c]',
        link: 'text-turquesa underline-offset-4 hover:underline',
      },
      size: {
        sm: 'h-9 px-3 text-sm',
        default: 'h-11 px-5 text-[0.95rem]',
        lg: 'h-13 px-7 text-base',
        icon: 'size-11',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
)

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'button'
  return <Comp data-slot="button" className={cn(buttonVariants({ variant, size, className }))} {...props} />
}

export { Button, buttonVariants }
