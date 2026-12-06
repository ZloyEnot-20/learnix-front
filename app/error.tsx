"use client"

import { useEffect } from "react"
import { ErrorScreen } from "@/components/errors/error-screen"

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    // Surface for debugging without leaking details to the user.
    console.error(error)
  }, [error])

  return <ErrorScreen reset={reset} />
}
