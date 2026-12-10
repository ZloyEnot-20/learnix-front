"use client"

import { useEffect, useState } from "react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import {
  Bell,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Mail,
  Phone,
  StickyNote,
  TrendingUp,
  UserRound,
  Users,
  Wallet,
} from "lucide-react"
import type {
  Group,
  HomeworkAssignment,
  HomeworkSubmission,
  Payment,
  Student,
  StudentProgress,
} from "@/lib/admin-storage"
import { getGroups } from "@/lib/admin-cache"
import { homeworkApi, lessonsApi, paymentsApi, studentsApi } from "@/lib/api"
import {
  computeStudentAttendanceRates,
  type StudentAttendanceStat,
} from "@/lib/attendance-stats"
import {
  formatLessonScheduleTime,
  groupToLessonSchedule,
  sortWeekdays,
  type LessonSchedule,
  type StudentContextResponse,
} from "@/lib/lesson-schedule"
import { cn } from "@/lib/utils"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { StudentDetailModalSkeleton } from "./skeletons"
import { SendStudentNotificationDialog } from "./send-student-notification-dialog"
import {
  RecordPaymentDialog,
  type RecordPaymentTarget,
} from "./record-payment-dialog"
import {
  defaultPeriodMonth,
  findPaymentForMonth,
  formatPeriodLabel,
  groupMonthlyFee,
} from "@/lib/finance"
import { periodMonthOf } from "@/lib/payment-period"

const STATUS_CLS: Record<string, string> = {
  pending: "bg-slate-100 text-slate-700 ring-slate-200",
  in_progress: "bg-amber-50 text-amber-800 ring-amber-100",
  submitted: "bg-sky-50 text-sky-800 ring-sky-100",
  graded: "bg-emerald-50 text-emerald-800 ring-emerald-100",
}

const STATUS_KEY: Record<string, string> = {
  pending: "homework.status.pending",
  in_progress: "homework.status.inProgress",
  submitted: "homework.status.submitted",
  graded: "homework.status.graded",
}

const WEEKDAY_I18N: Record<number, string> = {
  0: "attendance.weekday.sun",
  1: "attendance.weekday.mon",
  2: "attendance.weekday.tue",
  3: "attendance.weekday.wed",
  4: "attendance.weekday.thu",
  5: "attendance.weekday.fri",
  6: "attendance.weekday.sat",
}

const PAYMENT_STATUS_CLS: Record<string, string> = {
  paid: "bg-emerald-50 text-emerald-800 ring-emerald-100",
  partial: "bg-sky-50 text-sky-800 ring-sky-100",
  pending: "bg-slate-100 text-slate-700 ring-slate-200",
  overdue: "bg-rose-50 text-rose-700 ring-rose-100",
}

const PAYMENT_STATUS_KEY: Record<string, string> = {
  paid: "pay.status.paid",
  partial: "pay.status.partial",
  pending: "pay.status.pending",
  overdue: "pay.status.overdue",
}

const RECENT_HOMEWORK_LIMIT = 5
const RECENT_PAYMENTS_LIMIT = 4

function isCheatingFailed(sub: HomeworkSubmission): boolean {
  return sub.integrityStatus === "cheating_detected" || sub.attempt?.failedDueToCheating === true
}

function submissionAccuracy(sub: HomeworkSubmission): number | null {
  const attempt = sub.attempt
  if (!attempt || attempt.totalQuestions <= 0) return null
  return Math.round((attempt.correctCount / attempt.totalQuestions) * 100)
}

function homeworkResultBadge(
  sub: HomeworkSubmission,
  t: (key: string, vars?: Record<string, string | number>) => string,
): { label: string; cls: string } {
  if (isCheatingFailed(sub)) {
    return { label: t("homework.status.failed"), cls: "bg-rose-50 text-rose-700 ring-rose-100" }
  }
  const accuracy = submissionAccuracy(sub)
  if (accuracy != null && (sub.status === "submitted" || sub.status === "graded")) {
    return { label: `${accuracy}%`, cls: pctBadgeClass(accuracy) }
  }
  const key = STATUS_KEY[sub.status] ?? STATUS_KEY.pending
  return { label: t(key), cls: STATUS_CLS[sub.status] ?? STATUS_CLS.pending }
}

function pctBadgeClass(pct: number): string {
  if (pct >= 80) return "bg-emerald-50 text-emerald-800 ring-emerald-100"
  if (pct >= 60) return "bg-sky-50 text-sky-800 ring-sky-100"
  if (pct >= 40) return "bg-amber-50 text-amber-800 ring-amber-100"
  return "bg-rose-50 text-rose-800 ring-rose-100"
}

function pctTone(pct: number | null): {
  bar: string
  accent: string
  labelKey: string
} {
  if (pct == null) {
    return {
      bar: "bg-slate-300",
      accent: "bg-slate-100 text-slate-600",
      labelKey: "students.tone.none",
    }
  }
  if (pct >= 80) {
    return {
      bar: "bg-emerald-500",
      accent: "bg-emerald-50 text-emerald-700",
      labelKey: "students.tone.strong",
    }
  }
  if (pct >= 60) {
    return {
      bar: "bg-sky-500",
      accent: "bg-sky-50 text-sky-700",
      labelKey: "students.tone.good",
    }
  }
  if (pct >= 40) {
    return {
      bar: "bg-amber-500",
      accent: "bg-amber-50 text-amber-800",
      labelKey: "students.tone.fair",
    }
  }
  return {
    bar: "bg-rose-500",
    accent: "bg-rose-50 text-rose-700",
    labelKey: "students.tone.weak",
  }
}

interface StudentDetailModalProps {
  student: Student | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase()
}

interface DetailData {
  progress: StudentProgress
  group?: Group
  context: StudentContextResponse | null
  attendance: StudentAttendanceStat | null
  homeworkRows: Array<{ hw: HomeworkAssignment; sub: HomeworkSubmission }>
  payments: Payment[]
}

export function StudentDetailModal({ student, open, onOpenChange }: StudentDetailModalProps) {
  const { t, locale, formatMoney, formatDate } = useI18n()
  const [data, setData] = useState<DetailData | null>(null)
  const [loading, setLoading] = useState(false)
  const [showNotify, setShowNotify] = useState(false)
  const [paymentTarget, setPaymentTarget] = useState<RecordPaymentTarget | null>(null)

  useEffect(() => {
    if (!student || !open) {
      setData(null)
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)

    const load = async () => {
      try {
        const [progress, groups, homeworkList, submissions, allPayments, context] =
          await Promise.all([
            studentsApi.progress(student.id),
            getGroups(),
            homeworkApi.list(),
            homeworkApi.submissions({ studentId: student.id }),
            paymentsApi.list({ studentId: student.id }),
            studentsApi.context(student.id).catch(() => null),
          ])

        if (cancelled) return

        const group = student.groupId
          ? groups.find((g) => g.id === student.groupId)
          : undefined

        let attendance: StudentAttendanceStat | null = null
        if (group?.id) {
          try {
            const lessons = await lessonsApi.list({ groupId: group.id })
            const rates = computeStudentAttendanceRates(lessons, [
              {
                id: student.id,
                groupJoinedAt: student.groupJoinedAt ?? student.joinedAt,
              },
            ])
            attendance = rates.get(student.id) ?? null
          } catch {
            attendance = null
          }
        }

        if (cancelled) return

        const homeworkRows = submissions
          .map((sub) => {
            const hw = homeworkList.find((h) => h.id === sub.homeworkId)
            return hw ? { hw, sub } : null
          })
          .filter(Boolean) as Array<{ hw: HomeworkAssignment; sub: HomeworkSubmission }>
        homeworkRows.sort(
          (a, b) => new Date(b.hw.createdAt).getTime() - new Date(a.hw.createdAt).getTime(),
        )

        const payments = [...allPayments].sort(
          (a, b) => new Date(b.dueDate).getTime() - new Date(a.dueDate).getTime(),
        )

        setData({ progress, group, context, attendance, homeworkRows, payments })
      } catch {
        if (!cancelled) setData(null)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [student, open])

  if (!student) return null

  const subjectLabel = (group?: Group) => {
    const s = group?.subject
    if (!s) return null
    return locale === "ru" ? s.nameRu : locale === "en" ? s.nameEn : s.nameUz
  }

  const formatSchedule = (schedule: LessonSchedule | null | undefined) => {
    const time = formatLessonScheduleTime(schedule)
    if (!time || !schedule?.weekdays?.length) return null
    const days = sortWeekdays(schedule.weekdays)
      .map((d) => t(WEEKDAY_I18N[d] ?? "attendance.weekday.mon"))
      .join(", ")
    return `${days} · ${time}`
  }

  const enrollmentGroupName = data?.group?.name ?? data?.context?.groupName ?? null
  const enrollmentSubject = subjectLabel(data?.group)
  const enrollmentTeacher = data?.context?.teacherName ?? null
  const enrollmentSchedule = formatSchedule(
    data?.context?.lessonSchedule ??
      (data?.group ? groupToLessonSchedule(data.group) : null),
  )

  const recentHomework = data?.homeworkRows.slice(0, RECENT_HOMEWORK_LIMIT) ?? []
  const recentPayments = data?.payments.slice(0, RECENT_PAYMENTS_LIMIT) ?? []

  const avgScore =
    data?.progress.averageScore != null ? Math.round(data.progress.averageScore) : null
  const attendanceRate = data?.attendance?.rate ?? null
  const hwDonePct =
    data && data.progress.totalHomework > 0
      ? Math.round((data.progress.completedHomework / data.progress.totalHomework) * 100)
      : null

  const scoreTone = pctTone(avgScore)
  const attendanceTone = pctTone(attendanceRate)
  const hwTone = pctTone(hwDonePct)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="!max-w-3xl flex w-[95vw] max-h-[90vh] flex-col gap-0 overflow-hidden p-0"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <DialogHeader className="relative shrink-0 overflow-hidden border-b border-slate-200/80 bg-gradient-to-br from-slate-50 via-white to-sky-50/40 px-6 py-5">
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-sky-500 via-blue-500 to-slate-400"
            aria-hidden="true"
          />
          <div className="flex items-start gap-4">
            <div className="relative shrink-0">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-blue-600 text-lg font-bold text-white shadow-sm ring-4 ring-white">
                {initials(student.name)}
              </div>
              <span
                className={cn(
                  "absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full ring-2 ring-white",
                  student.isActive === false ? "bg-rose-500" : "bg-emerald-500",
                )}
                title={
                  student.isActive === false ? t("students.inactive") : t("students.active")
                }
                aria-hidden="true"
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <DialogTitle className="text-xl tracking-tight text-slate-900">
                  {student.name}
                </DialogTitle>
                {student.isActive === false ? (
                  <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-rose-700 ring-1 ring-rose-100">
                    {t("students.inactive")}
                  </span>
                ) : (
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-700 ring-1 ring-emerald-100">
                    {t("students.active")}
                  </span>
                )}
              </div>
              <DialogDescription className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-500">
                <span className="inline-flex items-center rounded-md bg-slate-100/80 px-1.5 py-0.5 font-mono text-[11px] text-slate-600 ring-1 ring-slate-200/80">
                  @{student.login}
                </span>
                {student.email ? (
                  <span className="inline-flex items-center gap-1">
                    <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                    {student.email}
                  </span>
                ) : null}
                {student.phone ? (
                  <span className="inline-flex items-center gap-1">
                    <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                    {student.phone}
                  </span>
                ) : null}
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("students.joined", {
                    date: formatDate(student.joinedAt),
                  })}
                </span>
                {student.deletedAt ? (
                  <span className="inline-flex items-center gap-1 text-rose-600">
                    {t("students.deactivated", {
                      date: new Date(student.deletedAt).toLocaleString(),
                    })}
                  </span>
                ) : null}
              </DialogDescription>
              {!loading && data && enrollmentGroupName ? (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <MetaChip icon={Users} label={enrollmentGroupName} />
                  {enrollmentSubject ? (
                    <MetaChip icon={BookOpen} label={enrollmentSubject} />
                  ) : null}
                  {enrollmentTeacher ? (
                    <MetaChip icon={UserRound} label={enrollmentTeacher} />
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        </DialogHeader>

        <div
          className="min-h-0 flex-1 space-y-5 overflow-y-auto bg-[#F8FAFC] px-6 py-5"
          aria-busy={loading}
        >
          {loading ? (
            <StudentDetailModalSkeleton />
          ) : !data ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-500">
              {t("students.loadError")}
            </div>
          ) : (
            <div className="space-y-5 animate-in fade-in-0 slide-in-from-bottom-2 duration-300 motion-reduce:animate-none">
              <section>
                <div className="mb-3 flex items-end justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold tracking-tight text-slate-900">
                      {t("students.performance")}
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {enrollmentSubject
                        ? t("students.performanceHintSubject", { subject: enrollmentSubject })
                        : t("students.performanceHint")}
                    </p>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-white to-slate-50 p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    <MetricCard
                      icon={TrendingUp}
                      label={t("students.avgScore")}
                      value={avgScore != null ? `${avgScore}%` : "—"}
                      hint={t(scoreTone.labelKey)}
                      accent={scoreTone.accent}
                      progress={avgScore}
                      progressClass={scoreTone.bar}
                    />
                    <MetricCard
                      icon={CheckCircle2}
                      label={t("students.hwProgress")}
                      value={t("students.hwCompletedOf", {
                        done: data.progress.completedHomework,
                        total: data.progress.totalHomework,
                      })}
                      hint={
                        hwDonePct != null
                          ? t("students.hwDonePct", { pct: hwDonePct })
                          : t("students.tone.none")
                      }
                      accent={hwTone.accent}
                      progress={hwDonePct}
                      progressClass={hwTone.bar}
                    />
                    <MetricCard
                      icon={Clock}
                      label={t("students.pendingHw")}
                      value={String(data.progress.pendingHomework)}
                      hint={
                        data.progress.pendingHomework === 0
                          ? t("students.pendingClear")
                          : t("students.pendingWaiting")
                      }
                      accent={
                        data.progress.pendingHomework > 0
                          ? "bg-amber-50 text-amber-800"
                          : "bg-slate-100 text-slate-600"
                      }
                    />
                    <MetricCard
                      icon={Users}
                      label={t("students.attendance")}
                      value={attendanceRate != null ? `${attendanceRate}%` : "—"}
                      hint={
                        data.attendance && data.attendance.total > 0
                          ? t("groups.attendanceTitle", {
                              attended: data.attendance.attended,
                              total: data.attendance.total,
                            })
                          : t(attendanceTone.labelKey)
                      }
                      accent={attendanceTone.accent}
                      progress={attendanceRate}
                      progressClass={attendanceTone.bar}
                    />
                  </div>

                  {data.progress.unpaidTotal > 0 ? (
                    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-rose-100 bg-rose-50 px-3 py-2.5 text-sm text-rose-800">
                      <Wallet className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="flex-1">
                        {t("students.unpaid")}:{" "}
                        <span className="font-semibold tabular-nums">
                          {formatMoney(data.progress.unpaidTotal)}
                        </span>
                      </span>
                      {student.groupId ? (
                        <Button
                          type="button"
                          size="sm"
                          className="h-8 bg-emerald-600 hover:bg-emerald-700"
                          onClick={() => {
                            const periodMonth = defaultPeriodMonth()
                            const payment = findPaymentForMonth(
                              data.payments,
                              student.id,
                              periodMonth,
                            )
                            const expected =
                              payment?.amount ??
                              groupMonthlyFee(data.group) ??
                              0
                            setPaymentTarget({
                              student,
                              groupId: student.groupId!,
                              expected,
                              periodMonth,
                              payment: payment ?? null,
                            })
                          }}
                        >
                          {t("finance.action.recordPayment")}
                        </Button>
                      ) : null}
                    </div>
                  ) : student.groupId ? (
                    <div className="mt-3">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8"
                        onClick={() => {
                          const periodMonth = defaultPeriodMonth()
                          const payment = findPaymentForMonth(
                            data.payments,
                            student.id,
                            periodMonth,
                          )
                          const expected =
                            payment?.amount ?? groupMonthlyFee(data.group) ?? 0
                          setPaymentTarget({
                            student,
                            groupId: student.groupId!,
                            expected,
                            periodMonth,
                            payment: payment ?? null,
                          })
                        }}
                      >
                        {t("finance.action.recordPayment")}
                      </Button>
                    </div>
                  ) : null}
                </div>
              </section>

              <section>
                <h3 className="mb-3 text-sm font-semibold tracking-tight text-slate-900">
                  {t("students.enrollment")}
                </h3>
                {enrollmentGroupName ? (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <EnrollmentTile
                      icon={Users}
                      label={t("students.group")}
                      value={enrollmentGroupName}
                    />
                    {enrollmentSubject ? (
                      <EnrollmentTile
                        icon={BookOpen}
                        label={t("students.subject")}
                        value={enrollmentSubject}
                      />
                    ) : null}
                    {enrollmentTeacher ? (
                      <EnrollmentTile
                        icon={UserRound}
                        label={t("students.teacher")}
                        value={enrollmentTeacher}
                      />
                    ) : null}
                    {enrollmentSchedule ? (
                      <EnrollmentTile
                        icon={Calendar}
                        label={t("students.schedule")}
                        value={enrollmentSchedule}
                      />
                    ) : null}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-8 text-center text-sm text-slate-500">
                    {t("students.noGroupAssigned")}
                  </div>
                )}
              </section>

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <section className="min-w-0">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold tracking-tight text-slate-900">
                      {t("students.homeworkHistory")}
                    </h3>
                    {data.homeworkRows.length > RECENT_HOMEWORK_LIMIT ? (
                      <span className="text-[11px] font-medium tabular-nums text-slate-400">
                        {t("students.showingOf", {
                          shown: recentHomework.length,
                          total: data.homeworkRows.length,
                        })}
                      </span>
                    ) : null}
                  </div>
                  {recentHomework.length === 0 ? (
                    <EmptyBlock text={t("students.noHomework")} />
                  ) : (
                    <ul className="space-y-2">
                      {recentHomework.map(({ hw, sub }, index) => {
                        const resultBadge = homeworkResultBadge(sub, t)
                        const accuracy = submissionAccuracy(sub)
                        return (
                          <li
                            key={sub.id}
                            className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 shadow-[0_1px_0_rgba(15,23,42,0.03)] transition-colors duration-200 hover:border-slate-300 hover:bg-slate-50/80 motion-reduce:transition-none"
                            style={{ animationDelay: `${index * 40}ms` }}
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-900">
                                {hw.title}
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                                <span className="inline-flex items-center gap-1">
                                  <Calendar className="h-3 w-3" aria-hidden="true" />
                                  {t("students.due", {
                                    date: formatDate(hw.dueAt),
                                  })}
                                </span>
                                {accuracy != null && sub.attempt ? (
                                  <span className="tabular-nums text-slate-600">
                                    {t("students.correctCount", {
                                      correct: sub.attempt.correctCount,
                                      total: sub.attempt.totalQuestions,
                                    })}
                                  </span>
                                ) : null}
                              </div>
                            </div>
                            <span
                              className={cn(
                                "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums ring-1",
                                accuracy == null && "uppercase tracking-wide",
                                resultBadge.cls,
                              )}
                            >
                              {resultBadge.label}
                            </span>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </section>

                <section className="min-w-0">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold tracking-tight text-slate-900">
                      {t("students.paymentHistory")}
                    </h3>
                    {data.payments.length > RECENT_PAYMENTS_LIMIT ? (
                      <span className="text-[11px] font-medium tabular-nums text-slate-400">
                        {t("students.showingOf", {
                          shown: recentPayments.length,
                          total: data.payments.length,
                        })}
                      </span>
                    ) : null}
                  </div>
                  {recentPayments.length === 0 ? (
                    <EmptyBlock text={t("students.noPayments")} />
                  ) : (
                    <ul className="space-y-2">
                      {recentPayments.map((p) => {
                        const statusKey =
                          PAYMENT_STATUS_KEY[p.status] ?? PAYMENT_STATUS_KEY.pending
                        const statusCls =
                          PAYMENT_STATUS_CLS[p.status] ?? PAYMENT_STATUS_CLS.pending
                        return (
                          <li
                            key={p.id}
                            className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 shadow-[0_1px_0_rgba(15,23,42,0.03)] transition-colors duration-200 hover:border-slate-300 hover:bg-slate-50/80 motion-reduce:transition-none"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-900">
                                {formatPeriodLabel(periodMonthOf(p), locale)}
                              </p>
                              <p className="mt-1 text-[11px] text-slate-500">
                                {t("students.due", {
                                  date: formatDate(p.dueDate),
                                })}
                                {p.paidDate
                                  ? ` · ${t("students.paidOn", {
                                      date: formatDate(p.paidDate),
                                    })}`
                                  : ""}
                              </p>
                            </div>
                            <div className="flex shrink-0 flex-col items-end gap-1">
                              <span className="text-sm font-semibold tabular-nums text-slate-900">
                                {formatMoney(p.amount)}
                              </span>
                              <span
                                className={cn(
                                  "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1",
                                  statusCls,
                                )}
                              >
                                {t(statusKey)}
                              </span>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </section>
              </div>

              {student.notes ? (
                <section className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="mb-2 flex items-center gap-2 text-sm font-semibold tracking-tight text-slate-900">
                    <StickyNote className="h-4 w-4 text-slate-500" aria-hidden="true" />
                    {t("students.notesSection")}
                  </div>
                  <p className="text-sm leading-relaxed text-slate-700">{student.notes}</p>
                </section>
              ) : null}
            </div>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-slate-200 bg-white px-6 py-3">
          <Button
            variant="outline"
            onClick={() => setShowNotify(true)}
            className="cursor-pointer gap-1.5 transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-sky-500"
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
            {t("students.sendNotification")}
          </Button>
          <Button
            variant="outline"
            className="cursor-pointer transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-sky-500"
            onClick={() => onOpenChange(false)}
          >
            {t("common.close")}
          </Button>
        </div>
      </DialogContent>

      <SendStudentNotificationDialog
        student={student}
        open={showNotify}
        onOpenChange={setShowNotify}
      />
      <RecordPaymentDialog
        target={paymentTarget}
        open={!!paymentTarget}
        onOpenChange={(next) => {
          if (!next) setPaymentTarget(null)
        }}
        onSaved={(saved) => {
          setData((prev) => {
            if (!prev) return prev
            const idx = prev.payments.findIndex((p) => p.id === saved.id)
            const payments =
              idx >= 0
                ? prev.payments.map((p, i) => (i === idx ? saved : p))
                : [saved, ...prev.payments]
            return { ...prev, payments }
          })
        }}
      />
    </Dialog>
  )
}

function MetaChip({
  icon: Icon,
  label,
}: {
  icon: typeof Users
  label: string
}) {
  return (
    <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-medium text-slate-700 ring-1 ring-slate-200/90">
      <Icon className="h-3 w-3 shrink-0 text-slate-500" aria-hidden="true" />
      <span className="truncate">{label}</span>
    </span>
  )
}

function EnrollmentTile({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Users
  label: string
  value: string
}) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 transition-colors duration-200 hover:border-slate-300 motion-reduce:transition-none">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
        <Icon className="h-4 w-4" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          {label}
        </p>
        <p className="mt-0.5 text-sm font-semibold leading-snug text-slate-900">{value}</p>
      </div>
    </div>
  )
}

function MetricCard({
  icon: Icon,
  label,
  value,
  hint,
  accent,
  progress,
  progressClass,
}: {
  icon: typeof Clock
  label: string
  value: string
  hint?: string
  accent: string
  progress?: number | null
  progressClass?: string
}) {
  return (
    <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          {label}
        </p>
        <span
          className={cn(
            "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
            accent,
          )}
        >
          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      </div>
      <p className="mt-1.5 text-2xl font-bold tabular-nums tracking-tight text-slate-900" title={value}>
        {value}
      </p>
      {hint ? <p className="mt-0.5 truncate text-[11px] text-slate-500">{hint}</p> : null}
      {typeof progress === "number" ? (
        <div
          className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-slate-100"
          role="progressbar"
          aria-valuenow={progress}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={label}
        >
          <div
            className={cn(
              "h-full rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none",
              progressClass ?? "bg-slate-400",
            )}
            style={{ width: `${Math.max(0, Math.min(100, progress))}%` }}
          />
        </div>
      ) : null}
    </div>
  )
}

function EmptyBlock({ text }: { text: string }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-8 text-center text-sm text-slate-500">
      {text}
    </div>
  )
}
