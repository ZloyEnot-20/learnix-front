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
import { usePathname, useRouter } from "next/navigation"
import { authApi } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import {
  translate,
  formatMoney,
  formatDate,
  formatDateTime,
  formatRelativeTime,
  fillTemplate,
} from "./dictionaries"
import { DEFAULT_LOCALE, LOCALES, normalizeLocale, type Locale } from "./locales"
import {
  LOCALE_COOKIE,
  getLocaleFromPath,
  replacePathLocale,
  withLocale,
} from "./path-locale"

interface I18nContextValue {
  locale: Locale
  t: (key: string, vars?: Record<string, string | number>) => string
  setLocale: (locale: Locale) => Promise<void>
  /** Prefix a root-relative path with the active locale (`/admin` → `/uz/admin`). */
  localizePath: (path: string) => string
  formatMoney: (amount: number) => string
  formatDate: (value: string | Date) => string
  formatDateTime: (value: string | Date) => string
  formatRelativeTime: (value: string | null | undefined) => string
  locales: readonly Locale[]
}

const I18nContext = createContext<I18nContextValue | undefined>(undefined)

function writeLocaleCookie(locale: Locale) {
  if (typeof document === "undefined") return
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const { user, refreshUser } = useAuth()
  const pathname = usePathname() || "/"
  const router = useRouter()
  const pathLocale = getLocaleFromPath(pathname)
  const [locale, setLocaleState] = useState<Locale>(
    () => pathLocale ?? normalizeLocale(user?.locale) ?? DEFAULT_LOCALE,
  )

  // Prefer URL locale; fall back to the signed-in user's saved preference.
  useEffect(() => {
    if (pathLocale) {
      setLocaleState(pathLocale)
      writeLocaleCookie(pathLocale)
      if (typeof document !== "undefined") document.documentElement.lang = pathLocale
      return
    }
    if (user?.locale) {
      const next = normalizeLocale(user.locale)
      setLocaleState(next)
      writeLocaleCookie(next)
      if (typeof document !== "undefined") document.documentElement.lang = next
    }
  }, [pathLocale, user?.locale])

  const setLocale = useCallback(
    async (next: Locale) => {
      setLocaleState(next)
      writeLocaleCookie(next)
      if (typeof document !== "undefined") document.documentElement.lang = next

      const search = typeof window !== "undefined" ? window.location.search : ""
      const hash = typeof window !== "undefined" ? window.location.hash : ""
      const nextPath = `${replacePathLocale(pathname, next)}${search}${hash}`
      if (nextPath !== `${pathname}${search}${hash}`) {
        router.replace(nextPath)
      }

      try {
        await authApi.updateMe({ locale: next })
        await refreshUser?.()
      } catch {
        // Keep UI locale even if save fails; user can retry.
      }
    },
    [pathname, refreshUser, router],
  )

  const localizePath = useCallback((path: string) => withLocale(path, locale), [locale])

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      t: (key, vars) => {
        const raw = translate(locale, key)
        return vars ? fillTemplate(raw, vars) : raw
      },
      setLocale,
      localizePath,
      formatMoney: (amount) => formatMoney(amount, locale),
      formatDate: (value) => formatDate(value, locale),
      formatDateTime: (value) => formatDateTime(value, locale),
      formatRelativeTime: (value) => formatRelativeTime(value, locale),
      locales: LOCALES,
    }),
    [locale, localizePath, setLocale],
  )

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n() {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error("useI18n must be used within I18nProvider")
  return ctx
}
