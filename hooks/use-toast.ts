'use client'

import type { ReactNode } from 'react'
import { toast as tamaguiToast } from '@tamagui/toast'

export type ToastVariant = 'default' | 'success' | 'warning' | 'destructive'

export type ToastInput = {
  title?: ReactNode
  description?: ReactNode
  variant?: ToastVariant
  /** Pass `Infinity` to keep toast until close / action. */
  duration?: number
  icon?: ReactNode
  actionLabel?: string
  onAction?: () => void
  /** Legacy Radix ToastAction element — label + onClick are extracted. */
  action?: ReactNode
}

function extractAction(action: ReactNode): { label?: string; onClick?: () => void } {
  if (!action || typeof action !== 'object' || !('props' in action)) return {}
  const props = (action as { props?: Record<string, unknown> }).props ?? {}
  const label =
    typeof props.children === 'string'
      ? props.children
      : typeof props.altText === 'string'
        ? props.altText
        : undefined
  const onClick = typeof props.onClick === 'function' ? (props.onClick as () => void) : undefined
  return { label, onClick }
}

function toast(input: ToastInput | string) {
  if (typeof input === 'string') {
    return tamaguiToast(input)
  }

  const {
    title,
    description,
    variant = 'default',
    duration,
    icon,
    actionLabel,
    onAction,
    action,
  } = input

  const fromElement = extractAction(action)
  const label = actionLabel ?? fromElement.label
  const handleAction = onAction ?? fromElement.onClick

  const options = {
    description: description ?? undefined,
    duration,
    icon,
    action:
      label && handleAction
        ? {
            label,
            onClick: () => handleAction(),
          }
        : undefined,
  }

  const message = title ?? description ?? ''

  if (variant === 'destructive') return tamaguiToast.error(message, options)
  if (variant === 'warning') return tamaguiToast.warning(message, options)
  if (variant === 'success') return tamaguiToast.success(message, options)
  return tamaguiToast.success(message, options)
}

function useToast() {
  return {
    toast,
    dismiss: (id?: string | number) => tamaguiToast.dismiss(id),
    toasts: [] as unknown[],
  }
}

export { useToast, toast }
