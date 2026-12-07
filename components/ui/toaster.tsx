'use client'

import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  type LucideIcon,
} from 'lucide-react'

import { useToast } from '@/hooks/use-toast'
import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from '@/components/ui/toast'
import { cn } from '@/lib/utils'

type ToastTone = 'default' | 'success' | 'warning' | 'destructive'

const TOAST_ICONS: Record<ToastTone, { icon: LucideIcon; className: string }> = {
  default: {
    icon: CheckCircle2,
    className: 'bg-emerald-500/10 text-emerald-600 ring-emerald-500/15',
  },
  success: {
    icon: CheckCircle2,
    className: 'bg-emerald-500/10 text-emerald-600 ring-emerald-500/15',
  },
  warning: {
    icon: AlertTriangle,
    className: 'bg-amber-500/10 text-amber-600 ring-amber-500/15',
  },
  destructive: {
    icon: AlertCircle,
    className: 'bg-rose-500/10 text-rose-600 ring-rose-500/15',
  },
}

function resolveTone(variant: ToastTone | null | undefined): ToastTone {
  if (variant === 'warning' || variant === 'destructive' || variant === 'success') {
    return variant
  }
  // App call sites use the default variant for success confirmations.
  return 'success'
}

export function Toaster() {
  const { toasts } = useToast()

  return (
    <ToastProvider duration={4000}>
      {toasts.map(function ({ id, title, description, action, variant, ...props }) {
        const tone = resolveTone(variant as ToastTone | undefined)
        const { icon: Icon, className: iconClassName } = TOAST_ICONS[tone]

        return (
          <Toast key={id} variant={tone} {...props}>
            <div className="flex w-full items-start gap-3">
              <span
                className={cn(
                  'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset',
                  iconClassName,
                )}
                aria-hidden="true"
              >
                <Icon className="h-[18px] w-[18px]" strokeWidth={2.25} />
              </span>
              <div className="grid min-w-0 flex-1 gap-0.5 py-0.5">
                {title && <ToastTitle>{title}</ToastTitle>}
                {description && (
                  <ToastDescription>{description}</ToastDescription>
                )}
              </div>
            </div>
            {action}
            <ToastClose />
          </Toast>
        )
      })}
      <ToastViewport />
    </ToastProvider>
  )
}
