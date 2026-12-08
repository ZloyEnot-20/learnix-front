import { DEFAULT_LOCALE, LOCALES, isLocale, type Locale } from "./locales"

const LOCALE_SET = new Set<string>(LOCALES)

/** True when the first path segment is a supported locale. */
export function hasLocalePrefix(pathname: string): boolean {
  const first = pathname.split("/").filter(Boolean)[0]
  return Boolean(first && LOCALE_SET.has(first))
}

export function getLocaleFromPath(pathname: string): Locale | null {
  const first = pathname.split("/").filter(Boolean)[0]
  return isLocale(first) ? first : null
}

/** `/uz/admin/leads` → `/admin/leads`; `/admin` → `/admin` */
export function stripLocaleFromPath(pathname: string): string {
  const parts = pathname.split("/").filter(Boolean)
  if (parts[0] && LOCALE_SET.has(parts[0])) {
    const rest = parts.slice(1).join("/")
    return rest ? `/${rest}` : "/"
  }
  return pathname.startsWith("/") ? pathname : `/${pathname}`
}

/** Ensure path starts with `/${locale}` (keeps query/hash out — pass path only). */
export function withLocale(path: string, locale: Locale): string {
  const normalized = path.startsWith("/") ? path : `/${path}`
  const stripped = stripLocaleFromPath(normalized)
  if (stripped === "/") return `/${locale}`
  return `/${locale}${stripped}`
}

export function replacePathLocale(pathname: string, nextLocale: Locale): string {
  return withLocale(stripLocaleFromPath(pathname), nextLocale)
}

export function resolveRequestLocale(
  pathname: string,
  cookieLocale?: string | null,
): Locale {
  const fromPath = getLocaleFromPath(pathname)
  if (fromPath) return fromPath
  if (isLocale(cookieLocale)) return cookieLocale
  return DEFAULT_LOCALE
}

export const LOCALE_COOKIE = "learnix_locale"
