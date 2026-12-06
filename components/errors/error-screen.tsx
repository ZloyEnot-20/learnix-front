"use client"

import { Home, RotateCcw, TriangleAlert } from "lucide-react"
import { StatusScreen } from "@/components/status-screen"
import { useI18n } from "@/lib/i18n/i18n-provider"

export function ErrorScreen({ reset }: { reset: () => void }) {
  const { t } = useI18n()
  return (
    <StatusScreen
      code="500"
      icon={<TriangleAlert className="h-7 w-7" />}
      title={t("errors.somethingWrong")}
      description={t("errors.somethingWrongHint")}
      actions={[
        { label: t("errors.tryAgain"), onClick: () => reset(), icon: <RotateCcw className="h-4 w-4" /> },
        { label: t("errors.backHome"), href: "/", variant: "secondary", icon: <Home className="h-4 w-4" /> },
      ]}
    />
  )
}
