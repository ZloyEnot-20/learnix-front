"use client"

import { Check, ChevronDown } from "lucide-react"
import { useI18n } from "@/lib/i18n/i18n-provider"
import type { Locale } from "@/lib/i18n/locales"
import { isLocale } from "@/lib/i18n/locales"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

/** Fixed codes — never localized. */
const LOCALE_CODE: Record<Locale, string> = {
  uz: "uz",
  en: "eng",
  ru: "ru",
}

export function LanguageSwitcher({ className }: { className?: string }) {
  const { locale, setLocale, locales, t } = useI18n()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={t("common.language")}
          className={cn(
            "inline-flex h-9 cursor-pointer items-center gap-1 bg-transparent px-0 text-sm font-medium text-slate-800 shadow-none transition duration-150",
            "hover:text-slate-950",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-1",
            className,
          )}
        >
          <span className="underline underline-offset-4 decoration-slate-400">
            {LOCALE_CODE[locale]}
          </span>
          <ChevronDown className="h-3.5 w-3.5 text-slate-500" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[7.5rem] w-auto border-0 shadow-lg">
        <DropdownMenuLabel className="px-2 py-1 text-[11px] font-medium text-slate-500">
          {t("common.language")}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {locales.map((code) => {
          const active = code === locale
          return (
            <DropdownMenuItem
              key={code}
              className="cursor-pointer gap-2 px-2 py-1.5 text-sm"
              disabled={active}
              onSelect={() => {
                if (isLocale(code)) void setLocale(code)
              }}
            >
              <span className="flex-1 truncate">{LOCALE_CODE[code]}</span>
              {active ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
              ) : null}
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
