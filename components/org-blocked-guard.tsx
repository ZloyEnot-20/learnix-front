"use client"

import type { ReactNode } from "react"
import { Ban, LogOut } from "lucide-react"
import { useAuth } from "@/lib/auth-context"
import { StatusScreen } from "@/components/status-screen"
import { useI18n } from "@/lib/i18n/i18n-provider"

export function OrgBlockedGuard({ children }: { children: ReactNode }) {
  const { user, orgStatus, isLoading, logout } = useAuth()
  const { t } = useI18n()

  if (isLoading) return null

  if (user && orgStatus === "blocked") {
    return (
      <StatusScreen
        code="500"
        icon={<Ban className="h-7 w-7" />}
        title={t("org.blockedTitle")}
        description={t("org.blockedDesc")}
        actions={[
          {
            label: t("common.logOut"),
            onClick: () => logout(),
            icon: <LogOut className="h-4 w-4" />,
          },
        ]}
      />
    )
  }

  return <>{children}</>
}
