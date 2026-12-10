"use client"

import { useEffect, useMemo, useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  AlertTriangle,
  ArrowDownWideNarrow,
  ArrowUpWideNarrow,
  Bell,
  CheckCheck,
  ChevronRight,
  ClipboardList,
  CreditCard,
  Inbox,
  RefreshCw,
  UserPlus,
  Clock,
  Contact,
} from "lucide-react"
import { adminApi, type AdminAlert, type AdminAlertType } from "@/lib/api"
import { orgStartOfTodayMs } from "@/lib/org-time"
import { AlertsFeedSkeleton } from "./skeletons"
import { cn } from "@/lib/utils"
import { useToast } from "@/hooks/use-toast"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { useAdminData } from "@/lib/admin-data-context"

const TYPE_ORDER: AdminAlertType[] = [
  "registration",
  "homework",
  "complaint",
  "payment",
  "review_delay",
  "lead_new",
  "lead_followup",
  "system",
]

const TYPE_META: Record<
  AdminAlertType,
  {
    labelKey: string
    icon: typeof Bell
    accent: string
    soft: string
    rail: string
  }
> = {
  registration: {
    labelKey: "alerts.type.registration",
    icon: UserPlus,
    accent: "text-emerald-700",
    soft: "bg-emerald-50",
    rail: "bg-emerald-500",
  },
  homework: {
    labelKey: "alerts.type.homework",
    icon: ClipboardList,
    accent: "text-sky-700",
    soft: "bg-sky-50",
    rail: "bg-sky-500",
  },
  complaint: {
    labelKey: "alerts.type.complaint",
    icon: AlertTriangle,
    accent: "text-amber-800",
    soft: "bg-amber-50",
    rail: "bg-amber-500",
  },
  payment: {
    labelKey: "alerts.type.payment",
    icon: CreditCard,
    accent: "text-rose-700",
    soft: "bg-rose-50",
    rail: "bg-rose-500",
  },
  review_delay: {
    labelKey: "alerts.type.review_delay",
    icon: ClipboardList,
    accent: "text-violet-700",
    soft: "bg-violet-50",
    rail: "bg-violet-500",
  },
  lead_new: {
    labelKey: "alerts.type.lead_new",
    icon: Contact,
    accent: "text-cyan-800",
    soft: "bg-cyan-50",
    rail: "bg-cyan-500",
  },
  lead_followup: {
    labelKey: "alerts.type.lead_followup",
    icon: Clock,
    accent: "text-teal-800",
    soft: "bg-teal-50",
    rail: "bg-teal-500",
  },
  system: {
    labelKey: "alerts.type.system",
    icon: Bell,
    accent: "text-slate-700",
    soft: "bg-slate-100",
    rail: "bg-slate-400",
  },
}

const ATTENTION_TYPES: AdminAlertType[] = [
  "complaint",
  "payment",
  "review_delay",
  "lead_new",
  "lead_followup",
]

const DETAIL_LABEL_KEYS: Record<string, string> = {
  studentName: "alerts.detail.studentName",
  studentId: "alerts.detail.studentId",
  subject: "alerts.detail.subject",
  homeworkId: "alerts.detail.homeworkId",
  submissionId: "alerts.detail.submissionId",
  paymentId: "alerts.detail.paymentId",
  reportId: "alerts.detail.reportId",
  count: "alerts.detail.count",
  leadName: "alerts.detail.leadName",
  leadPhone: "alerts.detail.leadPhone",
  comment: "alerts.detail.comment",
  leadId: "alerts.detail.leadId",
}

function startOfToday() {
  return orgStartOfTodayMs()
}

function detailEntries(data: Record<string, unknown>) {
  return Object.entries(data).filter(([, value]) => {
    if (value == null || value === "") return false
    return typeof value === "string" || typeof value === "number" || typeof value === "boolean"
  })
}

export default function AdminAlertsSection() {
  const { toast } = useToast()
  const router = useRouter()
  const { t, localizePath, formatRelativeTime, formatDate } = useI18n()
  const { setAlertsUnread } = useAdminData()
  const [alerts, setAlerts] = useState<AdminAlert[]>([])
  const [loading, setLoading] = useState(true)
  const [typeFilter, setTypeFilter] = useState<"all" | AdminAlertType>("all")
  const [statusFilter, setStatusFilter] = useState<"all" | "unread">("all")
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest")
  const [selected, setSelected] = useState<AdminAlert | null>(null)

  const syncUnreadBadge = (rows: AdminAlert[]) => {
    setAlertsUnread(rows.filter((a) => !a.read).length)
  }

  const load = async () => {
    setLoading(true)
    try {
      const rows = await adminApi.alerts()
      setAlerts(rows)
      syncUnreadBadge(rows)
    } catch (err) {
      toast({
        title: t("alerts.loadError"),
        description: err instanceof Error ? err.message : t("alerts.tryAgain"),
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initial load only
  }, [])

  const counts = useMemo(() => {
    const byType = Object.fromEntries(TYPE_ORDER.map((k) => [k, 0])) as Record<
      AdminAlertType,
      number
    >
    let unread = 0
    let today = 0
    let attention = 0
    const todayStart = startOfToday()
    for (const a of alerts) {
      byType[a.type] += 1
      if (!a.read) {
        unread += 1
        if (ATTENTION_TYPES.includes(a.type)) attention += 1
      }
      if (new Date(a.createdAt).getTime() >= todayStart) today += 1
    }
    return { byType, unread, today, attention, total: alerts.length }
  }, [alerts])

  const filtered = useMemo(() => {
    let rows = alerts
    if (typeFilter !== "all") rows = rows.filter((a) => a.type === typeFilter)
    if (statusFilter === "unread") rows = rows.filter((a) => !a.read)
    rows = [...rows].sort((a, b) => {
      const diff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      return sortOrder === "newest" ? -diff : diff
    })
    return rows
  }, [alerts, typeFilter, statusFilter, sortOrder])

  const markRead = async (alert: AdminAlert) => {
    if (alert.read) return
    try {
      await adminApi.readAlert(alert.id)
      const next = alerts.map((a) => (a.id === alert.id ? { ...a, read: true } : a))
      setAlerts(next)
      syncUnreadBadge(next)
      setSelected((prev) => (prev?.id === alert.id ? { ...prev, read: true } : prev))
    } catch {
      toast({ title: t("alerts.markReadError"), variant: "destructive" })
    }
  }

  const markAllRead = async () => {
    const unreadKeys = alerts.filter((a) => !a.read).map((a) => a.id)
    if (unreadKeys.length === 0) return
    try {
      await adminApi.readAllAlerts(unreadKeys)
      const next = alerts.map((a) => ({ ...a, read: true }))
      setAlerts(next)
      syncUnreadBadge(next)
      toast({ title: t("alerts.markAllDone") })
    } catch {
      toast({ title: t("alerts.markAllError"), variant: "destructive" })
    }
  }

  const openAlert = (alert: AdminAlert) => {
    setSelected(alert)
    void markRead(alert)
  }

  if (loading) return <AlertsFeedSkeleton />

  const selectedMeta = selected ? TYPE_META[selected.type] : null
  const SelectedIcon = selectedMeta?.icon
  const selectedDetails = selected ? detailEntries(selected.data ?? {}) : []

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p
            className="text-sm text-slate-600"
            role="status"
            aria-atomic="true"
          >
            {counts.unread > 0
              ? t("alerts.unreadStatus", { n: counts.unread })
              : t("alerts.allCaughtUp")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="default"
            size="sm"
            className="cursor-pointer bg-blue-600 text-white hover:bg-blue-700"
            onClick={markAllRead}
            disabled={counts.unread === 0}
          >
            <CheckCheck className="mr-2 h-4 w-4" aria-hidden="true" />
            {t("alerts.markAllRead")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="cursor-pointer"
            onClick={() => void load()}
            disabled={loading}
            aria-label={t("alerts.refresh")}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span className="ml-2 hidden sm:inline">{t("alerts.refresh")}</span>
          </Button>
        </div>
      </div>

      {/* Summary strip — dense, no card chrome */}
      <div className="grid shrink-0 grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          {
            key: "unread",
            label: t("alerts.statUnread"),
            value: counts.unread,
            tone: counts.unread > 0 ? "text-rose-700" : "text-slate-900",
          },
          {
            key: "today",
            label: t("alerts.statToday"),
            value: counts.today,
            tone: "text-slate-900",
          },
          {
            key: "attention",
            label: t("alerts.statAttention"),
            value: counts.attention,
            tone: counts.attention > 0 ? "text-amber-800" : "text-slate-900",
          },
          {
            key: "total",
            label: t("alerts.statTotal"),
            value: counts.total,
            tone: "text-slate-900",
          },
        ].map((stat) => (
          <div
            key={stat.key}
            className="border border-slate-200 bg-white px-3 py-2.5"
          >
            <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
              {stat.label}
            </p>
            <p className={cn("mt-0.5 text-xl font-semibold tabular-nums", stat.tone)}>
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="shrink-0 space-y-2.5 border border-slate-200 bg-white px-3 py-3">
        <div
          className="flex flex-wrap gap-1.5"
          role="group"
          aria-label={t("alerts.filterTypes")}
        >
          <FilterChip
            pressed={typeFilter === "all"}
            onClick={() => setTypeFilter("all")}
            count={counts.total}
          >
            {t("alerts.filterAll")}
          </FilterChip>
          {TYPE_ORDER.map((type) => {
            const meta = TYPE_META[type]
            const Icon = meta.icon
            return (
              <FilterChip
                key={type}
                pressed={typeFilter === type}
                onClick={() => setTypeFilter(type)}
                count={counts.byType[type]}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">{t(meta.labelKey)}</span>
              </FilterChip>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex border border-slate-200"
            role="group"
            aria-label={t("alerts.filterStatus")}
          >
            <SegmentButton
              pressed={statusFilter === "all"}
              onClick={() => setStatusFilter("all")}
            >
              {t("alerts.statusAll")}
            </SegmentButton>
            <SegmentButton
              pressed={statusFilter === "unread"}
              onClick={() => setStatusFilter("unread")}
            >
              {t("alerts.statusUnread")}
            </SegmentButton>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 cursor-pointer gap-1.5 px-2.5 text-xs"
            onClick={() =>
              setSortOrder((prev) => (prev === "newest" ? "oldest" : "newest"))
            }
            aria-label={
              sortOrder === "newest" ? t("alerts.sortNewest") : t("alerts.sortOldest")
            }
          >
            {sortOrder === "newest" ? (
              <ArrowDownWideNarrow className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ArrowUpWideNarrow className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {sortOrder === "newest" ? t("alerts.sortNewest") : t("alerts.sortOldest")}
          </Button>
        </div>
      </div>

      {/* Feed */}
      <div className="min-h-0 flex-1 overflow-y-auto border border-slate-200 bg-white">
        {filtered.length === 0 ? (
          <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-3 px-6 py-12 text-center">
            <div className="flex h-12 w-12 items-center justify-center border border-slate-200 bg-slate-50">
              <Inbox className="h-5 w-5 text-slate-400" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium text-slate-900">{t("alerts.emptyTitle")}</p>
              <p className="max-w-sm text-sm text-slate-500">{t("alerts.emptyHint")}</p>
            </div>
            {(typeFilter !== "all" || statusFilter !== "all") && (
              <Button
                variant="outline"
                size="sm"
                className="cursor-pointer"
                onClick={() => {
                  setTypeFilter("all")
                  setStatusFilter("all")
                }}
              >
                {t("alerts.clearFilters")}
              </Button>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-slate-100" aria-label={t("alerts.feedLabel")}>
            {filtered.map((alert, index) => {
              const meta = TYPE_META[alert.type]
              const Icon = meta.icon
              return (
                <li
                  key={alert.id}
                  className="animate-in fade-in-0 slide-in-from-bottom-1 duration-300 motion-reduce:animate-none"
                  style={{
                    animationDelay: `${Math.min(index, 12) * 40}ms`,
                    animationFillMode: "both",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => openAlert(alert)}
                    className={cn(
                      "group relative flex w-full cursor-pointer items-stretch gap-0 text-left transition-colors duration-200",
                      "hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-900",
                      !alert.read && "bg-slate-50/70",
                    )}
                  >
                    <span
                      className={cn("w-1 shrink-0 self-stretch", meta.rail)}
                      aria-hidden="true"
                    />
                    <span className="flex min-w-0 flex-1 items-start gap-3 px-3 py-3 sm:px-4">
                      <span
                        className={cn(
                          "mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center",
                          meta.soft,
                          meta.accent,
                        )}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>

                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          {!alert.read && (
                            <span
                              className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-rose-700"
                              aria-label={t("alerts.unreadBadge")}
                            >
                              <span
                                className="h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500"
                                aria-hidden="true"
                              />
                              {t("alerts.unreadBadge")}
                            </span>
                          )}
                          <span
                            className={cn(
                              "inline-flex max-w-full items-center whitespace-nowrap px-1.5 py-0.5 text-[10px] font-semibold",
                              meta.soft,
                              meta.accent,
                            )}
                          >
                            {t(meta.labelKey)}
                          </span>
                          <time
                            className="ml-auto text-[11px] tabular-nums text-slate-400"
                            dateTime={alert.createdAt}
                          >
                            {formatRelativeTime(alert.createdAt)}
                          </time>
                        </span>

                        <span
                          className={cn(
                            "mt-1 block text-sm text-slate-900",
                            !alert.read ? "font-semibold" : "font-medium",
                          )}
                        >
                          {alert.title}
                        </span>
                        <span className="mt-0.5 block text-sm leading-snug text-slate-600">
                          {alert.message}
                        </span>
                      </span>

                      <ChevronRight
                        className="mt-2 h-4 w-4 shrink-0 text-slate-300 transition-colors group-hover:text-slate-500"
                        aria-hidden="true"
                      />
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <Dialog
        open={!!selected}
        onOpenChange={(open) => {
          if (!open) setSelected(null)
        }}
      >
        <DialogContent className="sm:max-w-lg">
          {selected && selectedMeta && SelectedIcon ? (
            <>
              <DialogHeader>
                <div className="flex items-start gap-3 pr-6">
                  <div
                    className={cn(
                      "flex h-10 w-10 shrink-0 items-center justify-center",
                      selectedMeta.soft,
                      selectedMeta.accent,
                    )}
                  >
                    <SelectedIcon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          "inline-flex px-1.5 py-0.5 text-[10px] font-semibold",
                          selectedMeta.soft,
                          selectedMeta.accent,
                        )}
                      >
                        {t(selectedMeta.labelKey)}
                      </span>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide",
                          selected.read ? "text-slate-400" : "text-rose-700",
                        )}
                      >
                        <span
                          className={cn(
                            "h-1.5 w-1.5 rounded-full",
                            selected.read ? "bg-slate-300" : "bg-rose-500",
                          )}
                          aria-hidden="true"
                        />
                        {selected.read ? t("alerts.detail.read") : t("alerts.unreadBadge")}
                      </span>
                    </div>
                    <DialogTitle className="text-left text-lg leading-snug">
                      {selected.title}
                    </DialogTitle>
                    <DialogDescription className="text-left text-sm leading-relaxed text-slate-600">
                      {selected.message}
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              <div className="space-y-3 border-t border-slate-100 pt-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <DetailField label={t("alerts.detail.when")}>
                    <time dateTime={selected.createdAt}>
                      {formatDate(selected.createdAt)}
                      <span className="mt-0.5 block text-xs font-normal text-slate-500">
                        {formatRelativeTime(selected.createdAt)}
                      </span>
                    </time>
                  </DetailField>
                  <DetailField label={t("alerts.detail.type")}>
                    {t(selectedMeta.labelKey)}
                  </DetailField>
                </div>

                {selectedDetails.length > 0 ? (
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      {t("alerts.detail.extra")}
                    </p>
                    <dl className="divide-y divide-slate-100 border border-slate-200">
                      {selectedDetails
                        .filter(([key]) => key !== "href" && key !== "followUpId")
                        .map(([key, value]) => {
                        const labelKey = DETAIL_LABEL_KEYS[key]
                        const label = labelKey ? t(labelKey) : key
                        return (
                          <div
                            key={key}
                            className="flex items-start justify-between gap-3 px-3 py-2.5"
                          >
                            <dt className="text-xs text-slate-500">{label}</dt>
                            <dd className="max-w-[60%] break-all text-right text-sm font-medium text-slate-900">
                              {String(value)}
                            </dd>
                          </div>
                        )
                      })}
                    </dl>
                  </div>
                ) : null}
              </div>

              <DialogFooter className="gap-2 sm:gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="cursor-pointer"
                  onClick={() => setSelected(null)}
                >
                  {t("common.close")}
                </Button>
                {(selected.type === "lead_followup" || selected.type === "lead_new") &&
                typeof selected.data?.leadId === "string" &&
                selected.data.leadId ? (
                  <Button
                    type="button"
                    className="cursor-pointer bg-teal-600 hover:bg-teal-700"
                    onClick={() => {
                      const leadId = String(selected.data.leadId)
                      const href =
                        typeof selected.data.href === "string" && selected.data.href
                          ? localizePath(selected.data.href)
                          : localizePath(`/admin/leads/${encodeURIComponent(leadId)}`)
                      setSelected(null)
                      router.push(href)
                    }}
                  >
                    {t("alerts.openLead")}
                  </Button>
                ) : null}
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}

function DetailField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2.5">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
      <div className="mt-1 text-sm font-medium text-slate-900">{children}</div>
    </div>
  )
}

function FilterChip({
  children,
  pressed,
  onClick,
  count,
}: {
  children: ReactNode
  pressed: boolean
  onClick: () => void
  count: number
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 max-w-full cursor-pointer items-center gap-1.5 border px-2.5 text-xs font-medium transition-colors duration-150",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-1",
        pressed
          ? "border-slate-900 bg-slate-900 text-white"
          : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50",
      )}
    >
      {children}
      <span
        className={cn(
          "tabular-nums",
          pressed ? "text-white/80" : "text-slate-400",
        )}
      >
        {count}
      </span>
    </button>
  )
}

function SegmentButton({
  children,
  pressed,
  onClick,
}: {
  children: ReactNode
  pressed: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "h-8 cursor-pointer px-3 text-xs font-medium transition-colors duration-150",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-900",
        pressed
          ? "bg-slate-900 text-white"
          : "bg-white text-slate-600 hover:bg-slate-50",
      )}
    >
      {children}
    </button>
  )
}
