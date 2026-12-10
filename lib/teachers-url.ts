import type { Locale } from "@/lib/i18n/locales"
import { stripLocaleFromPath, withLocale } from "@/lib/i18n/path-locale"

/** Shareable admin teachers URL: `/{locale}/admin/teachers/:id` */
export function buildTeachersHref(teacherId: string | null | undefined, locale: Locale): string {
  const path = teacherId ? `/admin/teachers/${encodeURIComponent(teacherId)}` : "/admin/teachers"
  return withLocale(path, locale)
}

export function parseTeacherIdFromLocation(
  pathname: string,
  searchParams: { get: (key: string) => string | null },
): string | null {
  const parts = stripLocaleFromPath(pathname).split("/").filter(Boolean)
  if (parts[0] === "admin" && parts[1] === "teachers" && parts[2]) {
    try {
      return decodeURIComponent(parts[2])
    } catch {
      return parts[2]
    }
  }
  const fromQuery = searchParams.get("teacherId")
  return fromQuery?.trim() || null
}
