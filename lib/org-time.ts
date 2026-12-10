/**
 * Canonical org calendar clock: fixed UTC+5 (Asia/Tashkent).
 * Business “today / this month” must come from the synced server clock + this offset —
 * never from the browser's local timezone calendar.
 */

export const ORG_TIMEZONE = "Asia/Tashkent"
export const ORG_UTC_OFFSET_MS = 5 * 60 * 60 * 1000

export interface OrgClockSnapshot {
  tz: string
  utcOffsetMinutes: number
  nowMs: number
  today: string
  periodMonth: string
  monthStartMs: number
  todayStartMs: number
  todayEndMs: number
}

const SYNC_TTL_MS = 30_000

let cachedServerNowAtSync = 0
let cachedLocalNowAtSync = 0
let syncInFlight: Promise<number> | null = null

function interpolateServerNowMs(): number {
  if (cachedServerNowAtSync <= 0) return Date.now()
  const elapsed = Date.now() - cachedLocalNowAtSync
  return cachedServerNowAtSync + Math.max(0, elapsed)
}

/** Apply a server-provided clock (dashboard / health). */
export function applyOrgClock(snapshot: Partial<OrgClockSnapshot> | null | undefined): void {
  const ts = typeof snapshot?.nowMs === "number" && Number.isFinite(snapshot.nowMs) ? snapshot.nowMs : NaN
  if (!Number.isFinite(ts) || ts <= 0) return
  cachedServerNowAtSync = ts
  cachedLocalNowAtSync = Date.now()
}

export function hasOrgClockSync(): boolean {
  return cachedServerNowAtSync > 0
}

/** Current org-aligned wall-clock ms (server-synced when available). */
export function getOrgNowMs(): number {
  return interpolateServerNowMs()
}

export function orgWallParts(input: number | Date | string = getOrgNowMs()) {
  const ms =
    typeof input === "number"
      ? input
      : input instanceof Date
        ? input.getTime()
        : new Date(input).getTime()
  const safe = Number.isFinite(ms) ? ms : getOrgNowMs()
  const shifted = new Date(safe + ORG_UTC_OFFSET_MS)
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
    ms: shifted.getUTCMilliseconds(),
  }
}

export function orgLocalToUtcMs(parts: {
  year: number
  month: number
  day: number
  hour?: number
  minute?: number
  second?: number
  ms?: number
}): number {
  const { year, month, day, hour = 0, minute = 0, second = 0, ms = 0 } = parts
  return Date.UTC(year, month - 1, day, hour, minute, second, ms) - ORG_UTC_OFFSET_MS
}

export function orgTodayDateString(input: number | Date | string = getOrgNowMs()): string {
  const { year, month, day } = orgWallParts(input)
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}

export function orgCurrentPeriodMonth(input: number | Date | string = getOrgNowMs()): string {
  const { year, month } = orgWallParts(input)
  return `${year}-${String(month).padStart(2, "0")}`
}

export function orgStartOfMonthMs(input: number | Date | string = getOrgNowMs()): number {
  const { year, month } = orgWallParts(input)
  return orgLocalToUtcMs({ year, month, day: 1 })
}

export function orgStartOfTodayMs(input: number | Date | string = getOrgNowMs()): number {
  const { year, month, day } = orgWallParts(input)
  return orgLocalToUtcMs({ year, month, day })
}

/** YYYY-MM-DD in org TZ for an ISO/Date instant. Plain date strings pass through. */
export function orgDateKeyFromInstant(input: string | Date | number | null | undefined): string {
  if (input == null || input === "") return ""
  if (typeof input === "string" && /^\d{4}-\d{2}-\d{2}/.test(input) && !input.includes("T")) {
    return input.slice(0, 10)
  }
  const ms = typeof input === "number" ? input : new Date(input).getTime()
  if (!Number.isFinite(ms)) return ""
  return orgTodayDateString(ms)
}

export function orgPeriodMonthFromInstant(input: string | Date | number | null | undefined): string {
  if (input == null || input === "") return ""
  if (typeof input === "string" && /^\d{4}-\d{2}$/.test(input)) return input
  if (typeof input === "string" && /^\d{4}-\d{2}-\d{2}/.test(input) && !input.includes("T")) {
    return input.slice(0, 7)
  }
  const ms = typeof input === "number" ? input : new Date(input).getTime()
  if (!Number.isFinite(ms)) return ""
  return orgCurrentPeriodMonth(ms)
}

export function shiftPeriodMonth(periodMonth: string, delta: number): string {
  const [year, month] = periodMonth.split("-").map(Number)
  if (!year || !month) return orgCurrentPeriodMonth()
  const d = new Date(Date.UTC(year, month - 1 + delta, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`
}

export function getOrgClockSnapshot(): OrgClockSnapshot {
  const nowMs = getOrgNowMs()
  return {
    tz: ORG_TIMEZONE,
    utcOffsetMinutes: ORG_UTC_OFFSET_MS / 60_000,
    nowMs,
    today: orgTodayDateString(nowMs),
    periodMonth: orgCurrentPeriodMonth(nowMs),
    monthStartMs: orgStartOfMonthMs(nowMs),
    todayStartMs: orgStartOfTodayMs(nowMs),
    todayEndMs: orgLocalToUtcMs({
      ...(() => {
        const { year, month, day } = orgWallParts(nowMs)
        return { year, month, day }
      })(),
      hour: 23,
      minute: 59,
      second: 59,
      ms: 999,
    }),
  }
}

/**
 * Sync absolute server time from /health. Safe to call often; caches briefly.
 * Elapsed device time is only used to interpolate between syncs.
 */
export async function syncOrgClockFromHealth(options?: { force?: boolean }): Promise<number> {
  const force = options?.force === true
  const localNow = Date.now()
  const cacheAge = localNow - cachedLocalNowAtSync
  if (!force && cachedServerNowAtSync > 0 && cacheAge >= 0 && cacheAge < SYNC_TTL_MS) {
    return cachedServerNowAtSync + cacheAge
  }
  if (syncInFlight) return syncInFlight

  syncInFlight = (async () => {
    const { PUBLIC_API_URL } = await import("./env")
    const res = await fetch(`${PUBLIC_API_URL}/health`, { method: "GET", cache: "no-store" })
    if (!res.ok) throw new Error("server_time_unavailable")
    const data = (await res.json()) as { ts?: unknown; clock?: Partial<OrgClockSnapshot> }
    if (data.clock) applyOrgClock(data.clock)
    const ts =
      typeof data.clock?.nowMs === "number" && Number.isFinite(data.clock.nowMs)
        ? data.clock.nowMs
        : typeof data.ts === "number" && Number.isFinite(data.ts)
          ? data.ts
          : NaN
    if (!Number.isFinite(ts) || ts <= 0) throw new Error("server_time_unavailable")
    cachedServerNowAtSync = ts
    cachedLocalNowAtSync = Date.now()
    return ts
  })()

  try {
    return await syncInFlight
  } finally {
    syncInFlight = null
  }
}
