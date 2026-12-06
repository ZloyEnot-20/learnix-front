"use client"

import { useI18n } from "@/lib/i18n/i18n-provider"
import type { Locale } from "@/lib/i18n/locales"
import { cn } from "@/lib/utils"

const LABELS: Record<Locale, string> = {
  uz: "UZ",
  ru: "RU",
  en: "EN",
}

export function LanguageSwitcher({ className }: { className?: string }) {
  const { locale, setLocale, locales, t } = useI18n()

  return (
    <div
      className={cn(
        "inline-flex items-center gap-0.5 rounded-md border bg-background p-0.5 text-xs",
        className,
      )}
      role="group"
      aria-label={t("common.language")}
    >
      {locales.map((code) => (
        <button
          key={code}
          type="button"
          onClick={() => void setLocale(code)}
          className={cn(
            "rounded px-2 py-1 font-medium transition-colors",
            locale === code
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {LABELS[code]}
        </button>
      ))}
    </div>
  )
}
