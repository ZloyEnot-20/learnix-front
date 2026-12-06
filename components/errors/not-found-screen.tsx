"use client"

import { Compass, Home } from "lucide-react"
import { StatusScreen } from "@/components/status-screen"
import { useI18n } from "@/lib/i18n/i18n-provider"

export function NotFoundScreen() {
  const { t } = useI18n()
  return (
    <StatusScreen
      code="404"
      icon={<Compass className="h-7 w-7" />}
      title={t("errors.pageNotFound")}
      description={t("errors.pageNotFoundHint")}
      actions={[
        { label: t("errors.backHome"), href: "/", icon: <Home className="h-4 w-4" /> },
        { label: t("errors.goDashboard"), href: "/dashboard", variant: "secondary" },
      ]}
    />
  )
}
