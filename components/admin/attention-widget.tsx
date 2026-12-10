"use client"

import Link from "next/link"
import {
  ChartColumn,
  CheckCircle2,
  CircleDollarSign,
  ClipboardCheck,
  Phone,
  RefreshCw,
  Users,
  type LucideIcon,
} from "lucide-react"
import type { AdminDashboardListItem, AttentionSeverity } from "@/lib/api"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { buildTeachersHref } from "@/lib/teachers-url"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

/** Fixed list viewport: exactly 5 rows with roomy internals. */
const LIST_SLOTS = 5
const ROW_H = 56
const LIST_H = LIST_SLOTS * ROW_H

type ItemMeta = {
  icon: LucideIcon
  severity: AttentionSeverity
}

/** Icons match attention-widget-learnix.html (Heroicons → Lucide equivalents). */
const ITEM_META: Record<string, ItemMeta> = {
  leads_unanswered: {
    icon: Phone,
    severity: "critical",
  },
  debtors: {
    icon: CircleDollarSign,
    severity: "critical",
  },
  teacher_low_efficiency: {
    icon: Users,
    severity: "warning",
  },
  homework_review: {
    icon: ClipboardCheck,
    severity: "warning",
  },
  low_attendance: {
    icon: ChartColumn,
    severity: "info",
  },
}

const FALLBACK_META: ItemMeta = {
  icon: ClipboardCheck,
  severity: "info",
}

/** Colors aligned with the HTML mock indicators. */
const SEVERITY_STYLES: Record<AttentionSeverity, string> = {
  critical: "bg-red-50 text-red-600",
  warning: "bg-amber-50 text-amber-600",
  info: "bg-blue-50 text-blue-600",
}

interface Props {
  items: AdminDashboardListItem[]
  loading?: boolean
  refreshing?: boolean
  onRefresh?: () => void
  className?: string
}

function capitalizeSubject(subject: string) {
  if (!subject) return subject
  return subject.charAt(0).toUpperCase() + subject.slice(1)
}

export function AttentionWidgetSkeleton({ className }: { className?: string }) {
  return (
    <Card className={cn("h-full gap-0 border-border py-0 shadow-none", className)}>
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 border-b border-border px-4 pb-3 pt-4">
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-8 w-8 rounded-md" />
      </CardHeader>
      <CardContent className="px-2 pb-3 pt-1.5">
        <div style={{ height: LIST_H }}>
          {Array.from({ length: LIST_SLOTS }).map((_, i) => (
            <div
              key={i}
              className="flex items-center gap-3 px-3"
              style={{ height: ROW_H }}
            >
              <Skeleton className="h-9 w-9 shrink-0 rounded-[10px]" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-3.5 w-full max-w-[9rem]" />
                <Skeleton className="h-3 w-full max-w-[7rem]" />
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

type LowTeacherEntry = { id: string; name: string; rate: number }

function parseLowTeachers(item: AdminDashboardListItem): LowTeacherEntry[] {
  const meta = item.meta ?? {}
  const raw = Array.isArray(meta.teachers) ? meta.teachers : []
  const rows: LowTeacherEntry[] = []
  for (const row of raw) {
    if (!row || typeof row !== "object") continue
    const entry = row as { id?: unknown; name?: unknown; rate?: unknown }
    const id = String(entry.id ?? "").trim()
    const name = String(entry.name ?? "").trim()
    const rate = Number(entry.rate)
    if (!id || !name || !Number.isFinite(rate)) continue
    rows.push({ id, name, rate })
  }
  if (rows.length > 0) return rows
  const fallbackId = String(meta.teacherId ?? "").trim()
  if (fallbackId && item.detail) {
    return [{ id: fallbackId, name: String(item.detail).split(",")[0]?.trim() || fallbackId, rate: NaN }]
  }
  return []
}

function expandAttentionItems(items: AdminDashboardListItem[]): AdminDashboardListItem[] {
  const out: AdminDashboardListItem[] = []
  for (const item of items) {
    if ((item.count ?? 0) <= 0) continue
    if (item.type !== "teacher_low_efficiency") {
      out.push(item)
      continue
    }
    const teachers = parseLowTeachers(item)
    if (teachers.length === 0) {
      out.push(item)
      continue
    }
    for (const teacher of teachers) {
      out.push({
        ...item,
        id: `teacher_low_efficiency:${teacher.id}`,
        count: 1,
        href: `teachers/${teacher.id}`,
        detail: teacher.name,
        meta: {
          ...item.meta,
          teacherId: teacher.id,
          teachers: [teacher],
        },
      })
    }
  }
  return out
}

export function AttentionWidget({
  items,
  loading,
  refreshing,
  onRefresh,
  className,
}: Props) {
  const { t, formatMoney, locale, localizePath } = useI18n()

  if (loading) return <AttentionWidgetSkeleton className={className} />

  const activeItems = expandAttentionItems(items)
  const hasIssues = activeItems.length > 0

  return (
    <Card
      className={cn(
        "h-full gap-0 overflow-hidden border-border bg-card py-0 shadow-none",
        className,
      )}
      aria-label={t("dash.attentionTitle")}
    >
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 border-b border-border px-4 pb-3 pt-4">
        <CardTitle className="text-sm font-semibold tracking-tight text-foreground">
          {t("dash.attentionTitle")}
        </CardTitle>
        {onRefresh ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground"
            onClick={onRefresh}
            disabled={refreshing}
            aria-label={t("common.refresh")}
          >
            <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
          </Button>
        ) : null}
      </CardHeader>

      <CardContent className="px-2 pb-3 pt-1.5">
        <div className="overflow-y-auto" style={{ height: LIST_H }}>
          {!hasIssues ? (
            <div className="flex h-full items-center px-2">
              <div className="flex w-full items-start gap-3 rounded-xl bg-emerald-50/80 px-3 py-3.5 ring-1 ring-emerald-100">
                <div
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-emerald-100 text-emerald-600"
                  aria-hidden
                >
                  <CheckCircle2 className="h-[18px] w-[18px]" />
                </div>
                <div className="min-w-0 pt-0.5">
                  <p className="text-sm font-semibold text-emerald-900">
                    {t("dash.attentionAllGoodTitle")}
                  </p>
                  <p className="mt-1 text-[13px] leading-snug text-emerald-800/80">
                    {t("dash.attentionAllGood")}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <ul>
              {activeItems.map((item, index) => {
                const meta = ITEM_META[item.type] ?? FALLBACK_META
                // Attendance always uses the blue info indicator from the HTML mock.
                const severity =
                  item.type === "low_attendance"
                    ? "info"
                    : (item.severity ?? meta.severity)
                const indicatorClass =
                  SEVERITY_STYLES[severity] ?? SEVERITY_STYLES.info
                const Icon = meta.icon
                const teacherRows = parseLowTeachers(item)
                const isTeacherRow =
                  item.type === "teacher_low_efficiency" && teacherRows.length === 1
                const teacher = isTeacherRow ? teacherRows[0] : null
                const title = isTeacherRow
                  ? teacher!.name
                  : t(`dash.attention.${item.type}.title`, { n: item.count })
                const description = isTeacherRow
                  ? Number.isFinite(teacher!.rate)
                    ? t("dash.attention.teacher_low_efficiency.rate", {
                        rate: teacher!.rate,
                        threshold: Number(item.meta?.threshold ?? 90),
                      })
                    : t("dash.attention.teacher_low_efficiency.desc", {
                        threshold: Number(item.meta?.threshold ?? 90),
                      })
                  : buildItemDescription(item, t, formatMoney)
                const teacherId =
                  teacher?.id ||
                  (typeof item.meta?.teacherId === "string" ? item.meta.teacherId : null)
                const href = isTeacherRow
                  ? buildTeachersHref(teacherId, locale)
                  : item.href
                    ? localizePath(
                        item.href === "dashboard" ? "/admin" : `/admin/${item.href}`,
                      )
                    : null
                const isLast = index === activeItems.length - 1
                const openInPlace = item.type === "teacher_low_efficiency"

                const content = (
                  <>
                    <div
                      className={cn(
                        "flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]",
                        indicatorClass,
                      )}
                      aria-hidden
                    >
                      <Icon className="h-[18px] w-[18px]" strokeWidth={2} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold leading-snug text-foreground">
                        {title}
                      </p>
                      {description ? (
                        <div className="mt-0.5 truncate text-[13px] leading-snug text-muted-foreground">
                          {description}
                        </div>
                      ) : null}
                    </div>
                  </>
                )

                const rowClass =
                  "group flex h-full items-center gap-3 rounded-xl px-3 outline-none transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring"

                return (
                  <li key={item.id} className="relative" style={{ height: ROW_H }}>
                    {!isLast ? (
                      <span
                        className="pointer-events-none absolute bottom-0 left-[52px] right-3 h-px bg-border/60"
                        aria-hidden
                      />
                    ) : null}
                    {href && openInPlace ? (
                      <Link
                        href={href}
                        className={rowClass}
                        aria-label={title}
                        scroll={false}
                      >
                        {content}
                      </Link>
                    ) : href ? (
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={rowClass}
                        aria-label={`${title} — ${t("dash.openInNew")}`}
                      >
                        {content}
                      </a>
                    ) : (
                      <div className="flex h-full items-center gap-3 rounded-xl px-3">
                        {content}
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

function buildItemDescription(
  item: AdminDashboardListItem,
  t: (key: string, params?: Record<string, string | number>) => string,
  formatMoney: (amount: number) => string,
): string {
  const meta = item.meta ?? {}

  switch (item.type) {
    case "leads_unanswered":
      return t("dash.attention.leads_unanswered.desc", {
        hours: Number(meta.maxHours ?? 24),
      })
    case "debtors": {
      const amount =
        typeof item.amount === "number" ? formatMoney(item.amount) : null
      const days = Number(meta.maxOverdueDays ?? 0)
      if (amount && days > 0) {
        return t("dash.attention.debtors.desc", { amount, days })
      }
      if (amount) return amount
      return t("dash.attentionOpen")
    }
    case "teacher_low_efficiency": {
      if (item.detail) return item.detail
      return t("dash.attention.teacher_low_efficiency.desc", {
        threshold: Number(meta.threshold ?? 90),
      })
    }
    case "homework_review": {
      const subjects = Array.isArray(meta.subjects)
        ? meta.subjects.map((s) => capitalizeSubject(String(s))).join(" / ")
        : ""
      if (subjects) {
        return t("dash.attention.homework_review.desc", { subjects })
      }
      return t("dash.attention.homework_review.descFallback")
    }
    case "low_attendance": {
      const groupName = String(meta.groupName || item.detail || "")
      const rate = Number(meta.rate ?? 0)
      const threshold = Number(meta.threshold ?? 90)
      if (groupName && rate > 0) {
        return t("dash.attention.low_attendance.desc", {
          group: groupName,
          rate,
          threshold,
        })
      }
      return t("dash.attention.low_attendance.descFallback", { threshold })
    }
    default:
      return item.detail || t("dash.attentionOpen")
  }
}
