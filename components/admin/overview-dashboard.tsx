"use client"

import { useEffect, useMemo, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import {
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
} from "recharts"
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Coins,
  TrendingUp,
  Users,
} from "lucide-react"
import type {
  Group,
  HomeworkAssignment,
  HomeworkSubmission,
  Payment,
  Student,
} from "@/lib/admin-storage"
import { useAdminData } from "@/lib/admin-data-context"
import { StatCardsSkeleton, TableCardSkeleton } from "./skeletons"
import { DashboardKpiBoard, type MetricSnapshot } from "./dashboard-kpi-board"
import { adminApi, homeworkApi, paymentsApi, type AdminDashboardStats } from "@/lib/api"
import { cn, formatMoney } from "@/lib/utils"
import { TeacherLessonsCalendar } from "./teacher-lessons-calendar"
import { groupToLessonSchedule, todayDateString, upcomingScheduledLessons } from "@/lib/lesson-schedule"
import { useI18n } from "@/lib/i18n/i18n-provider"

interface Props {
  refreshKey?: number
  onSelectTab?: (id: string) => void
  /** Accent colour for the role (teacher → violet, admin → red). */
  accent?: "rose" | "violet"
  /** Teachers see teaching tools (calendar, homework) — not finance. */
  variant?: "admin" | "teacher"
}

export default function OverviewDashboard({
  refreshKey = 0,
  onSelectTab,
  accent = "rose",
  variant = "admin",
}: Props) {
  const isTeacher = variant === "teacher"
  const { t, formatMoney: fmtMoney } = useI18n()
  const { students, groups } = useAdminData()
  const [homework, setHomework] = useState<HomeworkAssignment[]>([])
  const [submissions, setSubmissions] = useState<HomeworkSubmission[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [platformStats, setPlatformStats] = useState<AdminDashboardStats | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    const tasks: Promise<unknown>[] = [homeworkApi.check()]
    if (!isTeacher) {
      tasks.push(paymentsApi.list())
      tasks.push(adminApi.dashboard().catch(() => null))
    }

    Promise.all(tasks)
      .then((results) => {
        if (cancelled) return
        const check = results[0] as { assignments: HomeworkAssignment[]; records: HomeworkSubmission[] }
        setHomework(check.assignments)
        setSubmissions(check.records)
        if (!isTeacher) {
          setPayments((results[1] as Payment[]) ?? [])
          setPlatformStats((results[2] as AdminDashboardStats | null) ?? null)
        } else {
          setPayments([])
          setPlatformStats(null)
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [refreshKey, isTeacher])

  const now = Date.now()
  const day = 1000 * 60 * 60 * 24

  const accentRing = accent === "violet" ? "ring-violet-200" : "ring-rose-200"
  const accentChip = accent === "violet" ? "bg-violet-50 text-violet-700" : "bg-rose-50 text-rose-700"

  const studentStats = useMemo(() => {
    const total = students.length
    const inGroup = students.filter((s) => Boolean(s.groupId)).length
    const newThisMonth = students.filter((s) => {
      const t = new Date(s.joinedAt).getTime()
      return now - t < day * 30
    }).length
    return { total, inGroup, unassigned: total - inGroup, newThisMonth }
  }, [students, now])

  const groupStats = useMemo(() => {
    const total = groups.length
    const avg = total ? Math.round(((students.filter((s) => s.groupId).length / total) * 10)) / 10 : 0
    return { total, avgPerGroup: avg }
  }, [groups, students])

  const homeworkStats = useMemo(() => {
    const total = homework.length
    const overdue = homework.filter((h) => new Date(h.dueAt).getTime() < now).length
    const upcoming = homework
      .filter((h) => new Date(h.dueAt).getTime() >= now)
      .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime())
    return { total, overdue, upcoming }
  }, [homework, now])

  const submissionStats = useMemo(() => {
    const buckets = { pending: 0, in_progress: 0, submitted: 0, graded: 0 }
    let scoreSum = 0
    let scoreCount = 0
    for (const s of submissions) {
      buckets[s.status] += 1
      if (typeof s.score === "number") {
        scoreSum += s.score
        scoreCount += 1
      }
    }
    const total = submissions.length
    const completionRate = total ? Math.round(((buckets.submitted + buckets.graded) / total) * 100) : 0
    const avgScore = scoreCount ? Math.round((scoreSum / scoreCount) * 10) / 10 : null
    const needGrading = buckets.submitted
    return { ...buckets, total, completionRate, avgScore, needGrading }
  }, [submissions])

  const paymentStats = useMemo(() => {
    let expected = 0
    let collected = 0
    let pending = 0
    let overdue = 0
    let collectedThisMonth = 0

    const monthAgo = now - day * 30
    for (const p of payments) {
      expected += p.amount
      if (p.status === "paid") {
        collected += p.amount
        if (p.paidDate && new Date(p.paidDate).getTime() >= monthAgo) {
          collectedThisMonth += p.amount
        }
      } else if (p.status === "overdue") {
        overdue += p.amount
      } else {
        pending += p.amount
      }
    }
    const rate = expected ? Math.round((collected / expected) * 100) : 0
    return { expected, collected, pending, overdue, collectedThisMonth, rate }
  }, [payments, now])

  const studentById = useMemo(() => {
    const map = new Map<string, Student>()
    students.forEach((s) => map.set(s.id, s))
    return map
  }, [students])
  const groupById = useMemo(() => {
    const map = new Map<string, Group>()
    groups.forEach((g) => map.set(g.id, g))
    return map
  }, [groups])

  const overduePayments = useMemo(() => {
    return payments
      .filter((p) => p.status === "overdue")
      .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime())
      .slice(0, 5)
  }, [payments])

  const upcomingHomework = useMemo(() => homeworkStats.upcoming.slice(0, 5), [homeworkStats])

  const groupsWithSchedule = useMemo(
    () => groups.filter((g) => groupToLessonSchedule(g)),
    [groups],
  )

  const lessonsThisWeek = useMemo(() => {
    const today = todayDateString()
    const end = new Date()
    end.setDate(end.getDate() + 6)
    const endStr = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, "0")}-${String(end.getDate()).padStart(2, "0")}`
    return upcomingScheduledLessons(groupsWithSchedule, today, 6).filter(
      (s) => s.date <= endStr,
    ).length
  }, [groupsWithSchedule])

  const submissionPieData = [
    { name: t("dash.pending"), value: submissionStats.pending, color: "#cbd5e1" },
    { name: t("dash.inProgress"), value: submissionStats.in_progress, color: "#fbbf24" },
    { name: t("dash.submitted"), value: submissionStats.submitted, color: "#60a5fa" },
    { name: t("dash.graded"), value: submissionStats.graded, color: "#34d399" },
  ].filter((d) => d.value > 0)

  const paymentPieData = [
    { name: t("dash.collected"), value: paymentStats.collected, color: "#34d399" },
    { name: t("dash.pending"), value: paymentStats.pending, color: "#fbbf24" },
    { name: t("dash.overdue"), value: paymentStats.overdue, color: "#fb7185" },
  ].filter((d) => d.value > 0)

  const kpiMetrics: MetricSnapshot = useMemo(
    () => ({
      revenue30d: {
        value: fmtMoney(paymentStats.collectedThisMonth),
        sub: t("dash.subCollectionRate", { rate: paymentStats.rate }),
        tab: "finance",
      },
      newStudentsMonth: {
        value: studentStats.newThisMonth,
        sub: t("dash.subInGroups", { n: studentStats.inGroup }),
        tab: "students",
      },
      newStudentsToday: {
        value: platformStats?.newRegistrationsToday ?? 0,
        sub: t("dash.subToday"),
        tab: "students",
      },
      overdue: {
        value: fmtMoney(paymentStats.overdue),
        sub:
          paymentStats.overdue > 0 ? t("dash.subNeedsAttention") : t("dash.subAllCaughtUp"),
        tab: "finance",
      },
      students: {
        value: studentStats.total,
        sub: t("dash.subInGroups", { n: studentStats.inGroup }),
        tab: "students",
      },
      groups: {
        value: groupStats.total,
        sub: t("dash.subAvgPerGroup", { n: groupStats.avgPerGroup }),
        tab: "groups",
      },
      toGrade: {
        value: submissionStats.needGrading,
        sub:
          submissionStats.avgScore !== null
            ? t("dash.subAvgScore", {
                score: submissionStats.avgScore,
                rate: submissionStats.completionRate,
              })
            : t("dash.subCompletion", { rate: submissionStats.completionRate }),
        tab: "homework",
      },
      lessonsWeek: {
        value: lessonsThisWeek,
        sub:
          groupsWithSchedule.length > 0
            ? t("dash.subGroupsScheduled", { n: groupsWithSchedule.length })
            : t("dash.subNoSchedules"),
        tab: "groups",
      },
      unassigned: {
        value: studentStats.unassigned,
        sub: t("dash.subNoGroup"),
        tab: "students",
      },
      completionRate: {
        value: `${submissionStats.completionRate}%`,
        sub: t("dash.subSubmissions", { n: submissionStats.total }),
        tab: "homework",
      },
      expectedTotal: {
        value: fmtMoney(paymentStats.expected),
        sub: t("dash.subCollectedTotal", { amount: fmtMoney(paymentStats.collected) }),
        tab: "finance",
      },
    }),
    [
      paymentStats,
      studentStats,
      platformStats,
      groupStats,
      submissionStats,
      lessonsThisWeek,
      groupsWithSchedule.length,
      isTeacher,
      t,
      fmtMoney,
    ],
  )

  if (loading) {
    return (
      <div className="space-y-6">
        <StatCardsSkeleton count={isTeacher ? 6 : 10} />
        {isTeacher ? (
          <TableCardSkeleton rows={8} columns={3} />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <TableCardSkeleton rows={5} columns={3} />
            <TableCardSkeleton rows={5} columns={3} />
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <DashboardKpiBoard
        variant={isTeacher ? "teacher" : "admin"}
        metrics={kpiMetrics}
        onSelectTab={onSelectTab}
      />

      {isTeacher && (
        <TeacherLessonsCalendar
          groups={groups}
          students={students}
          onOpenGroups={() => onSelectTab?.("groups")}
        />
      )}

      {/* Financial + Homework status */}
      <div className={cn("grid grid-cols-1 gap-6", !isTeacher && "lg:grid-cols-2")}>
        {!isTeacher && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Coins className="h-5 w-5 text-emerald-600" />
                  {t("dash.paymentsBreakdown")}
                </CardTitle>
                <CardDescription>
                  {t("dash.expectedAcross", { amount: formatMoney(paymentStats.expected) })}
                </CardDescription>
              </div>
              <Badge variant="secondary" className={cn("text-xs", accentChip)}>
                {t("dash.pctCollected", { rate: paymentStats.rate })}
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-[180px_1fr] items-center gap-6">
              <div className="relative h-[180px]">
                {paymentPieData.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-xs text-slate-400">
                    {t("dash.noPaymentsYet")}
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={paymentPieData}
                        dataKey="value"
                        innerRadius={50}
                        outerRadius={75}
                        paddingAngle={2}
                        stroke="none"
                      >
                        {paymentPieData.map((d) => (
                          <Cell key={d.name} fill={d.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value: number) => formatMoney(value)}
                        contentStyle={{
                          borderRadius: 12,
                          border: "1px solid #e2e8f0",
                          boxShadow: "0 4px 14px rgba(0,0,0,0.06)",
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                )}
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">{t("dash.collected")}</p>
                  <p className="text-base font-bold tabular-nums text-slate-900">
                    {paymentStats.rate}%
                  </p>
                </div>
              </div>
              <div className="space-y-2">
                <LegendRow color="#34d399" label={t("dash.collected")} value={formatMoney(paymentStats.collected)} />
                <LegendRow color="#fbbf24" label={t("dash.pending")} value={formatMoney(paymentStats.pending)} />
                <LegendRow color="#fb7185" label={t("dash.overdue")} value={formatMoney(paymentStats.overdue)} />
                <div className="my-2 h-px bg-slate-100" />
                <LegendRow
                  color="#0f172a"
                  label={t("dash.expectedTotal")}
                  value={formatMoney(paymentStats.expected)}
                  bold
                />
              </div>
            </div>
          </CardContent>
        </Card>
        )}

        <Card className={cn(isTeacher && "lg:col-span-1")}>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <ClipboardList className="h-5 w-5 text-blue-600" />
                  {t("dash.homeworkStatus")}
                </CardTitle>
                <CardDescription>
                  {t("dash.submissionsTracked", { n: submissionStats.total })}
                </CardDescription>
              </div>
              <Badge variant="secondary" className="bg-blue-50 text-blue-700 text-xs">
                {t("dash.pctDone", { rate: submissionStats.completionRate })}
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-[180px_1fr] items-center gap-6">
              <div className="relative h-[180px]">
                {submissionPieData.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-xs text-slate-400">
                    {t("dash.noSubmissionsYet")}
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={submissionPieData}
                        dataKey="value"
                        innerRadius={50}
                        outerRadius={75}
                        paddingAngle={2}
                        stroke="none"
                      >
                        {submissionPieData.map((d) => (
                          <Cell key={d.name} fill={d.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          borderRadius: 12,
                          border: "1px solid #e2e8f0",
                          boxShadow: "0 4px 14px rgba(0,0,0,0.06)",
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                )}
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">{t("dash.avgScore")}</p>
                  <p className="text-base font-bold tabular-nums text-slate-900">
                    {submissionStats.avgScore !== null ? submissionStats.avgScore : "—"}
                  </p>
                </div>
              </div>
              <div className="space-y-2">
                <LegendRow color="#cbd5e1" label={t("dash.pending")} value={String(submissionStats.pending)} />
                <LegendRow color="#fbbf24" label={t("dash.inProgress")} value={String(submissionStats.in_progress)} />
                <LegendRow color="#60a5fa" label={t("dash.submitted")} value={String(submissionStats.submitted)} />
                <LegendRow color="#34d399" label={t("dash.graded")} value={String(submissionStats.graded)} />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Lists: deadlines & overdue */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CalendarClock className="h-5 w-5 text-amber-600" />
              {t("dash.upcomingDeadlines")}
            </CardTitle>
            <CardDescription>
              {t("dash.nextHomeworkDue")}
              {homeworkStats.overdue > 0 && (
                <span className="ml-1 text-rose-600">
                  {t("dash.overdueCount", { n: homeworkStats.overdue })}
                </span>
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0">
            {upcomingHomework.length === 0 ? (
              <p className="text-sm text-slate-500">{t("dash.noUpcomingDeadlines")}</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {upcomingHomework.map((h) => {
                  const group = groupById.get(h.groupId)
                  const due = new Date(h.dueAt)
                  const daysLeft = Math.max(0, Math.ceil((due.getTime() - now) / day))
                  return (
                    <li
                      key={h.id}
                      className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-slate-900">{h.title}</p>
                        <p className="truncate text-xs text-slate-500">
                          {group?.name ?? t("dash.unknownGroup")} · {h.subject}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-xs font-semibold text-slate-900">
                          {due.toLocaleDateString(undefined, { day: "2-digit", month: "short" })}
                        </p>
                        <p
                          className={cn(
                            "text-[11px]",
                            daysLeft <= 1 ? "text-rose-600" : daysLeft <= 3 ? "text-amber-600" : "text-slate-500",
                          )}
                        >
                          {daysLeft === 0
                            ? t("dash.today")
                            : daysLeft === 1
                              ? t("dash.oneDay")
                              : t("dash.nDays", { n: daysLeft })}
                        </p>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        {isTeacher ? (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-violet-600" />
                {t("dash.overdueHomework")}
              </CardTitle>
              <CardDescription>
                {homeworkStats.overdue > 0
                  ? t("dash.assignmentsPastDue", { n: homeworkStats.overdue })
                  : t("dash.allDeadlinesOnTrack")}
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-0">
              {homeworkStats.overdue === 0 ? (
                <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" />
                  {t("dash.noOverdueAssignments")}
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {homework
                    .filter((h) => new Date(h.dueAt).getTime() < now)
                    .sort((a, b) => new Date(b.dueAt).getTime() - new Date(a.dueAt).getTime())
                    .slice(0, 5)
                    .map((h) => {
                      const group = groupById.get(h.groupId)
                      const due = new Date(h.dueAt)
                      const daysOverdue = Math.ceil((now - due.getTime()) / day)
                      return (
                        <li
                          key={h.id}
                          className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-slate-900">{h.title}</p>
                            <p className="truncate text-xs text-slate-500">
                              {group?.name ?? t("dash.unknownGroup")} · {h.subject}
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="text-xs font-semibold text-rose-700">
                              {t("dash.nDaysLate", { n: daysOverdue })}
                            </p>
                          </div>
                        </li>
                      )
                    })}
                </ul>
              )}
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-rose-600" />
                {t("dash.overduePayments")}
              </CardTitle>
              <CardDescription>
                {overduePayments.length === 0
                  ? t("dash.allStudentsUpToDate")
                  : t("dash.studentsLate", { n: overduePayments.length })}
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-0">
              {overduePayments.length === 0 ? (
                <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" />
                  {t("dash.nothingToChase")}
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {overduePayments.map((p) => {
                    const student = studentById.get(p.studentId)
                    const group = groupById.get(p.groupId)
                    const due = new Date(p.dueDate)
                    const daysOverdue = Math.ceil((now - due.getTime()) / day)
                    return (
                      <li
                        key={p.id}
                        className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-slate-900">
                            {student?.name ?? t("dash.unknownStudent")}
                          </p>
                          <p className="truncate text-xs text-slate-500">
                            {group?.name ?? t("dash.unknown")} · {p.periodLabel}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-sm font-semibold tabular-nums text-rose-700">
                            {formatMoney(p.amount)}
                          </p>
                          <p className="text-[11px] text-rose-500">
                            {t("dash.nDaysLate", { n: daysOverdue })}
                          </p>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {/* Tests distribution & group breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <TrendingUp className="h-5 w-5 text-slate-700" />
                  {t("dash.ieltsCatalogue")}
                  <Badge
                    variant="secondary"
                    className="text-[10px] font-semibold uppercase tracking-wide"
                  >
                    {t("common.soon")}
                  </Badge>
                </CardTitle>
                <CardDescription>
                  {t("dash.ieltsComingSoon")}
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50 py-16 text-center">
              <p className="font-medium text-slate-900">{t("dash.ieltsNotAvailable")}</p>
              <p className="max-w-sm text-sm text-slate-500">
                {t("dash.ieltsNotAvailableHint")}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className={cn("h-5 w-5", accent === "violet" ? "text-violet-600" : "text-rose-600")} />
              {t("dash.groupsGlance")}
            </CardTitle>
            <CardDescription>{t("dash.tapToManage")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {groups.length === 0 ? (
              <p className="text-sm text-slate-500">{t("dash.noGroupsYet")}</p>
            ) : (
              groups.slice(0, 4).map((g) => {
                const groupStudents = students.filter((s) => s.groupId === g.id).length
                const groupHomework = homework.filter((h) => h.groupId === g.id).length
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => onSelectTab?.("groups")}
                    className={cn(
                      "w-full rounded-xl border border-slate-200 bg-white p-3 text-left transition-all hover:-translate-y-0.5 hover:shadow-sm hover:ring-1",
                      accentRing,
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-semibold text-slate-900">{g.name}</p>
                      <Badge variant="secondary" className="text-[10px]">
                        {t("dash.studentsCount", { n: groupStudents })}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {isTeacher
                        ? t("dash.homeworkCount", { n: groupHomework })
                        : t("dash.homeworkFeeMo", {
                            n: groupHomework,
                            amount: formatMoney((g.monthlyFee ?? 0) * groupStudents),
                          })}
                    </p>
                  </button>
                )
              })
            )}
            {groups.length > 4 && (
              <button
                type="button"
                onClick={() => onSelectTab?.("groups")}
                className="w-full rounded-xl border border-dashed border-slate-200 p-2 text-center text-xs text-slate-500 transition-colors hover:bg-slate-50"
              >
                {t("dash.viewAllGroups", { n: groups.length })}
              </button>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function LegendRow({
  color,
  label,
  value,
  bold,
}: {
  color: string
  label: string
  value: string
  bold?: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <div className="flex items-center gap-2">
        <span
          className="inline-block h-2.5 w-2.5 rounded-full"
          style={{ backgroundColor: color }}
          aria-hidden
        />
        <span className="text-slate-600">{label}</span>
      </div>
      <span
        className={cn(
          "tabular-nums text-slate-900",
          bold ? "font-bold" : "font-medium",
        )}
      >
        {value}
      </span>
    </div>
  )
}
