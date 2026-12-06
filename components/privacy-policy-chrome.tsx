"use client"

import Link from "next/link"
import { useI18n } from "@/lib/i18n/i18n-provider"

export function PrivacyPolicySignInLink({ className }: { className?: string }) {
  const { t } = useI18n()
  return (
    <Link href="/login" className={className}>
      {t("auth.signIn")}
    </Link>
  )
}

export function PrivacyPolicyHeading({ lastUpdated }: { lastUpdated: string }) {
  const { t } = useI18n()
  return (
    <div className="mb-8 space-y-3">
      <h1 className="text-3xl font-bold tracking-tight text-slate-900">{t("privacy.title")}</h1>
      <p className="text-sm text-muted-foreground">
        {t("privacy.lastUpdated", { date: lastUpdated })}
      </p>
    </div>
  )
}

export function PrivacyPolicyBackLink({ className }: { className?: string }) {
  const { t } = useI18n()
  return (
    <Link href="/login" className={className}>
      {t("privacy.backToSignIn")}
    </Link>
  )
}
