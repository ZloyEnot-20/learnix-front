"use client"

import type { ReactNode } from "react"
import { usePathname } from "next/navigation"
import { useAuth } from "@/lib/auth-context"
import { StudentWebUnavailableScreen } from "@/components/student-web-unavailable-screen"
import { stripLocaleFromPath } from "@/lib/i18n/path-locale"

const PUBLIC_PATHS = ["/privacy", "/login", "/register"]

export function StudentWebBlockedGuard({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const appPath = stripLocaleFromPath(pathname || "/")
  const { user, isLoading, logout } = useAuth()

  if (isLoading) return null

  if (PUBLIC_PATHS.some((path) => appPath === path || appPath.startsWith(`${path}/`))) {
    return <>{children}</>
  }

  if (user?.type === "student") {
    return <StudentWebUnavailableScreen onSignOut={() => logout()} />
  }

  return <>{children}</>
}
