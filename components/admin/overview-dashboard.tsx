"use client"

import { useEffect, useMemo, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { CalendarClock } from "lucide-react"
import type {
  HomeworkAssignment,
  HomeworkSubmission,
  Payment,
} from "@/lib/admin-storage"
import { useAdminData } from "@/lib/admin-data-context"
import { StatCardsSkeleton, TableCardSkeleton } from "./skeletons"
import { AttentionWidget, AttentionWidgetSkeleton } from "./attention-widget"
import { DashboardKpiBoard, type MetricSnapshot } from "./dashboard-kpi-board"
import { adminApi, homeworkApi, paymentsApi, type AdminDashboardStats } from "@/lib/api"
import { TeacherLessonsCalendar } from "./teacher-lessons-calendar"
import { groupToLessonSchedule, upcomingScheduledLessons } from "@/lib/lesson-schedule"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { formatPeriodLabel } from "@/lib/finance"
import {
  applyOrgClock,
  getOrgNowMs,
  orgCurrentPeriodMonth,
  orgStartOfMonthMs,
  orgTodayDateString,
} from "@/lib/org-time"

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
  variant = "admin",
}: Props) {
  const isTeacher = variant === "teacher"
  const { t, formatMoney, locale } = useI18n()
  const { students, groups } = useAdminData()
  const [submissions, setSubmissions] = useState<HomeworkSubmission[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [platformStats, setPlatformStats] = useState<AdminDashboardStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [attentionRefreshing, setAttentionRefreshing] = useState(false)

  const ingestDashboard = (stats: AdminDashboardStats | null) => {
    if (stats?.clock) applyOrgClock(stats.clock)
    setPlatformStats(stats)
  }

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    const tasks: Promise<unknown>[] = []
    if (isTeacher) {
      tasks.push(homeworkApi.check())
    } else {
      tasks.push(paymentsApi.list())
      tasks.push(adminApi.dashboard().catch(() => null))
    }

    Promise.all(tasks)
      .then((results) => {
        if (cancelled) return
        if (isTeacher) {
          const check = results[0] as { assignments: HomeworkAssignment[]; records: HomeworkSubmission[] }
          setSubmissions(check.records)
          setPayments([])
          setPlatformStats(null)
        } else {
          setSubmissions([])
          setPayments((results[0] as Payment[]) ?? [])
          ingestDashboard((results[1] as AdminDashboardStats | null) ?? null)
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

  const refreshAttention = () => {
    if (isTeacher || attentionRefreshing) return
    setAttentionRefreshing(true)
    adminApi
      .dashboard()
      .then((stats) => ingestDashboard(stats))
      .catch(() => {})
      .finally(() => setAttentionRefreshing(false))
  }

  // Soft-refresh attention / KPI so thresholds surface without a full page reload.
  useEffect(() => {
    if (isTeacher) return
    let cancelled = false
    const tick = () => {
      adminApi
        .dashboard()
        .then((stats) => {
          if (!cancelled) ingestDashboard(stats)
        })
        .catch(() => {})
    }
    const id = window.setInterval(tick, 60_000)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [isTeacher, refreshKey])

  const now = platformStats?.clock?.nowMs ?? getOrgNowMs()
  const day = 1000 * 60 * 60 * 24
  const periodMonth =
    platformStats?.clock?.periodMonth ?? orgCurrentPeriodMonth(now)
  const monthStartMs = platformStats?.clock?.monthStartMs ?? orgStartOfMonthMs(now)
  const monthBadge = t("dash.sinceDate", {
    month: formatPeriodLabel(periodMonth, locale),
  })

  const studentStats = useMemo(() => {
    const total = students.length
    const inGroup = students.filter((s) => Boolean(s.groupId)).length
    const newThisMonth = students.filter((s) => {
      const joined = new Date(s.joinedAt).getTime()
      return joined >= monthStartMs
    }).length
    return { total, inGroup, unassigned: total - inGroup, newThisMonth }
  }, [students, monthStartMs])

  const groupStats = useMemo(() => {
    const total = groups.length
    const avg = total ? Math.round(((students.filter((s) => s.groupId).length / total) * 10)) / 10 : 0
    return { total, avgPerGroup: avg }
  }, [groups, students])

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
    let overdueCount = 0
    let maxOverdueDays = 0
    let collectedThisMonth = 0

    for (const p of payments) {
      const paid = typeof p.paidAmount === "number" ? p.paidAmount : p.status === "paid" ? p.amount : 0
      const remaining = Math.max(0, p.amount - paid)
      expected += p.amount
      if (p.status === "paid") {
        collected += paid || p.amount
        if (p.paidDate && new Date(p.paidDate).getTime() >= monthStartMs) {
          collectedThisMonth += paid || p.amount
        }
      } else if (p.status === "overdue") {
        overdue += remaining
        if (remaining > 0) {
          overdueCount += 1
          const dueMs = new Date(p.dueDate).getTime()
          if (Number.isFinite(dueMs)) {
            const days = Math.max(0, Math.ceil((now - dueMs) / day))
            if (days > maxOverdueDays) maxOverdueDays = days
          }
        }
      } else {
        pending += remaining
      }
    }
    const rate = expected ? Math.round((collected / expected) * 100) : 0
    return {
      expected,
      collected,
      pending,
      overdue,
      overdueCount,
      maxOverdueDays,
      collectedThisMonth,
      rate,
    }
  }, [payments, monthStartMs, now, day])

  const groupsWithSchedule = useMemo(
    () => groups.filter((g) => groupToLessonSchedule(g)),
    [groups],
  )

  const lessonsThisWeek = useMemo(() => {
    const today = platformStats?.clock?.today ?? orgTodayDateString(now)
    // End date = today + 6 org calendar days (UTC arithmetic on the YYYY-MM-DD key).
    const [y, m, d] = today.split("-").map(Number)
    const endUtc = new Date(Date.UTC(y, m - 1, d + 6))
    const endStr = `${endUtc.getUTCFullYear()}-${String(endUtc.getUTCMonth() + 1).padStart(2, "0")}-${String(endUtc.getUTCDate()).padStart(2, "0")}`
    return upcomingScheduledLessons(groupsWithSchedule, today, 6).filter(
      (s) => s.date <= endStr,
    ).length
  }, [groupsWithSchedule, platformStats?.clock?.today, now])

  const kpiMetrics: MetricSnapshot = useMemo(() => {
    const cards = platformStats?.cards
    const revenueMonth =
      typeof cards?.revenueMonth === "number" ? cards.revenueMonth : paymentStats.collectedThisMonth
    const newStudentsMonth =
      typeof cards?.studentsGrowthMonth === "number"
        ? cards.studentsGrowthMonth
        : studentStats.newThisMonth
    const newLeadsMonth = cards?.newLeadsMonth ?? 0

    const base: MetricSnapshot = {
      revenueMonth: {
        value: formatMoney(revenueMonth),
        sub: t("dash.subCollectionRate", { rate: paymentStats.rate }),
        tab: "finance",
        subTone: "emerald",
        badge: monthBadge,
        gradient: "green",
      },
      expectedTotal: {
        value: formatMoney(paymentStats.expected),
        sub: t("dash.subCollectedTotal", { amount: formatMoney(paymentStats.collected) }),
        tab: "finance",
        subTone: "emerald",
        badge: monthBadge,
        gradient: "blue",
      },
      overdue: {
        value: formatMoney(paymentStats.overdue),
        sub:
          paymentStats.overdue > 0
            ? t("dash.subMaxOverdueDays", { n: paymentStats.maxOverdueDays })
            : t("dash.subAllCaughtUp"),
        tab: "finance",
        subTone: paymentStats.overdue === 0 ? "emerald" : "slate",
        badge: monthBadge,
        gradient: "rose",
      },
      newLeadsMonth: {
        value: newLeadsMonth,
        sub: monthBadge,
        tab: "leads",
        badge: monthBadge,
        gradient: "violet",
      },
      newStudentsMonth: {
        value: newStudentsMonth,
        sub: monthBadge,
        tab: "students",
        badge: monthBadge,
        gradient: "blue",
      },
    }

    if (!isTeacher) return base

    return {
      ...base,
      newStudentsToday: {
        value: platformStats?.newRegistrationsToday ?? 0,
        sub: t("dash.subToday"),
        tab: "students",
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
    }
  }, [
    paymentStats,
    studentStats,
    platformStats,
    groupStats,
    submissionStats,
    lessonsThisWeek,
    groupsWithSchedule.length,
    isTeacher,
    monthBadge,
    t,
    formatMoney,
  ])

  if (loading) {
    return (
      <div className="-m-4 min-h-[calc(100vh-4.5rem)] space-y-5 bg-[#F8F9FB] p-4 lg:-m-8 lg:p-8">
        <StatCardsSkeleton count={isTeacher ? 6 : 5} />
        {!isTeacher ? (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <AttentionWidgetSkeleton className="col-span-1" />
          </div>
        ) : null}
        {isTeacher ? <TableCardSkeleton rows={8} columns={3} /> : null}
      </div>
    )
  }

  return (
    <div className="-m-4 min-h-[calc(100vh-4.5rem)] space-y-5 bg-[#F8F9FB] p-4 lg:-m-8 lg:p-8">
      <DashboardKpiBoard
        variant={isTeacher ? "teacher" : "admin"}
        metrics={kpiMetrics}
      />

      {!isTeacher ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <AttentionWidget
            className="col-span-1"
            items={platformStats?.attention ?? []}
            refreshing={attentionRefreshing}
            onRefresh={refreshAttention}
          />
        </div>
      ) : null}

      {!isTeacher && (platformStats?.today?.length ?? 0) > 0 ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarClock className="h-4 w-4 text-sky-600" />
              {t("dash.todayTitle")}
            </CardTitle>
            <CardDescription>{t("dash.todayHint")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {platformStats!.today!.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => item.href && onSelectTab?.(item.href)}
                className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left text-sm transition hover:border-slate-300 hover:bg-slate-50"
              >
                <span className="text-slate-700">
                  {t(`dash.today.${item.type}`)}
                </span>
                <Badge variant="secondary" className="tabular-nums">
                  {item.count}
                </Badge>
              </button>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {isTeacher && (
        <TeacherLessonsCalendar
          groups={groups}
          students={students}
          onOpenGroups={() => onSelectTab?.("groups")}
        />
      )}

    </div>
  )
}

