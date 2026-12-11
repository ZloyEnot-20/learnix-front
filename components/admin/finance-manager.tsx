"use client"

import { useEffect, useMemo, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { MonthPicker } from "@/components/ui/month-picker"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  RecordPaymentDialog,
  type RecordPaymentTarget,
} from "./record-payment-dialog"
import {
  Banknote,
  CheckCircle2,
  Clock,
  Filter,
  TrendingUp,
  Undo2,
  Wallet,
  X,
} from "lucide-react"
import type { FinanceMonthRow } from "@/lib/finance"
import {
  buildFinanceMonthRow,
  defaultPeriodMonth,
  findPaymentForMonth,
  formatPeriodLabel,
  summarizeFinanceRows,
} from "@/lib/finance"
import { useAdminData } from "@/lib/admin-data-context"
import { selectableGroups } from "@/lib/entry-test-group"
import { CardGridSkeleton, StatCardsSkeleton, TableCardSkeleton } from "./skeletons"
import { AdminStatCard } from "./admin-stat-card"
import { paymentsApi } from "@/lib/api"
import { useToast } from "@/hooks/use-toast"
import { cn } from "@/lib/utils"
import { useI18n } from "@/lib/i18n/i18n-provider"

const STATUS_STYLE = {
  paid: { labelKey: "finance.status.paid", cls: "bg-emerald-100 text-emerald-800", dot: "bg-emerald-500" },
  partial: { labelKey: "finance.status.partial", cls: "bg-sky-100 text-sky-800", dot: "bg-sky-500" },
  pending: { labelKey: "finance.status.pending", cls: "bg-slate-100 text-slate-700", dot: "bg-slate-400" },
  overdue: { labelKey: "finance.status.overdue", cls: "bg-rose-100 text-rose-700", dot: "bg-rose-500" },
} as const

interface FinanceManagerProps {
  onChanged?: () => void
}

export default function FinanceManager({ onChanged }: FinanceManagerProps) {
  const { t, locale, formatMoney } = useI18n()
  const { toast } = useToast()
  const { students, groups } = useAdminData()
  const assignableGroups = useMemo(() => selectableGroups(groups), [groups])
  const scopedGroupIds = useMemo(() => new Set(groups.map((g) => g.id)), [groups])
  const scopedStudents = useMemo(
    () => students.filter((s) => s.groupId && scopedGroupIds.has(s.groupId)),
    [students, scopedGroupIds],
  )
  const [payments, setPayments] = useState<Awaited<ReturnType<typeof paymentsApi.list>>>([])
  const [groupFilter, setGroupFilter] = useState<string>("all")
  const [statusFilter, setStatusFilter] = useState<"all" | "paid" | "unpaid">("all")
  const [selectedMonth, setSelectedMonth] = useState<string>(defaultPeriodMonth())
  const [togglingIds, setTogglingIds] = useState<Set<string>>(() => new Set())
  const [loading, setLoading] = useState(true)
  const [paymentTarget, setPaymentTarget] = useState<RecordPaymentTarget | null>(null)

  const periodLabel = formatPeriodLabel(selectedMonth, locale)

  const refresh = async () => {
    try {
      // Backend already scopes by payments.view / assigned groups — don't re-filter
      // against the local groups cache (that used to hide "all" payment access).
      const p = await paymentsApi.list()
      setPayments(p)
    } catch {
      toast({
        title: t("finance.toast.loadFailed"),
        description: t("homework.common.backendRunning"),
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    void refresh()
  }, [groups])

  const allMonthRows = useMemo(() => {
    const rows: FinanceMonthRow[] = []
    for (const student of scopedStudents.filter((s) => !!s.groupId)) {
      if (groupFilter !== "all" && student.groupId !== groupFilter) continue
      const group = groups.find((g) => g.id === student.groupId)
      const payment = findPaymentForMonth(payments, student.id, selectedMonth)
      const row = buildFinanceMonthRow(student, group, payment, selectedMonth)
      if (row) rows.push(row)
    }
    return rows.sort((a, b) => a.student.name.localeCompare(b.student.name))
  }, [scopedStudents, groups, payments, groupFilter, selectedMonth])

  const billableRowsForMonth = useMemo(() => {
    const rows: FinanceMonthRow[] = []
    for (const student of scopedStudents.filter((s) => !!s.groupId)) {
      const group = groups.find((g) => g.id === student.groupId)
      const payment = findPaymentForMonth(payments, student.id, selectedMonth)
      const row = buildFinanceMonthRow(student, group, payment, selectedMonth)
      if (row) rows.push(row)
    }
    return rows
  }, [scopedStudents, groups, payments, selectedMonth])

  const monthRows = useMemo(() => {
    return allMonthRows.filter((row) => {
      if (statusFilter === "all") return true
      if (statusFilter === "paid") return row.status === "paid"
      return row.status !== "paid"
    })
  }, [allMonthRows, statusFilter])

  const totals = useMemo(() => {
    const source =
      groupFilter === "all"
        ? billableRowsForMonth
        : billableRowsForMonth.filter((r) => r.student.groupId === groupFilter)
    return summarizeFinanceRows(source)
  }, [billableRowsForMonth, groupFilter])

  const groupSummary = useMemo(() => {
    return assignableGroups.map((g) => {
      const rows = billableRowsForMonth.filter((r) => r.student.groupId === g.id)
      return { group: g, summary: summarizeFinanceRows(rows), count: rows.length }
    })
  }, [assignableGroups, billableRowsForMonth])

  const openPaymentDialog = (row: FinanceMonthRow) => {
    if (!row.student.groupId) return
    setPaymentTarget({
      student: row.student,
      groupId: row.student.groupId,
      expected: row.expected,
      periodMonth: selectedMonth,
      payment: row.payment ?? null,
    })
  }

  const unmarkStudent = async (row: FinanceMonthRow) => {
    if (!row.payment) return
    const id = row.student.id
    setTogglingIds((prev) => new Set(prev).add(id))
    try {
      const updated = await paymentsApi.markUnpaid(row.payment.id)
      setPayments((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
      onChanged?.()
    } catch (err) {
      toast({
        title: t("finance.toast.resetFailed"),
        description: err instanceof Error ? err.message : t("homework.common.pleaseTryAgain"),
        variant: "destructive",
      })
    } finally {
      setTogglingIds((prev) => {
        const next = new Set(prev)
        next.delete(id)
        return next
      })
    }
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <StatCardsSkeleton count={4} />
        <CardGridSkeleton count={4} columns={2} />
        <TableCardSkeleton rows={6} columns={5} />
      </div>
    )
  }

  return (
    <>
      <div className="space-y-6">
        <div>
          <div className="mb-3">
            <h2 className="text-sm font-semibold text-slate-900">{t("finance.totals.title")}</h2>
            <p className="text-xs text-slate-500">
              {t("finance.totals.subtitle", { period: periodLabel })}
            </p>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <AdminStatCard
              icon={Banknote}
              label={t("finance.stat.expected")}
              value={formatMoney(totals.expected)}
              badge={periodLabel}
              iconClassName="text-[#3B82F6]"
              gradient="blue"
            />
            <AdminStatCard
              icon={CheckCircle2}
              label={t("finance.stat.collected")}
              value={formatMoney(totals.collected)}
              badge={periodLabel}
              iconClassName="text-[#10B981]"
              gradient="green"
            />
            <AdminStatCard
              icon={Clock}
              label={t("finance.stat.pending")}
              value={formatMoney(totals.pending)}
              badge={periodLabel}
              iconClassName="text-[#3B82F6]"
              gradient="amber"
            />
            <AdminStatCard
              icon={TrendingUp}
              label={t("finance.stat.overdue")}
              value={formatMoney(totals.overdue)}
              badge={periodLabel}
              iconClassName="text-[#3B82F6]"
              gradient={totals.overdue > 0 ? "rose" : "slate"}
            />
          </div>
        </div>

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle>{t("finance.byGroup")}</CardTitle>
                <CardDescription>
                  {t("finance.byGroupHint", { period: periodLabel })}
                </CardDescription>
              </div>
              {groupFilter !== "all" && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setGroupFilter("all")}
                  className="gap-1.5 text-xs"
                >
                  <X className="h-3.5 w-3.5" />
                  {t("finance.showAllGroups")}
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {groupSummary.length === 0 ? (
              <p className="text-sm text-slate-500">{t("groups.emptyTitle")}</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {groupSummary.map(({ group, summary, count }) => {
                  const rate = summary.expected
                    ? Math.round((summary.collected / summary.expected) * 100)
                    : 0
                  const isSelected = groupFilter === group.id
                  const isDimmed = groupFilter !== "all" && !isSelected
                  const fee = group.monthlyFee ?? 0
                  return (
                    <button
                      key={group.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setGroupFilter(isSelected ? "all" : group.id)}
                      className={cn(
                        "group relative overflow-hidden rounded-2xl border p-4 text-left transition-all",
                        isSelected
                          ? "border-slate-900 bg-gradient-to-br from-slate-900/[0.04] to-emerald-100/40 ring-2 ring-slate-900 ring-offset-2 shadow-md"
                          : "border-slate-200 bg-white hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-sm",
                        isDimmed && "opacity-60",
                      )}
                    >
                      {isSelected && (
                        <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-white shadow-sm">
                          <CheckCircle2 className="h-3 w-3" />
                          {t("finance.selected")}
                        </span>
                      )}
                      <div className={cn("flex items-start justify-between gap-2", isSelected && "pr-20")}>
                        <div className="min-w-0">
                          <h3 className="truncate font-semibold text-slate-900">{group.name}</h3>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {t("finance.feeTimesStudents", {
                              fee: formatMoney(fee),
                              n: count,
                            })}
                          </p>
                        </div>
                        {!isSelected && (
                          <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                            {t("finance.pctCollected", { n: rate })}
                          </span>
                        )}
                      </div>
                      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-emerald-500 transition-all"
                          style={{ width: `${rate}%` }}
                        />
                      </div>
                      <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                        <Mini label={t("finance.mini.expected")} value={formatMoney(summary.expected)} cls="text-slate-700" />
                        <Mini label={t("finance.mini.collected")} value={formatMoney(summary.collected)} cls="text-emerald-700" />
                        <Mini
                          label={t("finance.mini.overdue")}
                          value={formatMoney(summary.overdue)}
                          cls={summary.overdue > 0 ? "text-rose-700" : "text-slate-400"}
                        />
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-0">
                <CardTitle className="flex flex-wrap items-center gap-2">
                  {t("finance.payments")}
                  {groupFilter !== "all" && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-semibold text-white">
                      <Filter className="h-3 w-3" />
                      {groups.find((g) => g.id === groupFilter)?.name ?? t("homework.common.group")}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          setGroupFilter("all")
                        }}
                        aria-label={t("finance.aria.clearGroupFilter")}
                        className="ml-0.5 rounded-full p-0.5 transition-colors hover:bg-white/15"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  )}
                </CardTitle>
                <CardDescription>
                  {t("finance.paymentsHint")} ·{" "}
                  <span className="font-medium text-slate-700">{periodLabel}</span>
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <MonthPicker
                  aria-label={t("finance.aria.paymentMonth")}
                  value={selectedMonth}
                  onChange={(v) => setSelectedMonth(v || defaultPeriodMonth())}
                  showArrows
                  className="w-[13.75rem] shrink-0"
                />
                <Select value={groupFilter} onValueChange={setGroupFilter}>
                  <SelectTrigger className="w-48">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("finance.filter.allGroups")}</SelectItem>
                    {assignableGroups.map((g) => (
                      <SelectItem key={g.id} value={g.id}>
                        {g.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={statusFilter}
                  onValueChange={(v) => setStatusFilter(v as typeof statusFilter)}
                >
                  <SelectTrigger className="w-40">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("finance.filter.allStudents")}</SelectItem>
                    <SelectItem value="paid">{t("finance.filter.fullyPaid")}</SelectItem>
                    <SelectItem value="unpaid">{t("finance.filter.notFullyPaid")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {monthRows.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-12 text-center">
                <p className="font-medium text-slate-900">{t("finance.emptyTitle")}</p>
                <p className="text-sm text-slate-500">
                  {scopedStudents.filter((s) => !!s.groupId).length === 0
                    ? t("finance.emptyNoAssign")
                    : t("finance.emptyNoBillable")}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-[11px] uppercase tracking-wider text-slate-500">
                      <th className="py-3 px-3 font-semibold">{t("finance.col.student")}</th>
                      <th className="py-3 px-3 font-semibold">{t("finance.col.group")}</th>
                      <th className="py-3 px-3 font-semibold">{t("finance.col.amount")}</th>
                      <th className="py-3 px-3 font-semibold">{t("finance.col.paid")}</th>
                      <th className="py-3 px-3 font-semibold">{t("finance.col.status")}</th>
                      <th className="py-3 px-3 font-semibold text-right">{t("finance.col.action")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {monthRows.map((row, idx) => {
                      const meta = STATUS_STYLE[row.status]
                      return (
                        <tr
                          key={row.student.id}
                          className={cn(
                            "border-b border-slate-100 transition-colors hover:bg-slate-200/60",
                            idx % 2 === 1 ? "bg-slate-100/70" : "bg-white",
                          )}
                        >
                          <td className="py-3 px-3 font-medium text-slate-900">
                            {row.student.name}
                          </td>
                          <td className="py-3 px-3 text-slate-600">{row.group?.name ?? "—"}</td>
                          <td className="py-3 px-3 font-semibold tabular-nums text-slate-900">
                            {row.expected > 0 ? formatMoney(row.expected) : "—"}
                          </td>
                          <td className="py-3 px-3 tabular-nums text-slate-700">
                            {row.paidAmount > 0 ? (
                              <span>
                                {formatMoney(row.paidAmount)}
                                {row.remaining > 0 && (
                                  <span className="text-slate-400">
                                    {" "}
                                    / {formatMoney(row.expected)}
                                  </span>
                                )}
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                                meta.cls,
                              )}
                            >
                              <span className={cn("h-1.5 w-1.5 rounded-full", meta.dot)} />
                              {t(meta.labelKey)}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right">
                            {row.status === "paid" ? (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => unmarkStudent(row)}
                                loading={togglingIds.has(row.student.id)}
                              >
                                <Undo2 className="h-3.5 w-3.5 mr-1.5" />
                                {t("finance.action.reset")}
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                onClick={() => openPaymentDialog(row)}
                                loading={togglingIds.has(row.student.id)}
                                className="bg-emerald-600 hover:bg-emerald-700"
                              >
                                <Wallet className="h-3.5 w-3.5 mr-1.5" />
                                {row.status === "partial"
                                  ? t("finance.action.addPayment")
                                  : t("finance.action.recordPayment")}
                              </Button>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <RecordPaymentDialog
        target={paymentTarget}
        open={!!paymentTarget}
        onOpenChange={(open) => {
          if (!open) setPaymentTarget(null)
        }}
        onSaved={(saved) => {
          setPayments((prev) => {
            const idx = prev.findIndex((p) => p.id === saved.id)
            if (idx >= 0) {
              const next = [...prev]
              next[idx] = saved
              return next
            }
            return [...prev, saved]
          })
          onChanged?.()
        }}
      />
    </>
  )
}

function Mini({ label, value, cls }: { label: string; value: string; cls: string }) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-wider text-slate-400">{label}</p>
      <p className={cn("font-semibold tabular-nums", cls)}>{value}</p>
    </div>
  )
}