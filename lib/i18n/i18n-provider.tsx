"use client"

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react"
import { authApi } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import {
  translate,
  formatMoney,
  formatDate,
  formatRelativeTime,
  fillTemplate,
} from "./dictionaries"
import { DEFAULT_LOCALE, LOCALES, normalizeLocale, type Locale } from "./locales"

interface I18nContextValue {
  locale: Locale
  t: (key: string, vars?: Record<string, string | number>) => string
  setLocale: (locale: Locale) => Promise<void>
  formatMoney: (amount: number) => string
  formatDate: (value: string | Date) => string
  formatRelativeTime: (value: string | null | undefined) => string
  locales: readonly Locale[]
}

const I18nContext = createContext<I18nContextValue | undefined>(undefined)

export function I18nProvider({ children }: { children: ReactNode }) {
  const { user, refreshUser } = useAuth()
  const [locale, setLocaleState] = useState<Locale>(DEFAULT_LOCALE)

  useEffect(() => {
    if (user?.locale) setLocaleState(normalizeLocale(user.locale))
  }, [user?.locale])

  const setLocale = useCallback(
    async (next: Locale) => {
      setLocaleState(next)
      try {
        await authApi.updateMe({ locale: next })
        await refreshUser?.()
      } catch {
        // Keep UI locale even if save fails; user can retry.
      }
    },
    [refreshUser],
  )

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      t: (key, vars) => {
        const raw = translate(locale, key)
        return vars ? fillTemplate(raw, vars) : raw
      },
      setLocale,
      formatMoney: (amount) => formatMoney(amount, locale),
      formatDate: (value) => formatDate(value, locale),
      formatRelativeTime: (value) => formatRelativeTime(value, locale),
      locales: LOCALES,
    }),
    [locale, setLocale],
  )

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n() {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error("useI18n must be used within I18nProvider")
  return ctx
}
