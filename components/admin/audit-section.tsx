"use client"

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  RefreshCw,
  ScrollText,
  Search,
  User,
} from "lucide-react"
import { auditApi, type AuditLogEntry } from "@/lib/api"
import { TableSkeleton } from "./skeletons"
import { useToast } from "@/hooks/use-toast"
import { cn } from "@/lib/utils"
import { useI18n } from "@/lib/i18n/i18n-provider"

const CATEGORY_CLS: Record<string, string> = {
  auth: "border-sky-200 bg-sky-50 text-sky-800",
  users: "border-rose-200 bg-rose-50 text-rose-800",
  students: "border-violet-200 bg-violet-50 text-violet-800",
  groups: "border-indigo-200 bg-indigo-50 text-indigo-800",
  homework: "border-emerald-200 bg-emerald-50 text-emerald-800",
  control_works: "border-teal-200 bg-teal-50 text-teal-800",
  exercises: "border-amber-200 bg-amber-50 text-amber-800",
  payments: "border-lime-200 bg-lime-50 text-lime-800",
  system: "border-slate-200 bg-slate-50 text-slate-700",
}

const ACTION_ALIASES: Record<string, string> = {
  regenerate_claim: "regenerate_login_code",
  add_member: "add_to_group",
  remove_member: "remove_from_group",
  import_catalog: "import_exercises",
  import_vocab: "import_vocabulary",
  mark_unpaid: "unmark_payment",
}

type TranslateFn = (key: string, vars?: Record<string, string | number>) => string

type AuditDetails = Record<string, unknown>

function normalizeAuditAction(action: string): string {
  return ACTION_ALIASES[action] ?? action
}

function categoryMeta(category: string, t: TranslateFn) {
  const key = `audit.category.${category}`
  const label = t(key)
  return {
    label: label === key ? category.replace(/_/g, " ") : label,
    cls:
      CATEGORY_CLS[category] ?? "border-slate-200 bg-slate-50 text-slate-700",
  }
}

function roleLabel(role: string | null, t: TranslateFn): string {
  if (!role) return t("homework.common.emDash")
  const key = `audit.role.${role}`
  const label = t(key)
  return label === key ? role : label
}

function formatAction(action: string, t: TranslateFn): string {
  const normalized = normalizeAuditAction(action)
  const key = `audit.action.${normalized}`
  const label = t(key)
  return label === key ? action.replace(/_/g, " ") : label
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v : null
}

function groupChange(d: AuditDetails | null) {
  const gc = d?.groupChange
  if (!gc || typeof gc !== "object") return null
  return gc as Record<string, unknown>
}

function tryEvent(t: TranslateFn, key: string, vars: Record<string, string | number>): string | null {
  const out = t(key, vars)
  return out === key ? null : out
}

/** Human-readable description shown in the list. */
function describeEvent(log: AuditLogEntry, t: TranslateFn): string {
  const who = log.actorName
  const what = log.targetLabel ?? ""
  const d = log.details
  const action = normalizeAuditAction(log.action)
  const { category } = log
  const groupName = str(d?.groupName) ?? ""
  const subject = str(d?.subject) ?? ""
  const actionLabel = formatAction(log.action, t)
  const categoryLabel = categoryMeta(category, t).label

  if (category === "students" && log.action === "update") {
    const gc = groupChange(d)
    if (gc) {
      const from = str(gc.fromGroupName)
      const to = str(gc.toGroupName)
      if (to && what) {
        const msg = tryEvent(t, "audit.event.students.add_to_group", { who, what, group: to })
        if (msg) return msg
      }
      if (from && what && !to) {
        const msg = tryEvent(t, "audit.event.students.remove_from_group", {
          who,
          what,
          group: from,
        })
        if (msg) return msg
      }
    }
  }

  if (category === "groups" && log.action === "add_member") {
    const student = str(d?.studentName) ?? what
    const group = str(d?.groupName) ?? what
    if (student && group) {
      return t("audit.event.students.add_to_group", { who, what: student, group })
    }
  }

  if (category === "groups" && log.action === "remove_member") {
    const student = str(d?.studentName) ?? what
    const group = str(d?.groupName) ?? what
    if (student && group) {
      return t("audit.event.students.remove_from_group", { who, what: student, group })
    }
  }

  if (category === "students" && log.action === "regenerate_claim") {
    return t("audit.event.students.regenerate_login_code", { who, what })
  }

  if (category === "exercises" && log.action === "import_catalog") {
    return t("audit.event.exercises.import_exercises", { who })
  }

  if (category === "exercises" && log.action === "import_vocab") {
    return t("audit.event.exercises.import_vocabulary", { who })
  }

  const eventKey = `audit.event.${category}.${action}`
  const described = tryEvent(t, eventKey, { who, what, group: groupName, subject })
  if (described) return described

  if (category === "system") {
    const sys = tryEvent(t, "audit.event.system.generic", { who, action: actionLabel })
    if (sys) return sys
  }

  return t("audit.event.fallback", {
    who,
    action: actionLabel,
    category: categoryLabel,
  })
}

function formatDetailsJson(details: Record<string, unknown> | null, t: TranslateFn): string {
  if (!details) return t("homework.common.emDash")
  try {
    return JSON.stringify(details, null, 2)
  } catch {
    return String(details)
  }
}

export default function AuditSection() {
  const { t, formatDate } = useI18n()
  const { toast } = useToast()
  const [logs, setLogs] = useState<AuditLogEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [total, setTotal] = useState(0)
  const [search, setSearch] = useState("")
  const [searchInput, setSearchInput] = useState("")
  const [category, setCategory] = useState("all")
  const [action, setAction] = useState("all")
  const [categories, setCategories] = useState<string[]>([])
  const [actions, setActions] = useState<string[]>([])
  const [selected, setSelected] = useState<AuditLogEntry | null>(null)

  const load = useCallback(
    async (opts?: { forceToast?: boolean; pageOverride?: number }) => {
      const currentPage = opts?.pageOverride ?? page
      try {
        const res = await auditApi.list({
          page: currentPage,
          limit: 50,
          category: category !== "all" ? category : undefined,
          action: action !== "all" ? action : undefined,
          search: search || undefined,
        })
        setLogs(res.items)
        setTotal(res.total)
        setPages(res.pages)
        setPage(res.page)
        if (opts?.forceToast) toast({ title: t("audit.toast.refreshed") })
      } catch {
        toast({
          title: t("audit.toast.loadFailed"),
          description: t("audit.toast.loadFailedDesc"),
          variant: "destructive",
        })
      }
    },
    [page, category, action, search, toast, t],
  )

  useEffect(() => {
    auditApi
      .meta()
      .then((m) => {
        setCategories(m.categories)
        setActions(m.actions)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    load().finally(() => {
      if (!cancelled) setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [load])

  const refresh = async () => {
    setRefreshing(true)
    await load({ forceToast: true })
    setRefreshing(false)
  }

  const applySearch = () => {
    setSearch(searchInput.trim())
    setPage(1)
  }

  const stats = useMemo(() => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const todayCount = logs.filter((l) => new Date(l.createdAt) >= today).length
    const uniqueActors = new Set(logs.map((l) => l.actorId).filter(Boolean)).size
    return { todayCount, uniqueActors }
  }, [logs])

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard icon={ScrollText} label={t("audit.stat.allEvents")} value={total} />
        <StatCard icon={Clock} label={t("audit.stat.onPage")} value={logs.length} />
        <StatCard icon={User} label={t("audit.stat.people")} value={stats.uniqueActors} />
        <StatCard icon={Clock} label={t("audit.stat.today")} value={stats.todayCount} />
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:flex-wrap">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            placeholder={t("audit.searchPlaceholder")}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && applySearch()}
            className="pl-9"
          />
        </div>
        <Select
          value={category}
          onValueChange={(v) => {
            setCategory(v)
            setPage(1)
          }}
        >
          <SelectTrigger className="w-full sm:w-[160px]">
            <SelectValue placeholder={t("audit.filter.area")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("audit.filter.allAreas")}</SelectItem>
            {categories.map((c) => (
              <SelectItem key={c} value={c}>
                {categoryMeta(c, t).label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={action}
          onValueChange={(v) => {
            setAction(v)
            setPage(1)
          }}
        >
          <SelectTrigger className="w-full sm:w-[160px]">
            <SelectValue placeholder={t("audit.filter.action")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("audit.filter.allActions")}</SelectItem>
            {actions.map((a) => (
              <SelectItem key={a} value={a}>
                {formatAction(a, t)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex gap-2">
          <Button variant="outline" onClick={applySearch}>
            {t("common.search")}
          </Button>
          <Button variant="outline" size="icon" onClick={refresh} disabled={refreshing}>
            <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
          </Button>
        </div>
      </div>

      {loading ? (
        <TableSkeleton rows={8} columns={4} />
      ) : logs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white py-16 text-center">
          <ScrollText className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-3 font-medium text-slate-900">{t("audit.emptyTitle")}</p>
          <p className="mt-1 text-sm text-slate-500">{t("audit.emptyHint")}</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/80 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3 font-medium">{t("audit.col.when")}</th>
                  <th className="px-4 py-3 font-medium">{t("audit.col.who")}</th>
                  <th className="px-4 py-3 font-medium">{t("audit.col.area")}</th>
                  <th className="px-4 py-3 font-medium">{t("audit.col.what")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((log) => {
                  const cat = categoryMeta(log.category, t)
                  return (
                    <tr
                      key={log.id}
                      onClick={() => setSelected(log)}
                      className="cursor-pointer transition-colors hover:bg-slate-50/80"
                    >
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                        {formatDate(log.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{log.actorName}</div>
                        <div className="text-xs text-slate-500">{roleLabel(log.actorType, t)}</div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="outline" className={cn("text-[11px]", cat.cls)}>
                          {cat.label}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-slate-800">{describeEvent(log, t)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {pages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3">
              <p className="text-xs text-slate-500">
                {t("audit.pageOf", { page, pages, total })}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => load({ pageOverride: page - 1 })}
                >
                  <ChevronLeft className="h-4 w-4" />
                  {t("audit.prev")}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= pages}
                  onClick={() => load({ pageOverride: page + 1 })}
                >
                  {t("audit.next")}
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      <AuditDetailModal log={selected} onClose={() => setSelected(null)} />
    </div>
  )
}

function AuditDetailModal({
  log,
  onClose,
}: {
  log: AuditLogEntry | null
  onClose: () => void
}) {
  const { t, formatDate } = useI18n()
  if (!log) return null

  const meta = categoryMeta(log.category, t)

  return (
    <Dialog open={Boolean(log)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{describeEvent(log, t)}</DialogTitle>
          <DialogDescription>{formatDate(log.createdAt)}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 text-sm">
          <DetailSection title={t("audit.detail.summary")}>
            <DetailRow label={t("audit.detail.area")} value={meta.label} />
            <DetailRow label={t("audit.detail.action")} value={formatAction(log.action, t)} />
          </DetailSection>

          <DetailSection title={t("audit.detail.who")}>
            <DetailRow label={t("audit.detail.name")} value={log.actorName} />
            <DetailRow label={t("audit.detail.role")} value={roleLabel(log.actorType, t)} />
            {log.actorId && (
              <DetailRow label={t("audit.detail.userId")} value={log.actorId} mono />
            )}
          </DetailSection>

          {(log.targetType || log.targetId || log.targetLabel) && (
            <DetailSection title={t("audit.detail.subject")}>
              {log.targetLabel && (
                <DetailRow label={t("audit.detail.name")} value={log.targetLabel} />
              )}
              {log.targetType && (
                <DetailRow label={t("audit.detail.type")} value={log.targetType} />
              )}
              {log.targetId && (
                <DetailRow label={t("audit.detail.id")} value={log.targetId} mono />
              )}
            </DetailSection>
          )}

          <DetailSection title={t("audit.detail.technical")}>
            <DetailRow label={t("audit.detail.eventId")} value={log.id} mono />
            <DetailRow label={t("audit.detail.category")} value={log.category} mono />
            <DetailRow label={t("audit.detail.actionCode")} value={log.action} mono />
            {log.ipAddress && (
              <DetailRow label={t("audit.detail.ip")} value={log.ipAddress} mono />
            )}
            {log.userAgent && (
              <DetailRow label={t("audit.detail.browser")} value={log.userAgent} />
            )}
          </DetailSection>

          {log.details && Object.keys(log.details).length > 0 && (
            <DetailSection title={t("audit.detail.raw")}>
              <pre className="max-h-48 overflow-auto rounded-lg bg-slate-100 p-3 text-[11px] leading-relaxed text-slate-700">
                {formatDetailsJson(log.details, t)}
              </pre>
            </DetailSection>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function DetailSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">{title}</p>
      <div className="space-y-1.5 rounded-xl border border-slate-100 bg-slate-50/50 p-3">{children}</div>
    </div>
  )
}

function DetailRow({
  label,
  value,
  mono = false,
}: {
  label: string
  value: string
  mono?: boolean
}) {
  return (
    <div className="flex gap-3 text-sm">
      <span className="w-28 shrink-0 text-slate-500">{label}</span>
      <span className={cn("min-w-0 break-all text-slate-900", mono && "font-mono text-xs")}>
        {value}
      </span>
    </div>
  )
}

function StatCard({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof ScrollText
  label: string
  value: number
}) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100">
        <Icon className="h-5 w-5 text-slate-600" />
      </div>
      <div>
        <p className="text-xs text-slate-500">{label}</p>
        <p className="text-xl font-bold text-slate-900">{value}</p>
      </div>
    </div>
  )
}