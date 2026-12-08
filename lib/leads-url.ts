import type { Locale } from "@/lib/i18n/locales"
import { stripLocaleFromPath, withLocale } from "@/lib/i18n/path-locale"

/** Shareable admin leads URL: `/{locale}/admin/leads/:id` */
export function buildLeadsHref(leadId: string | null | undefined, locale: Locale): string {
  const path = leadId ? `/admin/leads/${encodeURIComponent(leadId)}` : "/admin/leads"
  return withLocale(path, locale)
}

export function parseLeadIdFromLocation(
  pathname: string,
  searchParams: { get: (key: string) => string | null },
): string | null {
  const parts = stripLocaleFromPath(pathname).split("/").filter(Boolean)
  if (parts[0] === "admin" && parts[1] === "leads" && parts[2]) {
    try {
      return decodeURIComponent(parts[2])
    } catch {
      return parts[2]
    }
  }
  const fromQuery = searchParams.get("leadId")
  return fromQuery?.trim() || null
}
