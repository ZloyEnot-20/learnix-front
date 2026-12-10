import type { LessonSession } from "./admin-storage"
import {
  orgCurrentPeriodMonth,
  orgPeriodMonthFromInstant,
  orgTodayDateString,
  shiftPeriodMonth,
} from "./org-time"

export type CancelFault = "teacher" | "student" | "admin" | "external"

export type ConductedLessonStatus = "excellent" | "normal" | "attention" | "low"

export interface ConductedLessonsThresholds {
  /** Default 90 — “Норма” and above. */
  target: number
  /** Default 80 — below this is “Низкая эффективность”. */
  critical: number
  /** Fixed “Отлично” band. */
  excellent?: number
}

export interface ConductedLessonStat {
  planned: number
  conducted: number
  teacherFaultCancels: number
  /** 0–100, or null when there are no planned lessons. */
  rate: number | null
}

export interface ConductedLessonMonthPoint {
  monthKey: string
  planned: number
  conducted: number
  teacherFaultCancels: number
}

const DEFAULT_THRESHOLDS: Required<ConductedLessonsThresholds> = {
  target: 90,
  critical: 80,
  excellent: 95,
}

function todayDateString(): string {
  return orgTodayDateString()
}

/** Only explicit teacher-fault cancels reduce the conducted KPI. */
export function isTeacherFaultCancel(lesson: Pick<LessonSession, "canceled" | "cancelFault">): boolean {
  return lesson.canceled === true && lesson.cancelFault === "teacher"
}

/**
 * Conducted % = (planned − teacher-fault cancels) / planned × 100.
 * Student/admin/external cancels and legacy cancels without cancelFault do not hurt the teacher.
 */
export function computeConductedLessonStat(
  lessons: Pick<LessonSession, "date" | "canceled" | "cancelFault">[],
  options?: { asOfDate?: string },
): ConductedLessonStat {
  const asOf = options?.asOfDate ?? todayDateString()
  const plannedLessons = lessons.filter((lesson) => lesson.date <= asOf)
  const planned = plannedLessons.length
  const teacherFaultCancels = plannedLessons.filter(isTeacherFaultCancel).length
  const conducted = planned - teacherFaultCancels
  return {
    planned,
    conducted,
    teacherFaultCancels,
    rate: planned === 0 ? null : Math.round((conducted / planned) * 100),
  }
}

export function computeConductedLessonMonthSeries(
  lessons: Pick<LessonSession, "date" | "canceled" | "cancelFault">[],
  options?: { asOfDate?: string },
): ConductedLessonMonthPoint[] {
  const asOf = options?.asOfDate ?? todayDateString()
  const byMonth = new Map<string, ConductedLessonMonthPoint>()

  for (const lesson of lessons) {
    if (lesson.date > asOf) continue
    const monthKey = lesson.date.slice(0, 7)
    if (!/^\d{4}-\d{2}$/.test(monthKey)) continue
    const entry = byMonth.get(monthKey) ?? {
      monthKey,
      planned: 0,
      conducted: 0,
      teacherFaultCancels: 0,
    }
    entry.planned += 1
    if (isTeacherFaultCancel(lesson)) {
      entry.teacherFaultCancels += 1
    } else {
      entry.conducted += 1
    }
    byMonth.set(monthKey, entry)
  }

  return [...byMonth.values()].sort((a, b) => a.monthKey.localeCompare(b.monthKey))
}

export function resolveConductedThresholds(
  thresholds?: Partial<ConductedLessonsThresholds> | null,
): Required<ConductedLessonsThresholds> {
  const target = clamp(thresholds?.target ?? DEFAULT_THRESHOLDS.target, 1, 100)
  let critical = clamp(thresholds?.critical ?? DEFAULT_THRESHOLDS.critical, 0, 99)
  if (critical >= target) critical = Math.max(0, target - 1)
  const excellent = clamp(thresholds?.excellent ?? DEFAULT_THRESHOLDS.excellent, target, 100)
  return { target, critical, excellent }
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, Math.round(value)))
}

export function conductedLessonStatus(
  rate: number | null,
  thresholds?: Partial<ConductedLessonsThresholds> | null,
): ConductedLessonStatus | null {
  if (rate == null) return null
  const { target, critical, excellent } = resolveConductedThresholds(thresholds)
  if (rate >= excellent) return "excellent"
  if (rate >= target) return "normal"
  if (rate >= critical) return "attention"
  return "low"
}

export function conductedLessonStatusTone(status: ConductedLessonStatus | null): string {
  switch (status) {
    case "excellent":
      return "text-emerald-700"
    case "normal":
      // 90–94% “Good” — same green family as excellent.
      return "text-emerald-700"
    case "attention":
      return "text-amber-700"
    case "low":
      return "text-rose-700"
    default:
      return "text-slate-400"
  }
}

export function conductedLessonStatusColors(status: ConductedLessonStatus | null): {
  color: string
  track: string
} {
  switch (status) {
    case "excellent":
    case "normal":
      return { color: "#10b981", track: "#d1fae5" }
    case "attention":
      return { color: "#f59e0b", track: "#fef3c7" }
    case "low":
      return { color: "#f43f5e", track: "#ffe4e6" }
    default:
      return { color: "#94a3b8", track: "#e2e8f0" }
  }
}

/** YYYY-MM for the current org month (UTC+5). */
export function currentYearMonth(date?: Date | number | string): string {
  if (date == null) return orgCurrentPeriodMonth()
  return orgPeriodMonthFromInstant(date) || orgCurrentPeriodMonth()
}

export type RecentMonthSpan = 1 | 3 | 6 | 12

/** Rolling `count` calendar months ending at `from` (inclusive), newest first. */
export function recentMonthKeys(
  count: number,
  from: Date | number | string = orgCurrentPeriodMonth(),
): string[] {
  const n = Math.max(1, Math.floor(count))
  let cursor =
    typeof from === "string" && /^\d{4}-\d{2}$/.test(from)
      ? from
      : currentYearMonth(from)
  const keys: string[] = []
  for (let i = 0; i < n; i += 1) {
    keys.push(cursor)
    cursor = shiftPeriodMonth(cursor, -1)
  }
  return keys
}

function asOfDateString(options?: { asOfDate?: string }): string {
  if (options?.asOfDate) return options.asOfDate
  return orgTodayDateString()
}

/** Keep lessons that fall in `month` (YYYY-MM) and are not in the future. */
export function filterLessonsForMonth<T extends { date: string }>(
  lessons: T[],
  month: string,
  options?: { asOfDate?: string },
): T[] {
  const asOf = asOfDateString(options)
  return lessons.filter(
    (lesson) => lesson.date.startsWith(month) && lesson.date <= asOf,
  )
}

/** Keep lessons in any of the given YYYY-MM keys (and not in the future). */
export function filterLessonsForMonths<T extends { date: string }>(
  lessons: T[],
  months: string[],
  options?: { asOfDate?: string },
): T[] {
  if (months.length === 0) return []
  if (months.length === 1) return filterLessonsForMonth(lessons, months[0]!, options)
  const monthSet = new Set(months)
  const asOf = asOfDateString(options)
  return lessons.filter((lesson) => {
    const key = lesson.date.slice(0, 7)
    return monthSet.has(key) && lesson.date <= asOf
  })
}
