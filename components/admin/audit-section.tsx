"use client"

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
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
  Fingerprint,
  Globe,
  Hash,
  Monitor,
  RefreshCw,
  ScrollText,
  Search,
  Tag,
  Target,
  User,
  X,
} from "lucide-react"
import { auditApi, type AuditLogEntry } from "@/lib/api"
import { orgStartOfTodayMs } from "@/lib/org-time"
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
    const todayStart = orgStartOfTodayMs()
    const todayCount = logs.filter((l) => new Date(l.createdAt).getTime() >= todayStart).length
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
                      className={cn(
                        "cursor-pointer transition-colors hover:bg-slate-50/80",
                        selected?.id === log.id && "bg-sky-50/70 hover:bg-sky-50/70",
                      )}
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

      <AuditDetailPanel
        log={selected}
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null)
        }}
      />
    </div>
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
    <div className="grid grid-cols-[minmax(0,7.25rem)_minmax(0,1fr)] items-start gap-2 py-1.5">
      <div className="flex min-w-0 items-center gap-1.5 pt-0.5 text-xs text-slate-500">
        <span className="flex h-4 w-4 shrink-0 items-center justify-center text-slate-400">
          {icon}
        </span>
        <span className="truncate">{label}</span>
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

function actorInitials(name: string): string {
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

function AuditDetailPanel({
  log,
  open,
  onOpenChange,
}: {
  log: AuditLogEntry | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t, formatDate } = useI18n()
  const meta = log ? categoryMeta(log.category, t) : null
  const summary = log ? describeEvent(log, t) : ""
  const hasTarget = Boolean(log?.targetType || log?.targetId || log?.targetLabel)
  const hasRaw = Boolean(log?.details && Object.keys(log.details).length > 0)

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className={cn(
          "gap-0 overflow-hidden border-0 bg-white p-0 shadow-[-8px_0_32px_rgba(15,23,42,0.12)]",
          "!inset-y-3 !right-3 !left-auto !h-[calc(100dvh-1.5rem)]",
          "w-[min(calc(100vw-1.5rem),28rem)] sm:!max-w-lg",
          "rounded-2xl",
          "[&>button]:hidden",
        )}
      >
        {log && meta ? (
          <div className="flex h-full min-h-0 flex-col">
            <SheetHeader className="shrink-0 space-y-0 border-b border-slate-100 px-4 py-3 text-left">
              <div className="flex items-center justify-between gap-2">
                <SheetTitle className="text-sm font-semibold text-slate-700">
                  {t("section.audit.title")}
                </SheetTitle>
                <SheetDescription className="sr-only">{summary}</SheetDescription>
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
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-xs font-semibold text-white">
                  {actorInitials(log.actorName)}
                </div>
                <div className="min-w-0 pt-0.5">
                  <h2 className="text-base font-bold leading-snug tracking-tight text-slate-950">
                    {summary}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">{formatDate(log.createdAt)}</p>
                </div>
              </div>

              <div className="mt-3 divide-y divide-slate-100 border-y border-slate-100">
                <MetaRow
                  icon={<Tag className="h-3.5 w-3.5" aria-hidden="true" />}
                  label={t("audit.detail.area")}
                >
                  <Badge variant="outline" className={cn("text-[11px]", meta.cls)}>
                    {meta.label}
                  </Badge>
                </MetaRow>
                <MetaRow
                  icon={<ScrollText className="h-3.5 w-3.5" aria-hidden="true" />}
                  label={t("audit.detail.action")}
                >
                  <span className="text-xs font-medium text-slate-800">
                    {formatAction(log.action, t)}
                  </span>
                </MetaRow>
                <MetaRow
                  icon={<Clock className="h-3.5 w-3.5" aria-hidden="true" />}
                  label={t("audit.col.when")}
                >
                  <span className="text-xs font-medium text-slate-800">
                    {formatDate(log.createdAt)}
                  </span>
                </MetaRow>
              </div>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-4 pt-4">
              <section>
                <h3 className="mb-1 text-sm font-semibold text-slate-900">
                  {t("audit.detail.who")}
                </h3>
                <div className="divide-y divide-slate-100 border-y border-slate-100">
                  <MetaRow
                    icon={<User className="h-3.5 w-3.5" aria-hidden="true" />}
                    label={t("audit.detail.name")}
                  >
                    <span className="text-xs font-semibold text-slate-800">{log.actorName}</span>
                  </MetaRow>
                  <MetaRow
                    icon={<Tag className="h-3.5 w-3.5" aria-hidden="true" />}
                    label={t("audit.detail.role")}
                  >
                    <span className="text-xs font-medium text-slate-800">
                      {roleLabel(log.actorType, t)}
                    </span>
                  </MetaRow>
                  {log.actorId ? (
                    <MetaRow
                      icon={<Fingerprint className="h-3.5 w-3.5" aria-hidden="true" />}
                      label={t("audit.detail.userId")}
                    >
                      <span className="break-all font-mono text-[11px] text-slate-700">
                        {log.actorId}
                      </span>
                    </MetaRow>
                  ) : null}
                </div>
              </section>

              {hasTarget ? (
                <section>
                  <h3 className="mb-1 text-sm font-semibold text-slate-900">
                    {t("audit.detail.subject")}
                  </h3>
                  <div className="divide-y divide-slate-100 border-y border-slate-100">
                    {log.targetLabel ? (
                      <MetaRow
                        icon={<Target className="h-3.5 w-3.5" aria-hidden="true" />}
                        label={t("audit.detail.name")}
                      >
                        <span className="text-xs font-semibold text-slate-800">
                          {log.targetLabel}
                        </span>
                      </MetaRow>
                    ) : null}
                    {log.targetType ? (
                      <MetaRow
                        icon={<Tag className="h-3.5 w-3.5" aria-hidden="true" />}
                        label={t("audit.detail.type")}
                      >
                        <span className="text-xs font-medium text-slate-800">{log.targetType}</span>
                      </MetaRow>
                    ) : null}
                    {log.targetId ? (
                      <MetaRow
                        icon={<Hash className="h-3.5 w-3.5" aria-hidden="true" />}
                        label={t("audit.detail.id")}
                      >
                        <span className="break-all font-mono text-[11px] text-slate-700">
                          {log.targetId}
                        </span>
                      </MetaRow>
                    ) : null}
                  </div>
                </section>
              ) : null}

              <section>
                <h3 className="mb-1 text-sm font-semibold text-slate-900">
                  {t("audit.detail.technical")}
                </h3>
                <div className="divide-y divide-slate-100 border-y border-slate-100">
                  <MetaRow
                    icon={<Hash className="h-3.5 w-3.5" aria-hidden="true" />}
                    label={t("audit.detail.eventId")}
                  >
                    <span className="break-all font-mono text-[11px] text-slate-700">{log.id}</span>
                  </MetaRow>
                  <MetaRow
                    icon={<Tag className="h-3.5 w-3.5" aria-hidden="true" />}
                    label={t("audit.detail.category")}
                  >
                    <span className="break-all font-mono text-[11px] text-slate-700">
                      {log.category}
                    </span>
                  </MetaRow>
                  <MetaRow
                    icon={<ScrollText className="h-3.5 w-3.5" aria-hidden="true" />}
                    label={t("audit.detail.actionCode")}
                  >
                    <span className="break-all font-mono text-[11px] text-slate-700">
                      {log.action}
                    </span>
                  </MetaRow>
                  {log.ipAddress ? (
                    <MetaRow
                      icon={<Globe className="h-3.5 w-3.5" aria-hidden="true" />}
                      label={t("audit.detail.ip")}
                    >
                      <span className="break-all font-mono text-[11px] text-slate-700">
                        {log.ipAddress}
                      </span>
                    </MetaRow>
                  ) : null}
                  {log.userAgent ? (
                    <MetaRow
                      icon={<Monitor className="h-3.5 w-3.5" aria-hidden="true" />}
                      label={t("audit.detail.browser")}
                    >
                      <span className="break-words text-xs leading-relaxed text-slate-700">
                        {log.userAgent}
                      </span>
                    </MetaRow>
                  ) : null}
                </div>
              </section>

              {hasRaw ? (
                <section>
                  <h3 className="mb-2 text-sm font-semibold text-slate-900">
                    {t("audit.detail.raw")}
                  </h3>
                  <pre className="max-h-56 overflow-auto rounded-xl border border-slate-100 bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-700">
                    {formatDetailsJson(log.details, t)}
                  </pre>
                </section>
              ) : null}
            </div>
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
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