"use client"

import { LogOut, Smartphone } from "lucide-react"
import { StatusScreen } from "@/components/status-screen"
import { useI18n } from "@/lib/i18n/i18n-provider"

interface StudentWebUnavailableScreenProps {
  onSignOut?: () => void
}

export function StudentWebUnavailableScreen({ onSignOut }: StudentWebUnavailableScreenProps) {
  const { t } = useI18n()

  return (
    <StatusScreen
      code="403"
      icon={<Smartphone className="h-7 w-7" />}
      title={t("webUnavailable.title")}
      description={t("webUnavailable.description")}
      actions={
        onSignOut
          ? [
              {
                label: t("common.logOut"),
                onClick: onSignOut,
                icon: <LogOut className="h-4 w-4" />,
              },
            ]
          : undefined
      }
    />
  )
}
