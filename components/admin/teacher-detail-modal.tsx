"use client"

import { useEffect, useMemo, useState, type ReactNode } from "react"
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import {
  Activity,
  BookOpen,
  ChevronDown,
  Clock,
  LogIn,
  MapPin,
  ScrollText,
  Users,
  Wallet,
  Wifi,
  X,
} from "lucide-react"
import { auditApi, type AdminTeacherOverview, type AuditLogEntry } from "@/lib/api"
import { studentsInGroup, type LessonSession } from "@/lib/admin-storage"
import { useAdminData } from "@/lib/admin-data-context"
import {
  aggregateAttendanceRate,
  attendanceKpiStatus,
  attendanceKpiStatusTone,
  computeStudentAttendanceRates,
} from "@/lib/attendance-stats"
import {
  computeConductedLessonStat,
  conductedLessonStatus,
  conductedLessonStatusColors,
  conductedLessonStatusTone,
  filterLessonsForMonths,
  isTeacherFaultCancel,
  recentMonthKeys,
  type RecentMonthSpan,
} from "@/lib/conducted-lessons"
import { getGroupWorkspace } from "@/lib/group-workspace"
import {
  formatLessonSchedule,
  groupToLessonSchedule,
  lessonDurationHours,
  weekdayShortKey,
} from "@/lib/lesson-schedule"
import { subjectAccentClass, subjectIcon } from "@/lib/subject-visual"
import { MetricRing } from "@/components/admin/metric-ring"
import { ListRowsSkeleton } from "./skeletons"
import { cn, formatMoney } from "@/lib/utils"
import { useI18n } from "@/lib/i18n/i18n-provider"

/** Fixed teacher KPI bands from product spec (not org-configurable). */
const TEACHER_CONDUCTED_THRESHOLDS = {
  excellent: 95,
  target: 90,
  critical: 80,
} as const

const AUDIT_CATEGORY_CLS: Record<string, string> = {
  auth: "bg-sky-50 text-sky-800",
  users: "bg-rose-50 text-rose-800",
  students: "bg-violet-50 text-violet-800",
  groups: "bg-indigo-50 text-indigo-800",
  homework: "bg-emerald-50 text-emerald-800",
  control_works: "bg-teal-50 text-teal-800",
  exercises: "bg-amber-50 text-amber-800",
  payments: "bg-lime-50 text-lime-800",
  system: "bg-slate-50 text-slate-700",
}

const AUDIT_ACTION_ALIASES: Record<string, string> = {
  regenerate_claim: "regenerate_login_code",
  add_member: "add_to_group",
  remove_member: "remove_from_group",
  import_catalog: "import_exercises",
  import_vocab: "import_vocabulary",
  mark_unpaid: "unmark_payment",
}

function formatAuditAction(
  action: string,
  t: (key: string, vars?: Record<string, string | number>) => string,
): string {
  const normalized = AUDIT_ACTION_ALIASES[action] ?? action
  const key = `audit.action.${normalized}`
  const label = t(key)
  return label === key ? action.replace(/_/g, " ") : label
}

function formatAuditCategory(
  category: string,
  t: (key: string, vars?: Record<string, string | number>) => string,
): { label: string; cls: string } {
  const key = `audit.category.${category}`
  const label = t(key)
  return {
    label: label === key ? category.replace(/_/g, " ") : label,
    cls: AUDIT_CATEGORY_CLS[category] ?? "bg-slate-50 text-slate-700",
  }
}

function isLoginAudit(log: AuditLogEntry): boolean {
  return log.category === "auth" && log.action === "login"
}

function initials(name: string): string {
  return (
    name
      .split(" ")
      .filter(Boolean)
      .map((p) => p[0])
      .slice(0, 2)
      .join("")
      .toUpperCase() || "?"
  )
}

function MetaRow({
  icon,
  label,
  children,
}: {
  icon: ReactNode
  label: string
  children: ReactNode
}) {
  return (
    <div className="grid grid-cols-[minmax(0,7.25rem)_minmax(0,1fr)] items-center gap-2 py-1.5">
      <div className="flex min-w-0 items-center gap-1.5 text-xs text-slate-500">
        <span className="flex h-4 w-4 shrink-0 items-center justify-center text-slate-400">
          {icon}
        </span>
        <span className="truncate">{label}</span>
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

interface TeacherDetailModalProps {
  teacher: AdminTeacherOverview | null
  open: boolean
  onOpenChange: (open: boolean) => void
  loading?: boolean
}

export function TeacherDetailModal({
  teacher,
  open,
  onOpenChange,
  loading = false,
}: TeacherDetailModalProps) {
  const { t, formatRelativeTime } = useI18n()
  const { students, groups } = useAdminData()
  const [expandedGroupId, setExpandedGroupId] = useState<string | null>(null)
  const [panelTab, setPanelTab] = useState<"groups" | "activity">("groups")
  const [kpiPeriod, setKpiPeriod] = useState<RecentMonthSpan>(1)
  const [lessonsByGroup, setLessonsByGroup] = useState<Record<string, LessonSession[]>>({})
  const [kpiLoading, setKpiLoading] = useState(false)
  const [activityLogs, setActivityLogs] = useState<AuditLogEntry[]>([])
  const [activityLoading, setActivityLoading] = useState(false)
  const periodMonthKeys = useMemo(() => recentMonthKeys(kpiPeriod), [kpiPeriod])
  const kpiPeriodOptions = useMemo(
    () =>
      [
        { months: 1 as const, label: t("teachers.kpi.range.1m") },
        { months: 3 as const, label: t("teachers.kpi.range.3m") },
        { months: 6 as const, label: t("teachers.kpi.range.6m") },
        { months: 12 as const, label: t("teachers.kpi.range.1y") },
      ] as const,
    [t],
  )
  const kpiPeriodLabel =
    kpiPeriodOptions.find((option) => option.months === kpiPeriod)?.label ??
    t("teachers.kpi.range.1m")

  const loginLogs = useMemo(
    () => activityLogs.filter(isLoginAudit),
    [activityLogs],
  )
  const actionLogs = useMemo(
    () => activityLogs.filter((log) => !isLoginAudit(log)),
    [activityLogs],
  )

  useEffect(() => {
    if (!open) return
    setExpandedGroupId(null)
    setKpiPeriod(1)
    setPanelTab("groups")
    setActivityLogs([])
  }, [open, teacher?.id])

  useEffect(() => {
    if (!open || !teacher || panelTab !== "activity") return

    let cancelled = false
    setActivityLoading(true)
    void auditApi
      .list({ actorId: teacher.id, limit: 80 })
      .then((res) => {
        if (cancelled) return
        setActivityLogs(res.items)
      })
      .catch(() => {
        if (cancelled) return
        setActivityLogs([])
      })
      .finally(() => {
        if (!cancelled) setActivityLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [open, teacher, panelTab])

  useEffect(() => {
    if (!open || !teacher) {
      setLessonsByGroup({})
      setKpiLoading(false)
      return
    }
    const groupIds = [...new Set(teacher.groupIds.map(String).filter(Boolean))]
    if (groupIds.length === 0) {
      setLessonsByGroup({})
      setKpiLoading(false)
      return
    }

    let cancelled = false
    setKpiLoading(true)
    void Promise.all(
      groupIds.map(async (groupId) => {
        try {
          const ws = await getGroupWorkspace(groupId)
          return [groupId, ws.lessons] as const
        } catch {
          return [groupId, [] as LessonSession[]] as const
        }
      }),
    ).then((rows) => {
      if (cancelled) return
      const next: Record<string, LessonSession[]> = {}
      for (const [groupId, lessons] of rows) next[groupId] = lessons
      setLessonsByGroup(next)
      setKpiLoading(false)
    })

    return () => {
      cancelled = true
    }
  }, [open, teacher])

  const teacherGroups = useMemo(() => {
    if (!teacher) return []
    const byId = new Map(groups.map((g) => [g.id, g]))
    return teacher.groupIds
      .map((id, idx) => {
        const g = byId.get(id)
        const name = g?.name ?? teacher.groupNames[idx] ?? id
        const members = studentsInGroup(students, id).filter(
          (s) => s.isActive !== false && !s.deletedAt,
        )
        const periodLessons = filterLessonsForMonths(lessonsByGroup[id] ?? [], periodMonthKeys)
        const conducted = computeConductedLessonStat(periodLessons)
        const attendanceRate = aggregateAttendanceRate([
          ...computeStudentAttendanceRates(
            periodLessons,
            members.map((s) => ({
              id: s.id,
              groupJoinedAt: s.groupJoinedAt ?? s.joinedAt,
            })),
          ).values(),
        ])
        const schedule = formatLessonSchedule(groupToLessonSchedule(g ?? {}), (day) =>
          t(weekdayShortKey(day)),
        )
        return {
          id,
          name,
          studentCount: members.length,
          subject: g?.subject ?? null,
          subjectName:
            g?.subject?.nameEn || g?.subject?.nameRu || g?.subject?.nameUz || null,
          schedule,
          roomName: g?.room?.name ?? null,
          monthlyFee: typeof g?.monthlyFee === "number" ? g.monthlyFee : null,
          lessonStartTime: g?.lessonStartTime ?? null,
          lessonEndTime: g?.lessonEndTime ?? null,
          conductedRate: conducted.rate,
          conductedHeld: conducted.conducted,
          conductedPlanned: conducted.planned,
          conductedCanceled: conducted.teacherFaultCancels,
          conductedStatus: conductedLessonStatus(conducted.rate, TEACHER_CONDUCTED_THRESHOLDS),
          attendanceRate,
          attendanceStatus: attendanceKpiStatus(attendanceRate),
        }
      })
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))
  }, [teacher, groups, students, lessonsByGroup, periodMonthKeys, t])

  const teacherKpis = useMemo(() => {
    const groupById = new Map(teacherGroups.map((g) => [g.id, g]))
    const periodLessons = Object.values(lessonsByGroup).flatMap((lessons) =>
      filterLessonsForMonths(lessons, periodMonthKeys),
    )

    const conducted = computeConductedLessonStat(periodLessons)
    const conductedStatus = conductedLessonStatus(conducted.rate, TEACHER_CONDUCTED_THRESHOLDS)

    let workloadHours = 0
    for (const lesson of periodLessons) {
      if (lesson.canceled || isTeacherFaultCancel(lesson)) continue
      const group = groupById.get(lesson.groupId)
      workloadHours += lessonDurationHours(group?.lessonStartTime, group?.lessonEndTime)
    }
    workloadHours = Math.round(workloadHours * 10) / 10

    const attendanceStats = teacherGroups.flatMap((g) => {
      const groupStudents = studentsInGroup(students, g.id)
        .filter((s) => s.isActive !== false && !s.deletedAt)
        .map((s) => ({
          id: s.id,
          groupJoinedAt: s.groupJoinedAt ?? s.joinedAt,
        }))
      const groupPeriodLessons = filterLessonsForMonths(
        lessonsByGroup[g.id] ?? [],
        periodMonthKeys,
      )
      return [...computeStudentAttendanceRates(groupPeriodLessons, groupStudents).values()]
    })
    const attendanceRate = aggregateAttendanceRate(attendanceStats)
    const attendanceStatus = attendanceKpiStatus(attendanceRate)

    return {
      conducted,
      conductedStatus,
      workloadHours,
      attendanceRate,
      attendanceStatus,
    }
  }, [teacherGroups, lessonsByGroup, periodMonthKeys, students])

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setExpandedGroupId(null)
          setKpiPeriod(1)
          setPanelTab("groups")
          setActivityLogs([])
        }
        onOpenChange(next)
      }}
    >
      <SheetContent
        side="right"
        className={cn(
          "gap-0 overflow-hidden border-0 bg-white p-0 shadow-[-8px_0_32px_rgba(15,23,42,0.12)]",
          // Float inset from viewport edges (overrides sheet inset-y-0 / right-0 / h-full).
          "!inset-y-3 !right-3 !left-auto !h-[calc(100dvh-1.5rem)]",
          "w-[min(calc(100vw-1.5rem),28rem)] sm:!max-w-lg",
          "rounded-2xl",
          "[&>button]:hidden",
        )}
      >
        {loading && !teacher ? (
          <div className="space-y-3 px-4 py-4">
            <div className="h-4 w-32 animate-pulse rounded bg-slate-200" />
            <div className="h-6 w-44 animate-pulse rounded bg-slate-200" />
            <ListRowsSkeleton count={4} />
          </div>
        ) : teacher ? (
          <div className="flex h-full min-h-0 flex-col">
            <SheetHeader className="shrink-0 space-y-0 border-b border-slate-100 px-4 py-3 text-left">
              <div className="flex items-center justify-between gap-2">
                <SheetTitle className="text-sm font-semibold text-slate-700">
                  {t("teachers.panelTitle")}
                </SheetTitle>
                <SheetDescription className="sr-only">
                  {t("teachers.detailStats", {
                    students: teacher.studentCount,
                    reviews: teacher.pendingReview,
                  })}
                </SheetDescription>
                <SheetClose asChild>
                  <button
                    type="button"
                    className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
                    aria-label={t("common.close")}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </SheetClose>
              </div>
            </SheetHeader>

            <div className="shrink-0 px-4 pt-4">
              <div className="flex items-start gap-2.5">
                {teacher.avatarUrl ? (
                  <img
                    src={teacher.avatarUrl}
                    alt=""
                    className="h-10 w-10 shrink-0 rounded-xl object-cover"
                  />
                ) : (
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-xs font-semibold text-white">
                    {initials(teacher.name)}
                  </div>
                )}
                <div className="min-w-0 pt-0.5">
                  <h2 className="truncate text-lg font-bold tracking-tight text-slate-950">
                    {teacher.name}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {t("teachers.detailStats", {
                      students: teacher.studentCount,
                      reviews: teacher.pendingReview,
                    })}
                  </p>
                </div>
              </div>

              <div className="mt-3 divide-y divide-slate-100 border-y border-slate-100">
                <MetaRow
                  icon={<Wifi className="h-3.5 w-3.5" aria-hidden="true" />}
                  label={t("teachers.metaStatus")}
                >
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                      teacher.isOnline
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                        : "border-slate-200 bg-slate-50 text-slate-600",
                    )}
                  >
                    <span
                      className={cn(
                        "h-1.5 w-1.5 rounded-full",
                        teacher.isOnline ? "bg-emerald-500" : "bg-slate-300",
                      )}
                      aria-hidden="true"
                    />
                    {teacher.isOnline ? t("common.online") : t("common.offline")}
                  </span>
                </MetaRow>
                <MetaRow
                  icon={<Clock className="h-3.5 w-3.5" aria-hidden="true" />}
                  label={t("teachers.metaLastActive")}
                >
                  <span className="text-xs font-medium text-slate-800">
                    {formatRelativeTime(teacher.lastActivityAt)}
                  </span>
                </MetaRow>
                <MetaRow
                  icon={<Users className="h-3.5 w-3.5" aria-hidden="true" />}
                  label={t("teachers.metaStudents")}
                >
                  <span className="text-xs font-semibold tabular-nums text-slate-800">
                    {teacher.studentCount}
                  </span>
                </MetaRow>
              </div>

              <section className="mt-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">{t("teachers.kpi.title")}</h3>
                  <div
                    className="flex shrink-0 items-center gap-0.5 rounded-md bg-slate-100 p-0.5"
                    role="group"
                    aria-label={t("teachers.kpi.rangeLabel")}
                  >
                    {kpiPeriodOptions.map((option) => {
                      const active = kpiPeriod === option.months
                      return (
                        <button
                          key={option.months}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setKpiPeriod(option.months)}
                          className={cn(
                            "cursor-pointer rounded px-1.5 py-0.5 text-[10px] font-semibold tabular-nums transition-colors",
                            active
                              ? "bg-white text-slate-900 shadow-sm"
                              : "text-slate-500 hover:text-slate-800",
                          )}
                        >
                          {option.label}
                        </button>
                      )
                    })}
                  </div>
                </div>
                {kpiLoading ? (
                  <div className="grid grid-cols-1 gap-1">
                    {Array.from({ length: 3 }).map((_, i) => (
                      <div key={i} className="flex h-12 items-center gap-2 py-1">
                        <div className="h-10 w-10 shrink-0 animate-pulse rounded-full bg-slate-200" />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="h-2 w-14 animate-pulse rounded bg-slate-200" />
                          <div className="h-3 w-8 animate-pulse rounded bg-slate-200" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-1.5">
                    <MetricRing
                      compact
                      label={t("teachers.kpi.conducted")}
                      value={teacherKpis.conducted.rate}
                      {...conductedLessonStatusColors(teacherKpis.conductedStatus)}
                      displayValue={
                        teacherKpis.conducted.teacherFaultCancels > 0 &&
                        teacherKpis.conducted.planned > 0
                          ? `${teacherKpis.conducted.conducted}/${teacherKpis.conducted.planned}`
                          : undefined
                      }
                      statusLabel={
                        teacherKpis.conductedStatus
                          ? t(`groups.metric.conducted.status.${teacherKpis.conductedStatus}`)
                          : undefined
                      }
                      statusTone={conductedLessonStatusTone(teacherKpis.conductedStatus)}
                    />
                    <MetricRing
                      compact
                      label={t("teachers.kpi.workload")}
                      value={teacherKpis.workloadHours > 0 ? 100 : null}
                      color="#3b82f6"
                      track="#dbeafe"
                      displayValue={t("teachers.kpi.workloadValue", {
                        hours: teacherKpis.workloadHours,
                      })}
                      statusLabel={kpiPeriodLabel}
                      statusTone="text-slate-900"
                    />
                    <MetricRing
                      compact
                      label={t("teachers.kpi.attendance")}
                      value={teacherKpis.attendanceRate}
                      color={
                        teacherKpis.attendanceStatus === "low"
                          ? "#f43f5e"
                          : teacherKpis.attendanceStatus === "attention"
                            ? "#f59e0b"
                            : "#10b981"
                      }
                      track={
                        teacherKpis.attendanceStatus === "low"
                          ? "#ffe4e6"
                          : teacherKpis.attendanceStatus === "attention"
                            ? "#fef3c7"
                            : "#d1fae5"
                      }
                      statusLabel={
                        teacherKpis.attendanceStatus
                          ? t(`teachers.kpi.attendance.status.${teacherKpis.attendanceStatus}`)
                          : undefined
                      }
                      statusTone={attendanceKpiStatusTone(teacherKpis.attendanceStatus)}
                    />
                  </div>
                )}
              </section>

              <div className="mt-5 flex items-center gap-4 border-b border-slate-200">
                {(
                  [
                    {
                      id: "groups" as const,
                      label: t("teachers.modalGroups"),
                      count: teacherGroups.length,
                    },
                    {
                      id: "activity" as const,
                      label: t("teachers.modalActivity"),
                      count: null,
                    },
                  ] as const
                ).map((tab) => {
                  const active = panelTab === tab.id
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setPanelTab(tab.id)}
                      className={cn(
                        "relative cursor-pointer pb-2 text-xs font-semibold transition-colors",
                        active ? "text-blue-600" : "text-slate-500 hover:text-slate-800",
                      )}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        {tab.label}
                        {tab.count != null ? (
                          <span
                            className={cn(
                              "inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-bold tabular-nums",
                              active
                                ? "bg-blue-100 text-blue-700"
                                : "bg-slate-100 text-slate-500",
                            )}
                          >
                            {tab.count}
                          </span>
                        ) : null}
                      </span>
                      {active ? (
                        <span className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-blue-600" />
                      ) : null}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-3 pt-3">
              {panelTab === "activity" ? (
                <div className="space-y-5">
                  <div>
                    <h4 className="mb-2 text-xs font-semibold text-slate-800">
                      {t("teachers.activity.loginsTitle")}
                    </h4>

                    {activityLoading ? (
                      <ListRowsSkeleton count={3} />
                    ) : loginLogs.length > 0 ? (
                      <ul
                        className="space-y-1.5"
                        aria-label={t("teachers.activity.loginsTitle")}
                      >
                        {loginLogs.map((log) => (
                          <li
                            key={log.id}
                            className="flex items-start gap-2.5 rounded-lg border border-sky-100 bg-sky-50/40 px-2.5 py-2"
                          >
                            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-sky-50 text-sky-700">
                              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-slate-900">
                                {formatAuditAction(log.action, t)}
                              </p>
                              <p className="mt-0.5 text-[11px] tabular-nums text-slate-600">
                                {new Date(log.createdAt).toLocaleString()}
                              </p>
                              <p className="mt-0.5 text-[10px] text-slate-400">
                                {formatRelativeTime(log.createdAt)}
                                {log.ipAddress ? (
                                  <>
                                    <span className="mx-1 text-slate-300">·</span>
                                    {log.ipAddress}
                                  </>
                                ) : null}
                              </p>
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : teacher.lastLoginAt ? (
                      <ul
                        className="space-y-1.5"
                        aria-label={t("teachers.activity.loginsTitle")}
                      >
                        <li className="flex items-start gap-2.5 rounded-lg border border-sky-100 bg-sky-50/40 px-2.5 py-2">
                          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-sky-50 text-sky-700">
                            <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-slate-900">
                              {t("teachers.activity.lastLogin")}
                            </p>
                            <p className="mt-0.5 text-[11px] tabular-nums text-slate-600">
                              {new Date(teacher.lastLoginAt).toLocaleString()}
                            </p>
                            <p className="mt-0.5 text-[10px] text-slate-400">
                              {formatRelativeTime(teacher.lastLoginAt)}
                            </p>
                          </div>
                        </li>
                      </ul>
                    ) : (
                      <div className="rounded-lg border border-dashed border-slate-200 px-3 py-5 text-center">
                        <LogIn
                          className="mx-auto h-4 w-4 text-slate-300"
                          aria-hidden="true"
                        />
                        <p className="mt-1.5 text-xs font-medium text-slate-700">
                          {t("teachers.activity.loginsEmpty")}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {t("teachers.activity.neverLogin")}
                        </p>
                      </div>
                    )}
                  </div>

                  <div>
                    <h4 className="mb-2 text-xs font-semibold text-slate-800">
                      {t("teachers.activity.actionsTitle")}
                    </h4>

                    {activityLoading ? (
                      <ListRowsSkeleton count={4} />
                    ) : actionLogs.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-slate-200 px-3 py-5 text-center">
                        <ScrollText
                          className="mx-auto h-4 w-4 text-slate-300"
                          aria-hidden="true"
                        />
                        <p className="mt-1.5 text-xs font-medium text-slate-700">
                          {t("teachers.activity.actionsEmpty")}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {t("teachers.activity.emptyHint")}
                        </p>
                      </div>
                    ) : (
                      <ul className="space-y-1.5" aria-label={t("teachers.activity.actionsTitle")}>
                        {actionLogs.map((log) => {
                          const category = formatAuditCategory(log.category, t)
                          const actionLabel = formatAuditAction(log.action, t)
                          return (
                            <li
                              key={log.id}
                              className="rounded-lg border border-slate-100 bg-white px-2.5 py-2"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="truncate text-xs font-semibold text-slate-900">
                                    {actionLabel}
                                  </p>
                                  {log.targetLabel ? (
                                    <p className="mt-0.5 truncate text-[11px] text-slate-500">
                                      {log.targetLabel}
                                    </p>
                                  ) : null}
                                </div>
                                <span
                                  className={cn(
                                    "shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold",
                                    category.cls,
                                  )}
                                >
                                  {category.label}
                                </span>
                              </div>
                              <p className="mt-1 text-[10px] tabular-nums text-slate-400">
                                {formatRelativeTime(log.createdAt)}
                                <span className="mx-1 text-slate-300">·</span>
                                {new Date(log.createdAt).toLocaleString()}
                              </p>
                            </li>
                          )
                        })}
                      </ul>
                    )}
                  </div>
                </div>
              ) : (
              <div className="space-y-2">
                <p className="text-[11px] text-slate-500">{t("teachers.groupExpandHint")}</p>

                {teacherGroups.length === 0 ? (
                  <div className="px-1 py-6 text-center">
                    <Users className="mx-auto h-4 w-4 text-slate-300" aria-hidden="true" />
                    <p className="mt-1.5 text-xs font-medium text-slate-700">
                      {t("common.noGroups")}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">{t("teachers.noGroupsHint")}</p>
                  </div>
                ) : (
                  <div className="space-y-2" role="list" aria-label={t("teachers.modalGroups")}>
                    {teacherGroups.map((g) => {
                      const expanded = expandedGroupId === g.id
                      const SubjectIcon = subjectIcon(g.subject)
                      const conductedLabel =
                        g.conductedRate == null
                          ? "—"
                          : g.conductedCanceled > 0
                            ? t("teachers.conductedLessonsTitle", {
                                conducted: g.conductedHeld,
                                planned: g.conductedPlanned,
                              })
                            : t("teachers.groupConducted", { pct: g.conductedRate })
                      const meta = [
                        t("teachers.groupStudentCount", { n: g.studentCount }),
                        g.subjectName,
                        g.schedule,
                      ]
                        .filter(Boolean)
                        .join(" · ")
                      return (
                        <div
                          key={g.id}
                          role="listitem"
                          className={cn(
                            "relative overflow-hidden rounded-xl border border-slate-200/80 bg-gradient-to-br from-violet-50/80 via-white to-sky-50/60 shadow-sm transition-shadow duration-300",
                            expanded ? "shadow-md" : "hover:shadow-md",
                          )}
                        >
                          <span
                            aria-hidden
                            className="pointer-events-none absolute -right-8 -top-8 h-20 w-20 rounded-full bg-violet-300/25 blur-2xl"
                          />
                          <span
                            aria-hidden
                            className="pointer-events-none absolute -bottom-6 -left-6 h-16 w-16 rounded-full bg-sky-300/20 blur-xl"
                          />
                          <button
                            type="button"
                            aria-expanded={expanded}
                            onClick={() =>
                              setExpandedGroupId((prev) => (prev === g.id ? null : g.id))
                            }
                            className={cn(
                              "relative flex w-full min-w-0 cursor-pointer items-center gap-2 px-2.5 py-2.5 text-left",
                              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-1",
                            )}
                          >
                            <span
                              className={cn(
                                "flex h-7 w-7 shrink-0 items-center justify-center rounded-md",
                                subjectAccentClass(g.subject),
                              )}
                            >
                              <SubjectIcon className="h-3.5 w-3.5" aria-hidden="true" />
                            </span>
                            <span className="min-w-0 flex-1 overflow-hidden">
                              <span className="flex min-w-0 items-center gap-1.5">
                                <span className="truncate text-xs font-semibold text-slate-900">
                                  {g.name}
                                </span>
                                <span
                                  className={cn(
                                    "shrink-0 text-[10px] font-semibold tabular-nums",
                                    conductedLessonStatusTone(g.conductedStatus),
                                  )}
                                >
                                  {kpiLoading ? "…" : conductedLabel}
                                </span>
                              </span>
                              <span className="mt-0.5 block truncate text-[10px] text-slate-500">
                                {meta}
                              </span>
                            </span>
                            <ChevronDown
                              className={cn(
                                "h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-300 ease-out",
                                expanded && "rotate-180 text-slate-600",
                              )}
                              aria-hidden="true"
                            />
                          </button>

                          <div
                            className={cn(
                              "relative grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none",
                              expanded
                                ? "grid-rows-[1fr] opacity-100"
                                : "grid-rows-[0fr] opacity-0",
                            )}
                          >
                            <div className="min-h-0 overflow-hidden">
                              <div className="space-y-0 border-t border-slate-200/70 px-2.5 pb-2.5 pt-1">
                                <MetaRow
                                  icon={<BookOpen className="h-3.5 w-3.5" aria-hidden="true" />}
                                  label={t("groups.subject")}
                                >
                                  <span className="text-xs font-medium text-slate-800">
                                    {g.subjectName || "—"}
                                  </span>
                                </MetaRow>
                                <MetaRow
                                  icon={<Users className="h-3.5 w-3.5" aria-hidden="true" />}
                                  label={t("teachers.metaStudents")}
                                >
                                  <span className="text-xs font-semibold tabular-nums text-slate-800">
                                    {g.studentCount}
                                  </span>
                                </MetaRow>
                                <MetaRow
                                  icon={<Clock className="h-3.5 w-3.5" aria-hidden="true" />}
                                  label={t("teachers.groupDetail.schedule")}
                                >
                                  <span className="text-xs font-medium text-slate-800">
                                    {g.schedule || "—"}
                                  </span>
                                </MetaRow>
                                <MetaRow
                                  icon={<MapPin className="h-3.5 w-3.5" aria-hidden="true" />}
                                  label={t("groups.roomLabel")}
                                >
                                  <span className="text-xs font-medium text-slate-800">
                                    {g.roomName || t("groups.roomNone")}
                                  </span>
                                </MetaRow>
                                {g.monthlyFee != null && g.monthlyFee > 0 ? (
                                  <MetaRow
                                    icon={<Wallet className="h-3.5 w-3.5" aria-hidden="true" />}
                                    label={t("students.monthlyFee")}
                                  >
                                    <span className="text-xs font-semibold tabular-nums text-slate-800">
                                      {formatMoney(g.monthlyFee)}
                                    </span>
                                  </MetaRow>
                                ) : null}
                                <MetaRow
                                  icon={<Activity className="h-3.5 w-3.5" aria-hidden="true" />}
                                  label={t("teachers.kpi.conducted")}
                                >
                                  <span
                                    className={cn(
                                      "text-xs font-semibold tabular-nums",
                                      conductedLessonStatusTone(g.conductedStatus),
                                    )}
                                  >
                                    {kpiLoading
                                      ? "…"
                                      : g.conductedRate == null
                                        ? "—"
                                        : g.conductedCanceled > 0
                                          ? t("teachers.conductedLessonsTitle", {
                                              conducted: g.conductedHeld,
                                              planned: g.conductedPlanned,
                                            })
                                          : t("teachers.groupConducted", {
                                              pct: g.conductedRate,
                                            })}
                                  </span>
                                </MetaRow>
                                <MetaRow
                                  icon={<Activity className="h-3.5 w-3.5" aria-hidden="true" />}
                                  label={t("teachers.kpi.attendance")}
                                >
                                  <span
                                    className={cn(
                                      "text-xs font-semibold tabular-nums",
                                      attendanceKpiStatusTone(g.attendanceStatus),
                                    )}
                                  >
                                    {kpiLoading
                                      ? "…"
                                      : g.attendanceRate != null
                                        ? `${g.attendanceRate}%`
                                        : "—"}
                                  </span>
                                </MetaRow>
                              </div>
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
              )}
            </div>
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  )
}
