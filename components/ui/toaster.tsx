"use client"

import { Toast } from "@/components/tamagui/Toast"

/**
 * App toast host — Tamagui Toast (stacking, swipe, typed variants).
 * Driven via `toast()` / `useToast()` from `@/hooks/use-toast`.
 */
export function Toaster() {
  return (
    <Toast
      position="top-right"
      duration={4000}
      gap={10}
      visibleToasts={3}
      closeButton
      toastHeight={64}
    >
      <Toast.Viewport offset={16} width={380}>
        <Toast.List />
      </Toast.Viewport>
    </Toast>
  )
}
