import type { AttendanceStatus, LessonSession } from "./admin-storage"

const ATTENDED: AttendanceStatus[] = ["present", "late", "excused"]

function todayDateString(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`
}

export interface StudentAttendanceStat {
  attended: number
  total: number
  /** 0–100, or null when there are no lessons yet. */
  rate: number | null
}

export interface StudentAttendanceInput {
  id: string
  /** ISO date — first day the student counts toward this group's attendance. */
  groupJoinedAt: string
}

function toLocalDateString(iso: string): string {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

export function computeStudentAttendanceRates(
  lessons: LessonSession[],
  students: StudentAttendanceInput[],
  options?: { asOfDate?: string },
): Map<string, StudentAttendanceStat> {
  const asOf = options?.asOfDate ?? todayDateString()
  const completedLessons = lessons.filter((lesson) => lesson.date <= asOf)

  const joinDateByStudent = new Map(
    students.map((s) => [s.id, toLocalDateString(s.groupJoinedAt)]),
  )

  const totals = new Map<string, { attended: number; total: number }>()
  for (const s of students) {
    totals.set(s.id, { attended: 0, total: 0 })
  }

  for (const lesson of completedLessons) {
    if (lesson.canceled) continue
    const byStudent = new Map(lesson.attendance.map((row) => [row.studentId, row.status]))
    for (const s of students) {
      const joinDate = joinDateByStudent.get(s.id)!
      if (lesson.date < joinDate) continue

      const entry = totals.get(s.id)!
      entry.total += 1
      const status = byStudent.get(s.id)
      if (status && ATTENDED.includes(status)) entry.attended += 1
    }
  }

  const result = new Map<string, StudentAttendanceStat>()
  for (const [id, { attended, total }] of totals) {
    result.set(id, {
      attended,
      total,
      rate: total === 0 ? null : Math.round((attended / total) * 100),
    })
  }
  return result
}

export interface LessonAttendancePoint {
  lessonId: string
  date: string
  topic?: string
  /** Students eligible for this lesson (joined on/before the date). */
  expected: number
  /** present / late / excused among eligible students. */
  attended: number
  /** 0–100, or null when nobody was eligible yet. */
  rate: number | null
}

/** Per-lesson attendance % for charts (past, non-canceled lessons). */
export function computeLessonAttendanceSeries(
  lessons: LessonSession[],
  students: StudentAttendanceInput[],
  options?: { asOfDate?: string },
): LessonAttendancePoint[] {
  const asOf = options?.asOfDate ?? todayDateString()
  const joinDateByStudent = new Map(
    students.map((s) => [s.id, toLocalDateString(s.groupJoinedAt)]),
  )

  return lessons
    .filter((lesson) => !lesson.canceled && lesson.date <= asOf)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
    .map((lesson) => {
      const byStudent = new Map(lesson.attendance.map((row) => [row.studentId, row.status]))
      let expected = 0
      let attended = 0
      for (const s of students) {
        const joinDate = joinDateByStudent.get(s.id)!
        if (lesson.date < joinDate) continue
        expected += 1
        const status = byStudent.get(s.id)
        if (status && ATTENDED.includes(status)) attended += 1
      }
      return {
        lessonId: lesson.id,
        date: lesson.date,
        topic: lesson.topic,
        expected,
        attended,
        rate: expected === 0 ? null : Math.round((attended / expected) * 100),
      }
    })
}

export function attendanceRateColor(rate: number | null): string {
  if (rate == null) return "text-slate-400"
  if (rate >= 70) return "text-emerald-700"
  if (rate >= 40) return "text-amber-700"
  return "text-rose-700"
}

export function attendanceRateBadgeCls(rate: number | null): string {
  if (rate == null) return "bg-slate-100 text-slate-500"
  if (rate >= 70) return "bg-emerald-50 text-emerald-700"
  if (rate >= 40) return "bg-amber-50 text-amber-700"
  return "bg-rose-50 text-rose-700"
}

/** Teacher / group KPI bands: 90+ good, 80–89 attention, &lt;80 low. */
export type AttendanceKpiStatus = "good" | "attention" | "low"

export function attendanceKpiStatus(rate: number | null): AttendanceKpiStatus | null {
  if (rate == null) return null
  if (rate >= 90) return "good"
  if (rate >= 80) return "attention"
  return "low"
}

export function attendanceKpiStatusTone(status: AttendanceKpiStatus | null): string {
  switch (status) {
    case "good":
      return "text-emerald-700"
    case "attention":
      return "text-amber-700"
    case "low":
      return "text-rose-700"
    default:
      return "text-slate-400"
  }
}

/** Aggregate student attendance into a single rate (attended / planned). */
export function aggregateAttendanceRate(
  stats: Iterable<{ attended: number; total: number; rate: number | null }>,
): number | null {
  let attended = 0
  let total = 0
  for (const row of stats) {
    attended += row.attended
    total += row.total
  }
  return total === 0 ? null : Math.round((attended / total) * 100)
}
