/** Date helpers for `YYYY-MM-DD` / `YYYY-MM-DDTHH:mm` form values (org calendar UTC+5). */

import {
  orgLocalToUtcMs,
  orgTodayDateString,
  orgWallParts,
} from "./org-time"

function pad(n: number) {
  return String(n).padStart(2, "0")
}

export function parseDateString(value: string | null | undefined): Date | undefined {
  const raw = (value ?? "").trim().slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return undefined
  const [y, m, d] = raw.split("-").map(Number)
  // Interpret civil dates in org TZ (UTC+5), not the device timezone.
  const ms = orgLocalToUtcMs({ year: y, month: m, day: d, hour: 12 })
  const date = new Date(ms)
  if (Number.isNaN(date.getTime())) return undefined
  return date
}

export function formatDateString(date: Date): string {
  return orgTodayDateString(date.getTime())
}

export function parseDateTimeString(value: string | null | undefined): Date | undefined {
  const raw = (value ?? "").trim()
  if (!raw) return undefined
  const dayPart = raw.slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayPart)) return undefined
  const [y, m, d] = dayPart.split("-").map(Number)
  const time = raw.includes("T") ? raw.split("T")[1] ?? "00:00" : "00:00"
  const [hh, mm] = time.split(":").map((p) => Number(p))
  return new Date(
    orgLocalToUtcMs({
      year: y,
      month: m,
      day: d,
      hour: Number.isFinite(hh) ? hh : 0,
      minute: Number.isFinite(mm) ? mm : 0,
    }),
  )
}

export function formatDateTimeString(date: Date): string {
  const parts = orgWallParts(date.getTime())
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`
}

export function formatDateDisplay(value: string, withTime = false): string {
  const date = withTime ? parseDateTimeString(value) : parseDateString(value)
  if (!date) return ""
  if (withTime) {
    return date.toLocaleString(undefined, {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Tashkent",
    })
  }
  return date.toLocaleDateString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Tashkent",
  })
}
