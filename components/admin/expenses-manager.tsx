"use client"

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CircleDollarSign,
  Download,
  MoreHorizontal,
  Pencil,
  Plus,
  Receipt,
  Settings,
  Tags,
  Trash2,
  TrendingUp,
} from "lucide-react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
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
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useToast } from "@/hooks/use-toast"
import { StudentCombobox } from "@/components/admin/student-combobox"
import { AdminStatCard } from "@/components/admin/admin-stat-card"
import { AppDatePicker } from "@/components/ui/app-date-picker"
import { MonthPicker } from "@/components/ui/month-picker"
import type { Group, Payment, Student } from "@/lib/admin-storage"
import {
  orgCurrentPeriodMonth,
  orgDateKeyFromInstant,
  orgPeriodMonthFromInstant,
  orgTodayDateString,
  orgWallParts,
} from "@/lib/org-time"
import {
  expensesApi,
  paymentsApi,
  type Expense,
  type ExpenseCategory,
  type PaymentMethod,
} from "@/lib/api"
import { getGroups, getStudents } from "@/lib/admin-cache"
import {
  getExpensesForMonth,
  getFinancePayments,
  invalidateExpensesMonth,
  invalidateFinancePayments,
  peekExpensesForMonth,
  peekFinancePayments,
} from "@/lib/expenses-cache"
import { useI18n } from "@/lib/i18n/i18n-provider"
import type { Locale } from "@/lib/i18n/locales"
import { recentMonthKeys, type RecentMonthSpan } from "@/lib/conducted-lessons"
import { downloadExcel } from "@/lib/export-excel"
import {
  dueDateForPeriodMonth,
  findPaymentForMonth,
  formatPeriodLabel,
  groupMonthlyFee,
  paymentPaidAmount,
  paymentRemaining,
  shiftMonth,
} from "@/lib/finance"
import { currentPeriodMonth, periodMonthOf } from "@/lib/payment-period"
import { cn, formatThousands, parseDigits } from "@/lib/utils"

const GREEN = "#10B981"
const GREEN_DARK = "#059669"
const RED = "#EF4444"
const BG = "#F8F9FB"
/** Fallback when thead/tbody not yet painted (h-8 header, py-1.5 + size-6 avatar rows). */
const TABLE_HEADER_H = 33
const TABLE_ROW_H = 37
const TABLE_PAGE_SIZE_MIN = 3

type SortKey = "amount" | "submitted"
type SortDir = "asc" | "desc"
type IncomeCategory = "tuition" | "other"
type LedgerKind = "income" | "expense"

type LedgerRow = {
  id: string
  kind: LedgerKind
  name: string
  category: string
  comment: string
  method?: PaymentMethod | null
  amount: number
  at: string
  expense?: Expense
  payment?: Payment
}

/** Org-calendar YYYY-MM-DD (UTC+5), not raw UTC ISO slice. */
function expenseDayKey(date: string | Date | null | undefined): string {
  return orgDateKeyFromInstant(date) || String(date ?? "").slice(0, 10)
}

function isOutflowExpense(expense: Expense): boolean {
  return expense.kind !== "income"
}

const card =
  "rounded-2xl border border-[#E8ECF1] bg-white shadow-[0_1px_3px_rgba(15,23,42,0.06)]"

function pctDelta(current: number, previous: number): number {
  if (previous === 0) return current === 0 ? 0 : 100
  return Math.round(((current - previous) / previous) * 100)
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return "?"
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
}

/** Display id for ledger rows (expenses and income) — same EXP-XXXX format. */
function shortLedgerId(id: string) {
  const clean = id.replace(/[^a-zA-Z0-9]/g, "")
  return `EXP-${clean.slice(-4).toUpperCase()}`
}

const DEFAULT_CATEGORY_KEYS = new Set([
  "rent",
  "salary",
  "ads",
  "utilities",
  "materials",
  "other",
])

function expenseCategoryLabel(
  category: Pick<ExpenseCategory, "name" | "key"> | null | undefined,
  t: (key: string) => string,
) {
  const key = category?.key?.trim()
  if (key && DEFAULT_CATEGORY_KEYS.has(key)) {
    return t(`expenses.category.${key}`)
  }
  return category?.name?.trim() || t("expenses.category")
}

function MethodBadge({
  method,
  label,
}: {
  method: PaymentMethod
  label: string
}) {
  const styles =
    method === "cash"
      ? "bg-amber-50 text-amber-700"
      : method === "card"
        ? "bg-emerald-50 text-emerald-700"
        : "bg-sky-50 text-sky-700"
  return (
    <Badge
      variant="secondary"
      className={cn("gap-1 rounded-md border-0 px-2 py-0.5 text-[10px] font-medium", styles)}
    >
      <Receipt className="size-3" aria-hidden />
      {label}
    </Badge>
  )
}

function KpiSkeleton() {
  return (
    <div className="flex h-full flex-col rounded-xl border border-[#F0F0F0] bg-gradient-to-br from-[#E8F0FE] to-[#F7F9FF] p-4 shadow-[0_1px_3px_rgba(0,0,0,0.05)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-3.5 w-28" />
          <Skeleton className="h-7 w-32" />
        </div>
        <Skeleton className="size-10 shrink-0 rounded-[10px] bg-white" />
      </div>
      <div className="mt-3 border-t border-white/70 pt-3">
        <Skeleton className="h-3 w-36" />
      </div>
    </div>
  )
}

function chartAxisMax(values: number[]) {
  const peak = Math.max(...values, 0)
  if (peak <= 0) return 1000
  const pow = Math.pow(10, Math.max(0, String(Math.round(peak)).length - 1))
  return Math.ceil(peak / pow) * pow
}

const OverviewSeriesChart = memo(function OverviewSeriesChart({
  data,
  dataKey,
  color,
  fillId,
  max,
  locale,
  formatMoney,
  label,
  animationKey,
}: {
  data: Array<{ label: string; full?: string; income: number; expense: number }>
  dataKey: "income" | "expense"
  color: string
  fillId: string
  max: number
  locale: string
  formatMoney: (n: number) => string
  label: string
  /** Remount trigger so Recharts replays draw-in when range filters change. */
  animationKey: string
}) {
  const pointCount = data.length
  const reduceMotion =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
  // SVG url(#id) breaks on spaces / Cyrillic from day labels in animationKey
  // (1‑month range) → fill falls back to black. Keep gradient id ASCII-only.
  const gradientId = `${fillId}-${animationKey.replace(/[^a-zA-Z0-9_-]/g, "-")}`

  return (
    <div className="min-w-0">
      <p className="mb-2 text-sm font-semibold text-slate-800">{label}</p>
      <div
        key={animationKey}
        className="h-48 w-full animate-in fade-in-0 duration-300 ease-out motion-reduce:animate-none sm:h-52"
      >
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 10, right: 8, left: 4, bottom: 4 }}>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.28} />
                <stop offset="100%" stopColor={color} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 10, fill: "#64748b" }}
              tickLine={false}
              axisLine={{ stroke: "#e2e8f0" }}
              interval="preserveStartEnd"
              minTickGap={20}
            />
            <YAxis
              domain={[0, max]}
              tick={{ fontSize: 10, fill: "#64748b" }}
              tickLine={false}
              axisLine={false}
              width={36}
              tickFormatter={(v) => formatAxisMoney(Number(v), locale)}
            />
            <Tooltip
              cursor={{ stroke: color, strokeOpacity: 0.25, strokeWidth: 1 }}
              content={({ active, payload }) => {
                if (!active || !payload?.[0]) return null
                const row = payload[0].payload as (typeof data)[number]
                return (
                  <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-md shadow-slate-200/50">
                    <p className="text-xs font-semibold text-slate-800">{row.full ?? row.label}</p>
                    <p
                      className={cn(
                        "mt-1.5 text-xs font-medium tabular-nums",
                        dataKey === "income" ? "text-emerald-700" : "text-rose-700",
                      )}
                    >
                      {label}: {formatMoney(Number(row[dataKey]))}
                    </p>
                  </div>
                )
              }}
            />
            <Area
              type="monotone"
              dataKey={dataKey}
              name={label}
              stroke={color}
              strokeWidth={2.25}
              fill={`url(#${gradientId})`}
              dot={{
                r: pointCount <= 10 ? 3.5 : 0,
                fill: color,
                stroke: "#fff",
                strokeWidth: 1.5,
              }}
              activeDot={{ r: 5, fill: color, stroke: "#fff", strokeWidth: 2 }}
              isAnimationActive={!reduceMotion}
              animationBegin={0}
              animationDuration={reduceMotion ? 0 : 650}
              animationEasing="ease-out"
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
})

/**
 * Charts live in an isolated subtree so table month switches never re-render / re-animate them.
 * Only `refreshEpoch` (after writes) or the local 1/3/6/12 filter updates this panel.
 */
const FinanceOverviewPanel = memo(function FinanceOverviewPanel({
  refreshEpoch,
}: {
  refreshEpoch: number
}) {
  const { t, formatMoney, locale } = useI18n()
  const [chartRange, setChartRange] = useState<RecentMonthSpan>(1)
  const [overviewExpenses, setOverviewExpenses] = useState<Expense[]>([])
  const [overviewPayments, setOverviewPayments] = useState<Payment[]>([])
  const [initialLoading, setInitialLoading] = useState(true)

  const chartRangeOptions = useMemo(
    () =>
      [
        { months: 1 as const, label: t("teachers.kpi.range.1m") },
        { months: 3 as const, label: t("teachers.kpi.range.3m") },
        { months: 6 as const, label: t("teachers.kpi.range.6m") },
        { months: 12 as const, label: t("teachers.kpi.range.1y") },
      ] as const,
    [t],
  )

  useEffect(() => {
    let cancelled = false
    const months = recentMonthKeys(chartRange).slice().reverse()
    // After writes refreshEpoch > 0 — force so we never serve a stale month cache.
    const force = refreshEpoch > 0

    async function loadOverviewRange() {
      try {
        const [lists, payments] = await Promise.all([
          Promise.all(months.map((m) => getExpensesForMonth(m, force))),
          getFinancePayments(force),
        ])
        if (cancelled) return
        setOverviewExpenses(lists.flatMap((list) => list.expenses ?? []))
        setOverviewPayments(
          payments.filter((p) => {
            if (paymentPaidAmount(p) <= 0) return false
            const cashMonth =
              orgPeriodMonthFromInstant(p.paidDate ?? p.dueDate) || periodMonthOf(p)
            return months.includes(cashMonth)
          }),
        )
      } catch {
        if (!cancelled) {
          setOverviewExpenses([])
          setOverviewPayments([])
        }
      } finally {
        if (!cancelled) setInitialLoading(false)
      }
    }

    void loadOverviewRange()
    return () => {
      cancelled = true
    }
  }, [chartRange, refreshEpoch])

  const overview = useMemo(() => {
    if (chartRange === 1) {
      const periodMonth = recentMonthKeys(1)[0] ?? currentPeriodMonth()
      const expenseByDay = new Map<string, number>()
      const incomeByDay = new Map<string, number>()
      for (const e of overviewExpenses) {
        const day = expenseDayKey(e.date)
        if (!day.startsWith(periodMonth)) continue
        if (e.kind === "income") {
          incomeByDay.set(day, (incomeByDay.get(day) ?? 0) + e.amount)
        } else {
          expenseByDay.set(day, (expenseByDay.get(day) ?? 0) + e.amount)
        }
      }
      for (const p of overviewPayments) {
        const day = expenseDayKey(p.paidDate ?? p.dueDate)
        if (!day.startsWith(periodMonth)) continue
        incomeByDay.set(day, (incomeByDay.get(day) ?? 0) + paymentPaidAmount(p))
      }
      const hasAny =
        [...expenseByDay.values()].some((v) => v > 0) ||
        [...incomeByDay.values()].some((v) => v > 0)
      if (!hasAny) {
        return emptyOverviewSeries(chartRange, locale, periodMonth)
      }
      // Full org-calendar series — never sample-skip days (that dropped amounts).
      return overviewDayKeys(periodMonth).map((iso) => {
        const d = new Date(`${iso}T12:00:00Z`)
        return {
          label: chartDayLabel(d, locale),
          income: incomeByDay.get(iso) ?? 0,
          expense: expenseByDay.get(iso) ?? 0,
          full: chartDayFull(d, locale),
        }
      })
    }

    const months = recentMonthKeys(chartRange).slice().reverse()
    const expenseByMonth = new Map<string, number>()
    const incomeByMonth = new Map<string, number>()
    for (const key of months) {
      expenseByMonth.set(key, 0)
      incomeByMonth.set(key, 0)
    }
    for (const e of overviewExpenses) {
      const key = expenseDayKey(e.date).slice(0, 7)
      if (e.kind === "income") {
        if (incomeByMonth.has(key)) {
          incomeByMonth.set(key, (incomeByMonth.get(key) ?? 0) + e.amount)
        }
      } else if (expenseByMonth.has(key)) {
        expenseByMonth.set(key, (expenseByMonth.get(key) ?? 0) + e.amount)
      }
    }
    for (const p of overviewPayments) {
      const key =
        orgPeriodMonthFromInstant(p.paidDate ?? p.dueDate) || periodMonthOf(p)
      if (incomeByMonth.has(key)) {
        incomeByMonth.set(key, (incomeByMonth.get(key) ?? 0) + paymentPaidAmount(p))
      }
    }
    return months.map((key) => ({
      label: chartMonthLabel(key, locale),
      income: incomeByMonth.get(key) ?? 0,
      expense: expenseByMonth.get(key) ?? 0,
      full: formatPeriodLabel(key, locale),
    }))
  }, [chartRange, overviewExpenses, overviewPayments, locale])

  const incomeChartMax = useMemo(
    () => chartAxisMax(overview.map((o) => o.income)),
    [overview],
  )
  const expenseChartMax = useMemo(
    () => chartAxisMax(overview.map((o) => o.expense)),
    [overview],
  )

  return (
    <div className={cn(card, "flex flex-col")}>
      <div className="flex items-center justify-end gap-2 px-5 pt-3">
        <div
          className="flex shrink-0 items-center gap-0.5 rounded-md bg-slate-100 p-0.5"
          role="group"
          aria-label={t("teachers.kpi.rangeLabel")}
        >
          {chartRangeOptions.map((option) => {
            const active = chartRange === option.months
            return (
              <button
                key={option.months}
                type="button"
                aria-pressed={active}
                onClick={() => setChartRange(option.months)}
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
      <div className="px-4 pb-4 pt-1 sm:px-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {initialLoading ? (
            <>
              <div className="min-w-0 space-y-2">
                <Skeleton className="h-4 w-16" />
                <Skeleton className="h-48 w-full rounded-lg sm:h-52" />
              </div>
              <div className="min-w-0 space-y-2">
                <Skeleton className="h-4 w-16" />
                <Skeleton className="h-48 w-full rounded-lg sm:h-52" />
              </div>
            </>
          ) : (
            <>
              <OverviewSeriesChart
                data={overview}
                dataKey="income"
                color={GREEN}
                fillId="incomeFill"
                max={incomeChartMax}
                locale={locale}
                formatMoney={formatMoney}
                label={t("expenses.chart.income")}
                animationKey={`income-${chartRange}-${overview.length}-${Math.round(overview.reduce((s, o) => s + o.income, 0))}`}
              />
              <OverviewSeriesChart
                data={overview}
                dataKey="expense"
                color={RED}
                fillId="expenseFill"
                max={expenseChartMax}
                locale={locale}
                formatMoney={formatMoney}
                label={t("expenses.chart.expense")}
                animationKey={`expense-${chartRange}-${overview.length}-${Math.round(overview.reduce((s, o) => s + o.expense, 0))}`}
              />
            </>
          )}
        </div>
      </div>
    </div>
  )
})

export default function ExpensesManager({
  canCreate = false,
  canUpdate = false,
  canDelete = false,
  canRecordIncome = false,
  canUpdateIncome = false,
  canDeleteIncome = false,
}: {
  canCreate?: boolean
  canUpdate?: boolean
  canDelete?: boolean
  canRecordIncome?: boolean
  canUpdateIncome?: boolean
  canDeleteIncome?: boolean
}) {
  const { t, formatMoney, formatDateTime, locale } = useI18n()
  const { toast } = useToast()
  const [month, setMonth] = useState(() => currentPeriodMonth())
  /** KPI cards always track the real calendar month, not the table MonthPicker. */
  const kpiMonth = currentPeriodMonth()
  const kpiPrevMonth = shiftMonth(kpiMonth, -1)
  const canManageCategories = canCreate || canUpdate || canDelete
  const canSaveOtherIncome = canCreate
  const canSaveTuitionIncome = canRecordIncome

  const [loading, setLoading] = useState(true)
  const [kpiReady, setKpiReady] = useState(false)
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [kpiExpenses, setKpiExpenses] = useState<Expense[]>([])
  const [kpiPrevExpenses, setKpiPrevExpenses] = useState<Expense[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [students, setStudents] = useState<Student[]>([])
  const [groups, setGroups] = useState<Group[]>([])
  const [categories, setCategories] = useState<ExpenseCategory[]>([])
  const [methodFilter, setMethodFilter] = useState<string>("all")
  const [categoryFilter, setCategoryFilter] = useState<string>("all")
  /** Bumped after writes so the isolated chart panel refreshes. */
  const [overviewEpoch, setOverviewEpoch] = useState(0)
  const [sortKey, setSortKey] = useState<SortKey>("submitted")
  const [sortDir, setSortDir] = useState<SortDir>("desc")
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(8)
  const tableViewportRef = useRef<HTMLDivElement>(null)
  const [saving, setSaving] = useState(false)
  const [incomeSaving, setIncomeSaving] = useState(false)

  const groupById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups])
  const groupNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const g of groups) map.set(g.id, g.name)
    return map
  }, [groups])
  const studentById = useMemo(() => new Map(students.map((s) => [s.id, s])), [students])
  const billableStudents = useMemo(
    () => students.filter((s) => s.isActive !== false && Boolean(s.groupId)),
    [students],
  )
  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])
  const categoryLabel = useCallback(
    (categoryId?: string | null, fallbackName?: string | null) => {
      const cat = categoryId ? categoryById.get(categoryId) : undefined
      if (cat) return expenseCategoryLabel(cat, t)
      if (fallbackName?.trim()) return fallbackName.trim()
      return t("expenses.category")
    },
    [categoryById, t],
  )

  const [formAmount, setFormAmount] = useState(0)
  const [formCategoryId, setFormCategoryId] = useState("")
  const [formMethod, setFormMethod] = useState<PaymentMethod>("cash")
  const [formComment, setFormComment] = useState("")

  const [entryKind, setEntryKind] = useState<LedgerKind>("expense")
  const [entryDate, setEntryDate] = useState(() => orgTodayDateString())
  const [incomeCategory, setIncomeCategory] = useState<IncomeCategory>("tuition")
  const [incomeStudentId, setIncomeStudentId] = useState("")
  const [incomeAmount, setIncomeAmount] = useState(0)
  const [incomeMethod, setIncomeMethod] = useState<PaymentMethod>("cash")
  const [incomeComment, setIncomeComment] = useState("")
  const incomeMonth = entryDate.slice(0, 7) || month

  const [categoriesOpen, setCategoriesOpen] = useState(false)
  const [newCategoryName, setNewCategoryName] = useState("")
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null)
  const [editingCategoryName, setEditingCategoryName] = useState("")
  const [categorySaving, setCategorySaving] = useState(false)
  const [deleteCategoryId, setDeleteCategoryId] = useState<string | null>(null)

  const [editingExpense, setEditingExpense] = useState<Expense | null>(null)
  const [editAmount, setEditAmount] = useState(0)
  const [editCategoryId, setEditCategoryId] = useState("")
  const [editMethod, setEditMethod] = useState<PaymentMethod>("cash")
  const [editComment, setEditComment] = useState("")
  const [editDate, setEditDate] = useState(() => orgTodayDateString())
  const [deleteExpenseId, setDeleteExpenseId] = useState<string | null>(null)
  const [editingPayment, setEditingPayment] = useState<Payment | null>(null)
  const [deletePaymentId, setDeletePaymentId] = useState<string | null>(null)
  const [rowSaving, setRowSaving] = useState(false)

  const methodLabel = useCallback(
    (method: PaymentMethod) => t(`expenses.method.${method}`),
    [t],
  )

  const applyCategories = useCallback((cats: ExpenseCategory[]) => {
    const active = (cats ?? []).filter((c) => !c.archived)
    setCategories(active)
    setFormCategoryId((prevId) => {
      if (prevId && active.some((c) => c.id === prevId)) return prevId
      return active[0]?.id ?? ""
    })
    setCategoryFilter((prev) => {
      if (prev === "all") return prev
      return active.some((c) => c.id === prev) ? prev : "all"
    })
  }, [])

  const categoriesReadyRef = useRef(false)

  const load = useCallback(
    async (options?: {
      /** Force-refetch only these expense months (after writes). Other cached months stay. */
      forceMonths?: string[]
      /** Force-refetch payments list (after payment writes). */
      forcePayments?: boolean
    }) => {
      const forceMonthSet = new Set(
        (options?.forceMonths ?? []).map((m) => m.trim()).filter(Boolean),
      )
      const forceTable = forceMonthSet.has(month)
      const forceKpi = forceMonthSet.has(kpiMonth)
      const forceKpiPrev = forceMonthSet.has(kpiPrevMonth)
      const forcePayments = options?.forcePayments === true

      const cachedTable = forceTable ? undefined : peekExpensesForMonth(month)
      const cachedKpi = forceKpi ? undefined : peekExpensesForMonth(kpiMonth)
      const cachedKpiPrev = forceKpiPrev ? undefined : peekExpensesForMonth(kpiPrevMonth)
      const cachedPayments = forcePayments ? undefined : peekFinancePayments()

      if (cachedTable) setExpenses(cachedTable.expenses ?? [])
      if (cachedKpi) {
        setKpiExpenses(cachedKpi.expenses ?? [])
        setKpiReady(true)
      }
      if (cachedKpiPrev) setKpiPrevExpenses(cachedKpiPrev.expenses ?? [])
      if (cachedPayments) setPayments(cachedPayments)

      const needTable = !cachedTable
      const needKpi = !cachedKpi
      const needKpiPrev = !cachedKpiPrev
      const needPayments = !cachedPayments
      const needMeta = !categoriesReadyRef.current

      // Any already-fetched month (or payments/meta) is reused — no static month list.
      if (!needTable && !needKpi && !needKpiPrev && !needPayments && !needMeta) {
        setLoading(false)
        setKpiReady(true)
        return
      }

      if (needTable) setLoading(true)

      try {
        const monthFetch = (key: string, need: boolean, force: boolean, cached?: ReturnType<typeof peekExpensesForMonth>) =>
          need ? getExpensesForMonth(key, force) : Promise.resolve(cached!)

        const [table, kpi, kpiPrev, cats, payList, studentList, groupList] =
          await Promise.all([
            monthFetch(month, needTable, forceTable, cachedTable),
            monthFetch(kpiMonth, needKpi, forceKpi, cachedKpi),
            monthFetch(kpiPrevMonth, needKpiPrev, forceKpiPrev, cachedKpiPrev),
            needMeta ? expensesApi.categories() : Promise.resolve(null),
            needPayments
              ? getFinancePayments(forcePayments)
              : Promise.resolve(cachedPayments!),
            needMeta ? getStudents() : Promise.resolve(null),
            needMeta ? getGroups() : Promise.resolve(null),
          ])
        setExpenses(table.expenses ?? [])
        setKpiExpenses(kpi.expenses ?? [])
        setKpiPrevExpenses(kpiPrev.expenses ?? [])
        setKpiReady(true)
        setPayments(payList ?? [])
        if (studentList) setStudents(studentList)
        if (groupList) setGroups(groupList)
        if (cats) {
          applyCategories(cats)
          categoriesReadyRef.current = true
        }
      } catch {
        toast({
          title: t("expenses.errorLoad"),
          variant: "destructive",
        })
      } finally {
        setLoading(false)
      }
    },
    [applyCategories, month, kpiMonth, kpiPrevMonth, t, toast],
  )

  const reloadCategories = useCallback(async () => {
    const cats = await expensesApi.categories()
    applyCategories(cats ?? [])
  }, [applyCategories])

  const refreshAfterExpenseWrite = useCallback(
    async (...months: Array<string | null | undefined>) => {
      const keys = [...new Set(months.map((m) => m?.trim()).filter(Boolean) as string[])]
      if (keys.length === 0) invalidateExpensesMonth()
      else keys.forEach((key) => invalidateExpensesMonth(key))
      // Refetch only invalidated months; untouched months stay served from cache.
      await load({
        forceMonths:
          keys.length > 0 ? keys : [month, kpiMonth, kpiPrevMonth],
      })
      setOverviewEpoch((n) => n + 1)
    },
    [load, month, kpiMonth, kpiPrevMonth],
  )

  const refreshAfterPaymentWrite = useCallback(async () => {
    invalidateFinancePayments()
    await load({ forcePayments: true })
    setOverviewEpoch((n) => n + 1)
  }, [load])

  useEffect(() => {
    void load()
  }, [load])

  const deleteTarget = useMemo(
    () => categories.find((c) => c.id === deleteCategoryId) ?? null,
    [categories, deleteCategoryId],
  )

  const deleteExpenseTarget = useMemo(
    () => expenses.find((e) => e.id === deleteExpenseId) ?? null,
    [expenses, deleteExpenseId],
  )
  const deletePaymentTarget = useMemo(
    () => payments.find((p) => p.id === deletePaymentId) ?? null,
    [payments, deletePaymentId],
  )

  function openEditExpense(expense: Expense) {
    setEditingPayment(null)
    setEditingExpense(expense)
    setEditAmount(expense.amount)
    setEditCategoryId(expense.categoryId)
    setEditMethod(expense.method)
    setEditComment(expense.comment?.trim() || "")
    setEditDate(expenseDayKey(expense.date))
  }

  function openEditPayment(payment: Payment) {
    setEditingExpense(null)
    setEditingPayment(payment)
    setEditAmount(paymentPaidAmount(payment))
    setEditMethod((payment.method as PaymentMethod) || "cash")
    const studentName = studentById.get(payment.studentId)?.name?.trim() || ""
    setEditComment(
      payment.notes?.trim() ||
        (studentName ? t("expenses.tuitionComment", { name: studentName }) : ""),
    )
    setEditDate(expenseDayKey(payment.paidDate ?? payment.dueDate))
  }

  function closeEditExpense() {
    setEditingExpense(null)
    setEditingPayment(null)
    setEditAmount(0)
    setEditCategoryId("")
    setEditMethod("cash")
    setEditComment("")
    setEditDate(orgTodayDateString())
  }

  async function handleUpdateExpense() {
    if (!editingExpense) return
    if (!Number.isFinite(editAmount) || editAmount <= 0 || !editCategoryId) {
      toast({ title: t("expenses.formInvalid"), variant: "destructive" })
      return
    }
    if (editingExpense.kind === "income" && !editComment.trim()) {
      toast({ title: t("expenses.incomeCommentRequired"), variant: "destructive" })
      return
    }
    setRowSaving(true)
    try {
      const previousMonth = expenseDayKey(editingExpense.date).slice(0, 7)
      const nextMonth = (editDate || previousMonth).slice(0, 7)
      await expensesApi.update(editingExpense.id, {
        amount: Math.round(editAmount),
        categoryId: editCategoryId,
        method: editMethod,
        comment: editComment.trim() || null,
        date: editDate || undefined,
      })
      const isIncome = editingExpense.kind === "income"
      toast({ title: t(isIncome ? "expenses.toastIncomeUpdated" : "expenses.toastUpdated") })
      closeEditExpense()
      if (nextMonth && nextMonth !== month) {
        invalidateExpensesMonth(previousMonth)
        invalidateExpensesMonth(nextMonth)
        setOverviewEpoch((n) => n + 1)
        setMonth(nextMonth)
      } else {
        await refreshAfterExpenseWrite(
          previousMonth,
          nextMonth,
          month,
          kpiMonth,
          kpiPrevMonth,
        )
      }
    } catch {
      toast({ title: t("expenses.errorSave"), variant: "destructive" })
    } finally {
      setRowSaving(false)
    }
  }

  async function handleUpdatePaymentIncome() {
    if (!editingPayment) return
    if (!Number.isFinite(editAmount) || editAmount < 0) {
      toast({ title: t("finance.toast.enterAmount"), variant: "destructive" })
      return
    }
    const nextPaid = Math.min(editingPayment.amount, Math.round(editAmount))
    setRowSaving(true)
    try {
      await paymentsApi.update(editingPayment.id, {
        paidAmount: nextPaid,
        method: editMethod,
        paidDate: nextPaid > 0 ? editDate : (null as unknown as string),
        notes: editComment.trim() || undefined,
      })
      toast({ title: t("expenses.toastIncomeUpdated") })
      closeEditExpense()
      await refreshAfterPaymentWrite()
    } catch {
      toast({ title: t("finance.toast.recordFailed"), variant: "destructive" })
    } finally {
      setRowSaving(false)
    }
  }

  async function handleDeleteExpense() {
    if (!deleteExpenseId) return
    const target = deleteExpenseTarget
    setRowSaving(true)
    try {
      const targetMonth = target ? expenseDayKey(target.date).slice(0, 7) : month
      await expensesApi.remove(deleteExpenseId)
      toast({
        title: t(
          target?.kind === "income" ? "expenses.toastIncomeDeleted" : "expenses.toastDeleted",
        ),
      })
      setDeleteExpenseId(null)
      await refreshAfterExpenseWrite(targetMonth, month, kpiMonth, kpiPrevMonth)
    } catch {
      toast({ title: t("expenses.errorDelete"), variant: "destructive" })
    } finally {
      setRowSaving(false)
    }
  }

  async function handleDeletePaymentIncome() {
    if (!deletePaymentId) return
    setRowSaving(true)
    try {
      await paymentsApi.markUnpaid(deletePaymentId)
      toast({ title: t("expenses.toastIncomeDeleted") })
      setDeletePaymentId(null)
      await refreshAfterPaymentWrite()
    } catch {
      toast({ title: t("expenses.errorDelete"), variant: "destructive" })
    } finally {
      setRowSaving(false)
    }
  }

  async function handleCreateCategory() {
    const name = newCategoryName.trim()
    if (!name) return
    setCategorySaving(true)
    try {
      await expensesApi.createCategory(name)
      setNewCategoryName("")
      toast({ title: t("expenses.categoryCreated") })
      await reloadCategories()
    } catch {
      toast({ title: t("expenses.errorCategory"), variant: "destructive" })
    } finally {
      setCategorySaving(false)
    }
  }

  async function handleUpdateCategory(id: string) {
    const name = editingCategoryName.trim()
    if (!name) return
    setCategorySaving(true)
    try {
      await expensesApi.updateCategory(id, name)
      setEditingCategoryId(null)
      setEditingCategoryName("")
      toast({ title: t("expenses.categoryUpdated") })
      await reloadCategories()
    } catch {
      toast({ title: t("expenses.errorCategory"), variant: "destructive" })
    } finally {
      setCategorySaving(false)
    }
  }

  async function handleDeleteCategory() {
    if (!deleteCategoryId) return
    if (categories.length <= 1) {
      toast({ title: t("expenses.categoryLastError"), variant: "destructive" })
      setDeleteCategoryId(null)
      return
    }
    setCategorySaving(true)
    try {
      await expensesApi.removeCategory(deleteCategoryId)
      toast({ title: t("expenses.categoryDeleted") })
      setDeleteCategoryId(null)
      await reloadCategories()
    } catch {
      toast({ title: t("expenses.errorCategory"), variant: "destructive" })
    } finally {
      setCategorySaving(false)
    }
  }

  const kpiOutflowExpenses = useMemo(
    () => kpiExpenses.filter(isOutflowExpense),
    [kpiExpenses],
  )
  const kpiPrevOutflowExpenses = useMemo(
    () => kpiPrevExpenses.filter(isOutflowExpense),
    [kpiPrevExpenses],
  )
  const totalExpenses = useMemo(
    () => kpiOutflowExpenses.reduce((sum, e) => sum + e.amount, 0),
    [kpiOutflowExpenses],
  )
  const prevTotalExpenses = useMemo(
    () => kpiPrevOutflowExpenses.reduce((sum, e) => sum + e.amount, 0),
    [kpiPrevOutflowExpenses],
  )

  const monthIncomeTotal = useMemo(() => {
    const misc = kpiExpenses
      .filter((e) => e.kind === "income")
      .reduce((sum, e) => sum + e.amount, 0)
    const tuition = payments
      .filter((p) => periodMonthOf(p) === kpiMonth && paymentPaidAmount(p) > 0)
      .reduce((sum, p) => sum + paymentPaidAmount(p), 0)
    return misc + tuition
  }, [kpiExpenses, payments, kpiMonth])

  const prevMonthIncomeTotal = useMemo(() => {
    const misc = kpiPrevExpenses
      .filter((e) => e.kind === "income")
      .reduce((sum, e) => sum + e.amount, 0)
    const tuition = payments
      .filter((p) => periodMonthOf(p) === kpiPrevMonth && paymentPaidAmount(p) > 0)
      .reduce((sum, p) => sum + paymentPaidAmount(p), 0)
    return misc + tuition
  }, [kpiPrevExpenses, payments, kpiPrevMonth])

  const topExpenseCategory = useMemo(() => {
    const byCategory = new Map<string, { label: string; total: number }>()
    for (const e of kpiOutflowExpenses) {
      const key = e.categoryId || e.categoryName || "other"
      const label = categoryLabel(e.categoryId, e.categoryName)
      const prev = byCategory.get(key)
      byCategory.set(key, {
        label,
        total: (prev?.total ?? 0) + e.amount,
      })
    }
    let best: { key: string; label: string; total: number } | null = null
    for (const [key, row] of byCategory) {
      if (!best || row.total > best.total) best = { key, label: row.label, total: row.total }
    }
    if (!best) return null
    const prevTotal = kpiPrevOutflowExpenses
      .filter((e) => (e.categoryId || e.categoryName || "other") === best.key)
      .reduce((sum, e) => sum + e.amount, 0)
    return { ...best, prevTotal }
  }, [kpiOutflowExpenses, kpiPrevOutflowExpenses, categoryLabel])

  const kpiItems = useMemo(() => {
    return [
      {
        key: "income",
        label: t("expenses.stat.income"),
        value: formatMoney(monthIncomeTotal),
        delta: pctDelta(monthIncomeTotal, prevMonthIncomeTotal),
        icon: TrendingUp,
        detail: null as string | null,
        detailBadgeClass: "",
        /** Income: up is good. Expenses: down is good (saved). */
        deltaGoodWhen: "up" as const,
        iconClass: "text-[#10B981]",
        gradient: "green" as const,
      },
      {
        key: "expense",
        label: t("expenses.stat.expense"),
        value: formatMoney(totalExpenses),
        delta: pctDelta(totalExpenses, prevTotalExpenses),
        icon: CircleDollarSign,
        detail: null as string | null,
        detailBadgeClass: "",
        deltaGoodWhen: "down" as const,
        iconClass: "text-[#3B82F6]",
        gradient: "rose" as const,
      },
      {
        key: "topCategory",
        label: t("expenses.stat.topCategory"),
        value: topExpenseCategory
          ? formatMoney(topExpenseCategory.total)
          : formatMoney(0),
        delta: topExpenseCategory
          ? pctDelta(topExpenseCategory.total, topExpenseCategory.prevTotal)
          : 0,
        icon: Tags,
        detail: topExpenseCategory?.label ?? t("expenses.stat.topCategoryNone"),
        detailBadgeClass: "bg-amber-50 text-amber-700",
        deltaGoodWhen: "down" as const,
        iconClass: "text-[#3B82F6]",
        gradient: "violet" as const,
      },
    ]
  }, [
    formatMoney,
    monthIncomeTotal,
    prevMonthIncomeTotal,
    t,
    totalExpenses,
    prevTotalExpenses,
    topExpenseCategory,
  ])

  const ledgerRows = useMemo(() => {
    const expenseRows: LedgerRow[] = expenses.filter(isOutflowExpense).map((e) => ({
      id: e.id,
      kind: "expense" as const,
      name: e.createdByName?.trim() || "—",
      category: categoryLabel(e.categoryId, e.categoryName),
      comment: e.comment?.trim() || "",
      method: e.method,
      amount: e.amount,
      at: e.createdAt ?? e.date,
      expense: e,
    }))
    const miscIncomeRows: LedgerRow[] = expenses
      .filter((e) => e.kind === "income")
      .map((e) => ({
        id: e.id,
        kind: "income" as const,
        name: e.createdByName?.trim() || "—",
        category: t("expenses.income.other"),
        comment: e.comment?.trim() || "",
        method: e.method,
        amount: e.amount,
        at: e.createdAt ?? e.date,
        expense: e,
      }))
    const tuitionRows: LedgerRow[] = payments
      .filter((p) => periodMonthOf(p) === month && paymentPaidAmount(p) > 0)
      .map((p) => {
        const student = studentById.get(p.studentId)
        const studentName = student?.name?.trim() || ""
        const storedComment = p.notes?.trim() || ""
        return {
          id: `pay-${p.id}`,
          kind: "income" as const,
          name: p.createdByName?.trim() || "—",
          category: t("expenses.income.tuition"),
          comment:
            storedComment ||
            (studentName ? t("expenses.tuitionComment", { name: studentName }) : ""),
          method: p.method ?? null,
          amount: paymentPaidAmount(p),
          at: p.paidDate ?? p.dueDate,
          payment: p,
        }
      })
    return [...expenseRows, ...miscIncomeRows, ...tuitionRows]
  }, [expenses, payments, month, studentById, t, categoryLabel])

  const tableMonthTotals = useMemo(() => {
    let income = 0
    let expense = 0
    for (const row of ledgerRows) {
      if (row.kind === "income") income += row.amount
      else expense += row.amount
    }
    return { income, expense }
  }, [ledgerRows])

  const filtered = useMemo(() => {
    const rows = ledgerRows.filter((row) => {
      if (methodFilter !== "all" && row.method !== methodFilter) return false
      if (categoryFilter !== "all") {
        if (row.kind !== "expense" || row.expense?.categoryId !== categoryFilter) return false
      }
      return true
    })
    const dir = sortDir === "asc" ? 1 : -1
    return [...rows].sort((a, b) => {
      if (sortKey === "amount") return (a.amount - b.amount) * dir
      return a.at.localeCompare(b.at) * dir
    })
  }, [ledgerRows, methodFilter, categoryFilter, sortKey, sortDir])

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const safePage = Math.min(page, pageCount)
  const pageRows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize)
  const from = filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1
  const to = Math.min(safePage * pageSize, filtered.length)

  useEffect(() => {
    const el = tableViewportRef.current
    if (!el || typeof ResizeObserver === "undefined") return
    const measure = () => {
      const headerEl = el.querySelector("thead")
      const rowEl = el.querySelector("tbody tr[data-ledger-row]")
      const headerH = headerEl?.getBoundingClientRect().height || TABLE_HEADER_H
      const measuredRowH = rowEl?.getBoundingClientRect().height
      const rowH =
        measuredRowH && measuredRowH > 0 && measuredRowH < 80
          ? measuredRowH
          : TABLE_ROW_H
      const available = Math.max(0, el.clientHeight - headerH)
      const next = Math.max(
        TABLE_PAGE_SIZE_MIN,
        Math.floor(available / Math.max(rowH, 1)),
      )
      setPageSize((prev) => (prev === next ? prev : next))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [loading, filtered.length])

  useEffect(() => {
    setPage((p) => Math.min(p, Math.max(1, Math.ceil(filtered.length / pageSize) || 1)))
  }, [pageSize, filtered.length])

  function resetIncomeForm() {
    setIncomeCategory("tuition")
    setIncomeStudentId("")
    setEntryDate(orgTodayDateString())
    setIncomeAmount(0)
    setIncomeMethod("cash")
    setIncomeComment("")
  }

  async function handleCreateIncome() {
    if (!Number.isFinite(incomeAmount) || incomeAmount <= 0) {
      toast({ title: t("finance.toast.enterAmount"), variant: "destructive" })
      return
    }

    if (incomeCategory === "other") {
      if (!canSaveOtherIncome) return
      if (!incomeComment.trim()) {
        toast({ title: t("expenses.incomeCommentRequired"), variant: "destructive" })
        return
      }
      const categoryId =
        categories.find((c) => c.key === "other")?.id ?? categories[0]?.id ?? formCategoryId
      if (!categoryId) {
        toast({ title: t("expenses.formInvalid"), variant: "destructive" })
        return
      }
      setIncomeSaving(true)
      try {
        await expensesApi.create({
          amount: Math.round(incomeAmount),
          categoryId,
          date: entryDate || undefined,
          method: incomeMethod,
          comment: incomeComment.trim(),
          kind: "income",
        })
        toast({ title: t("finance.toast.recorded") })
        resetIncomeForm()
        if (incomeMonth !== month) {
          invalidateExpensesMonth(incomeMonth)
          setOverviewEpoch((n) => n + 1)
          setMonth(incomeMonth)
        } else {
          await refreshAfterExpenseWrite(incomeMonth, month, kpiMonth, kpiPrevMonth)
        }
      } catch (err) {
        toast({
          title: t("finance.toast.recordFailed"),
          description: err instanceof Error ? err.message : undefined,
          variant: "destructive",
        })
      } finally {
        setIncomeSaving(false)
      }
      return
    }

    if (!canSaveTuitionIncome) return
    const student = studentById.get(incomeStudentId)
    if (!student?.groupId) {
      toast({ title: t("expenses.incomeStudentPh"), variant: "destructive" })
      return
    }
    const group = groupById.get(student.groupId)
    const expected = groupMonthlyFee(group) || incomeAmount
    const existing = findPaymentForMonth(payments, student.id, incomeMonth)
    const remaining = paymentRemaining(existing, expected)
    if (existing && remaining <= 0) {
      toast({ title: t("expenses.incomeAlreadyPaid"), variant: "destructive" })
      return
    }
    const payAmount = Math.min(Math.round(incomeAmount), remaining > 0 ? remaining : Math.round(incomeAmount))
    setIncomeSaving(true)
    try {
      if (existing) {
        await paymentsApi.markPaid(existing.id, payAmount, incomeMethod, entryDate)
      } else {
        await paymentsApi.create({
          studentId: student.id,
          groupId: student.groupId,
          amount: expected,
          paidAmount: payAmount,
          periodMonth: incomeMonth,
          periodLabel: formatPeriodLabel(incomeMonth, locale),
          dueDate: dueDateForPeriodMonth(incomeMonth),
          paidDate: entryDate,
          method: incomeMethod,
        })
      }
      toast({ title: t("finance.toast.recorded") })
      resetIncomeForm()
      if (incomeMonth !== month) {
        invalidateFinancePayments()
        setOverviewEpoch((n) => n + 1)
        setMonth(incomeMonth)
      } else {
        await refreshAfterPaymentWrite()
      }
    } catch (err) {
      toast({
        title: t("finance.toast.recordFailed"),
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      })
    } finally {
      setIncomeSaving(false)
    }
  }

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"))
    } else {
      setSortKey(key)
      setSortDir("desc")
    }
    setPage(1)
  }

  function handleExportExcel() {
    if (filtered.length === 0) {
      toast({ title: t("expenses.exportEmpty"), variant: "destructive" })
      return
    }
    downloadExcel({
      filename: `finance-${month}`,
      sheetName: t("expenses.exportSheet"),
      columns: [
        {
          key: "kind",
          header: t("expenses.col.type"),
          value: (row) =>
            row.kind === "income" ? t("expenses.kind.income") : t("expenses.kind.expense"),
        },
        {
          key: "name",
          header: t("expenses.col.employee"),
          value: (row) => row.name,
        },
        {
          key: "method",
          header: t("expenses.methodLabel"),
          value: (row) => (row.method ? methodLabel(row.method) : ""),
        },
        {
          key: "amount",
          header: t("expenses.col.amount"),
          value: (row) => row.amount,
        },
        {
          key: "category",
          header: t("expenses.col.department"),
          value: (row) => row.category,
        },
        {
          key: "comment",
          header: t("expenses.col.comment"),
          value: (row) => row.comment,
        },
        {
          key: "submitted",
          header: t("expenses.col.submitted"),
          value: (row) => formatDateTime(row.at),
        },
      ],
      rows: filtered,
    })
    toast({ title: t("expenses.exportDone") })
  }

  useEffect(() => {
    if (!incomeStudentId) return
    const student = studentById.get(incomeStudentId)
    if (!student?.groupId) return
    const group = groupById.get(student.groupId)
    const expected = groupMonthlyFee(group)
    const existing = findPaymentForMonth(payments, student.id, incomeMonth)
    const remaining = Math.max(0, expected - paymentPaidAmount(existing))
    setIncomeAmount(remaining > 0 ? remaining : expected || 0)
  }, [incomeStudentId, incomeMonth, studentById, groupById, payments])

  useEffect(() => {
    const canAnyIncome = canSaveTuitionIncome || canSaveOtherIncome
    if (!canAnyIncome && entryKind === "income") setEntryKind("expense")
    if (incomeCategory === "other" && !canSaveOtherIncome && canSaveTuitionIncome) {
      setIncomeCategory("tuition")
    }
    if (incomeCategory === "tuition" && !canSaveTuitionIncome && canSaveOtherIncome) {
      setIncomeCategory("other")
    }
  }, [
    canSaveTuitionIncome,
    canSaveOtherIncome,
    entryKind,
    incomeCategory,
  ])

  useEffect(() => {
    setPage(1)
  }, [methodFilter, categoryFilter, month])

  function resetForm() {
    setFormAmount(0)
    setFormMethod("cash")
    setFormComment("")
    setFormCategoryId(categories[0]?.id ?? "")
    setEntryDate(orgTodayDateString())
  }

  async function handleCreate() {
    if (!Number.isFinite(formAmount) || formAmount <= 0 || !formCategoryId) {
      toast({ title: t("expenses.formInvalid"), variant: "destructive" })
      return
    }
    setSaving(true)
    try {
      await expensesApi.create({
        amount: Math.round(formAmount),
        categoryId: formCategoryId,
        date: entryDate || undefined,
        method: formMethod,
        comment: formComment.trim() || undefined,
        kind: "expense",
      })
      toast({ title: t("expenses.toastCreated") })
      const targetMonth = (entryDate || "").slice(0, 7) || month
      resetForm()
      if (targetMonth !== month) {
        invalidateExpensesMonth(targetMonth)
        setOverviewEpoch((n) => n + 1)
        setMonth(targetMonth)
      } else {
        await refreshAfterExpenseWrite(targetMonth, month, kpiMonth, kpiPrevMonth)
      }
    } catch {
      toast({ title: t("expenses.errorSave"), variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  const incomeSaveEnabled =
    incomeCategory === "tuition"
      ? canSaveTuitionIncome && Boolean(incomeStudentId) && incomeAmount > 0
      : canSaveOtherIncome && incomeAmount > 0 && Boolean(incomeComment.trim())

  return (
    <div
      className="flex h-full min-h-0 flex-col gap-3 overflow-hidden font-sans"
      style={{ background: BG }}
    >
      {/* KPI row — Soft UI metric cards */}
      <div className="grid shrink-0 grid-cols-1 gap-3 sm:grid-cols-3">
        {!kpiReady
          ? Array.from({ length: 3 }).map((_, i) => <KpiSkeleton key={i} />)
          : kpiItems.map((item) => {
              const deltaUp = item.delta > 0
              const deltaDown = item.delta < 0
              const deltaPrefix = deltaUp ? "+" : deltaDown ? "−" : ""
              return (
                <AdminStatCard
                  key={item.key}
                  icon={item.icon}
                  label={item.label}
                  value={item.value}
                  badge={t("expenses.thisMonth")}
                  iconClassName={item.iconClass}
                  gradient={item.gradient}
                  footer={`${deltaPrefix}${Math.abs(item.delta)}% ${t("expenses.stat.vsPrev")}${
                    item.detail ? ` · ${item.detail}` : ""
                  }`}
                  footerClassName="text-[#16A34A]"
                />
              )
            })}
      </div>

      {/* Middle: Overview | Entry */}
      <div className="grid shrink-0 gap-3 xl:grid-cols-[minmax(0,1fr)_300px]">
        <FinanceOverviewPanel refreshEpoch={overviewEpoch} />

        <div className={cn(card, "flex flex-col")}>
          <div className="border-b border-[#EEF2F6] px-4 py-2.5">
            <h3 className="text-sm font-semibold text-slate-900">{t("expenses.entryTitle")}</h3>
          </div>
          <div className="flex flex-1 flex-col gap-2 px-3 py-2.5">
            <div
              className={cn(
                "relative grid h-7 w-full grid-cols-2 rounded-md p-0.5 transition-colors duration-300 ease-out motion-reduce:transition-none",
                entryKind === "income" ? "bg-emerald-50" : "bg-rose-50",
              )}
              role="group"
              aria-label={t("expenses.entryType")}
            >
              <span
                aria-hidden
                className={cn(
                  "pointer-events-none absolute inset-y-0.5 left-0.5 w-[calc(50%-2px)] rounded shadow-sm transition-[transform,background-color] duration-300 ease-out motion-reduce:transition-none",
                  entryKind === "income" ? "translate-x-full bg-emerald-500" : "translate-x-0 bg-rose-500",
                )}
              />
              {(
                [
                  { kind: "expense" as const, enabled: canCreate },
                  {
                    kind: "income" as const,
                    enabled: canSaveTuitionIncome || canSaveOtherIncome,
                  },
                ] as const
              ).map(({ kind, enabled }) => {
                const active = entryKind === kind
                return (
                  <button
                    key={kind}
                    type="button"
                    aria-pressed={active}
                    disabled={!enabled}
                    onClick={() => setEntryKind(kind)}
                    className={cn(
                      "relative z-10 h-6 cursor-pointer rounded text-[11px] font-semibold tracking-wide transition-colors duration-300 ease-out motion-reduce:transition-none",
                      active ? "text-white" : "text-slate-500 hover:text-slate-800",
                      !enabled && "cursor-not-allowed opacity-40 hover:text-slate-500",
                    )}
                  >
                    <span className="tabular-nums" aria-hidden>
                      {kind === "income" ? "+" : "−"}
                    </span>{" "}
                    {t(`expenses.kind.${kind}`)}
                  </button>
                )
              })}
            </div>

            <div className="relative grid min-h-0 flex-1">
              <div
                className={cn(
                  "col-start-1 row-start-1 flex flex-col gap-2 transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none",
                  entryKind === "income"
                    ? "z-10 translate-y-0 opacity-100"
                    : "pointer-events-none z-0 translate-y-1 opacity-0",
                )}
                aria-hidden={entryKind !== "income"}
              >
                <div className="grid grid-cols-2 items-start gap-x-2 gap-y-2">
                  <div className="grid min-w-0 gap-1">
                    <span className="flex h-3.5 items-center text-[10px] leading-none text-slate-500">
                      {t("expenses.incomeCategory")}
                    </span>
                    <Select
                      value={incomeCategory}
                      onValueChange={(v) => setIncomeCategory(v as IncomeCategory)}
                      disabled={!canSaveTuitionIncome && !canSaveOtherIncome}
                    >
                      <SelectTrigger
                        size="sm"
                        className="h-8 min-h-8 w-full min-w-0 rounded-md border-[#E8ECF1] py-0 text-xs shadow-none"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {canSaveTuitionIncome ? (
                          <SelectItem value="tuition">{t("expenses.income.tuition")}</SelectItem>
                        ) : null}
                        {canSaveOtherIncome ? (
                          <SelectItem value="other">{t("expenses.income.other")}</SelectItem>
                        ) : null}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid min-w-0 gap-1">
                    <span className="flex h-3.5 items-center text-[10px] leading-none text-slate-500">
                      {t("expenses.date")}
                    </span>
                    <AppDatePicker
                      id="finance-income-date"
                      variant="field"
                      size="sm"
                      value={entryDate}
                      onChange={setEntryDate}
                      isDisabled={!canSaveTuitionIncome && !canSaveOtherIncome}
                      aria-label={t("expenses.date")}
                    />
                  </div>
                  <div className="grid min-w-0 gap-1">
                    <span className="flex h-3.5 items-center text-[10px] leading-none text-slate-500">
                      {t("expenses.amount")}
                    </span>
                    <Input
                      value={formatThousands(incomeAmount)}
                      onChange={(e) => setIncomeAmount(parseDigits(e.target.value))}
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder={t("expenses.amountPh")}
                      className="h-8 min-h-8 w-full min-w-0 rounded-md border-[#E8ECF1] py-0 text-xs tabular-nums shadow-none"
                      disabled={!canSaveTuitionIncome && !canSaveOtherIncome}
                    />
                  </div>
                  <div className="grid min-w-0 gap-1">
                    <span className="flex h-3.5 items-center text-[10px] leading-none text-slate-500">
                      {t("expenses.methodLabel")}
                    </span>
                    <Select
                      value={incomeMethod}
                      onValueChange={(v) => setIncomeMethod(v as PaymentMethod)}
                      disabled={!canSaveTuitionIncome && !canSaveOtherIncome}
                    >
                      <SelectTrigger
                        size="sm"
                        className="h-8 min-h-8 w-full min-w-0 rounded-md border-[#E8ECF1] py-0 text-xs shadow-none"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="cash">{t("expenses.method.cash")}</SelectItem>
                        <SelectItem value="card">{t("expenses.method.card")}</SelectItem>
                        <SelectItem value="transfer">{t("expenses.method.transfer")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {incomeCategory === "tuition" ? (
                    <div className="col-span-2 grid min-w-0 gap-1">
                      <span className="flex h-3.5 items-center text-[10px] leading-none text-slate-500">
                        {t("expenses.incomeStudent")}
                      </span>
                      <StudentCombobox
                        id="finance-income-student"
                        label={t("expenses.incomeStudent")}
                        students={billableStudents}
                        groupNameById={groupNameById}
                        value={incomeStudentId}
                        onChange={setIncomeStudentId}
                        disabled={!canSaveTuitionIncome}
                        size="sm"
                        hideLabel
                        placeholder={t("expenses.incomeStudentPh")}
                      />
                    </div>
                  ) : (
                    <div className="col-span-2 grid min-w-0 gap-1">
                      <span className="flex h-3.5 items-center text-[10px] leading-none text-slate-500">
                        {t("expenses.comment")} *
                      </span>
                      <Input
                        value={incomeComment}
                        onChange={(e) => setIncomeComment(e.target.value)}
                        className="h-8 min-h-8 w-full min-w-0 rounded-md border-[#E8ECF1] py-0 text-xs shadow-none"
                        placeholder={t("expenses.incomeCommentRequiredPh")}
                        disabled={!canSaveOtherIncome}
                        required
                      />
                    </div>
                  )}
                </div>
                <div className="mt-auto grid grid-cols-2 gap-2 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    className="h-8 w-full cursor-pointer rounded-md border-[#E8ECF1] text-xs font-medium"
                    onClick={resetIncomeForm}
                    disabled={incomeSaving}
                  >
                    {t("expenses.incomeClear")}
                  </Button>
                  <Button
                    type="button"
                    className="h-8 w-full cursor-pointer rounded-md text-xs font-medium text-white hover:bg-emerald-600"
                    style={{ backgroundColor: GREEN }}
                    onClick={() => void handleCreateIncome()}
                    disabled={!incomeSaveEnabled || incomeSaving}
                  >
                    {t("expenses.incomeSave")}
                  </Button>
                </div>
              </div>

              <div
                className={cn(
                  "col-start-1 row-start-1 flex flex-col gap-2 transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none",
                  entryKind === "expense"
                    ? "z-10 translate-y-0 opacity-100"
                    : "pointer-events-none z-0 translate-y-1 opacity-0",
                )}
                aria-hidden={entryKind !== "expense"}
              >
                <div className="grid grid-cols-2 items-start gap-x-2 gap-y-2">
                  <div className="grid min-w-0 gap-1">
                    <span className="flex h-3.5 items-center text-[10px] leading-none text-slate-500">
                      {t("expenses.category")}
                    </span>
                    <div className="flex min-w-0 items-center gap-1">
                      <Select
                        value={formCategoryId || undefined}
                        onValueChange={setFormCategoryId}
                        disabled={!canCreate}
                      >
                        <SelectTrigger
                          size="sm"
                          className="h-8 min-h-8 w-full min-w-0 flex-1 rounded-md border-[#E8ECF1] py-0 text-xs shadow-none"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {categories.map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {expenseCategoryLabel(c, t)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {canManageCategories ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={t("expenses.categoryManage")}
                          className="h-8 w-8 shrink-0 rounded-md border-0 bg-transparent text-slate-500 shadow-none transition hover:bg-slate-100 hover:text-slate-700"
                          onClick={() => setCategoriesOpen(true)}
                        >
                          <Settings className="h-4 w-4" />
                        </Button>
                      ) : null}
                    </div>
                  </div>
                  <div className="grid min-w-0 gap-1">
                    <span className="flex h-3.5 items-center text-[10px] leading-none text-slate-500">
                      {t("expenses.date")}
                    </span>
                    <AppDatePicker
                      id="finance-expense-date"
                      variant="field"
                      size="sm"
                      value={entryDate}
                      onChange={setEntryDate}
                      isDisabled={!canCreate}
                      aria-label={t("expenses.date")}
                    />
                  </div>
                  <div className="grid min-w-0 gap-1">
                    <span className="flex h-3.5 items-center text-[10px] leading-none text-slate-500">
                      {t("expenses.amount")}
                    </span>
                    <Input
                      value={formatThousands(formAmount)}
                      onChange={(e) => setFormAmount(parseDigits(e.target.value))}
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder={t("expenses.amountPh")}
                      className="h-8 min-h-8 w-full min-w-0 rounded-md border-[#E8ECF1] py-0 text-xs tabular-nums shadow-none"
                      disabled={!canCreate}
                    />
                  </div>
                  <div className="grid min-w-0 gap-1">
                    <span className="flex h-3.5 items-center text-[10px] leading-none text-slate-500">
                      {t("expenses.methodLabel")}
                    </span>
                    <Select
                      value={formMethod}
                      onValueChange={(v) => setFormMethod(v as PaymentMethod)}
                      disabled={!canCreate}
                    >
                      <SelectTrigger
                        size="sm"
                        className="h-8 min-h-8 w-full min-w-0 rounded-md border-[#E8ECF1] py-0 text-xs shadow-none"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="cash">{t("expenses.method.cash")}</SelectItem>
                        <SelectItem value="card">{t("expenses.method.card")}</SelectItem>
                        <SelectItem value="transfer">{t("expenses.method.transfer")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="col-span-2 grid min-w-0 gap-1">
                    <span className="flex h-3.5 items-center text-[10px] leading-none text-slate-500">
                      {t("expenses.comment")}
                    </span>
                    <Input
                      value={formComment}
                      onChange={(e) => setFormComment(e.target.value)}
                      className="h-8 min-h-8 w-full min-w-0 rounded-md border-[#E8ECF1] py-0 text-xs shadow-none"
                      disabled={!canCreate}
                    />
                  </div>
                </div>
                <div className="mt-auto grid grid-cols-2 gap-2 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    className="h-8 w-full cursor-pointer rounded-md border-[#E8ECF1] text-xs font-medium"
                    onClick={resetForm}
                    disabled={!canCreate || saving}
                  >
                    {t("expenses.reject")}
                  </Button>
                  <Button
                    type="button"
                    className="h-8 w-full cursor-pointer rounded-md text-xs font-medium text-white hover:bg-rose-600"
                    style={{ backgroundColor: RED }}
                    onClick={() => void handleCreate()}
                    disabled={!canCreate || saving}
                  >
                    {t("expenses.approve")}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom: Table */}
      <div className="min-h-0 flex-1 overflow-hidden">
        <div className={cn(card, "flex h-full min-h-0 flex-col overflow-hidden")}>
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#EEF2F6] px-4 py-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
              <h3 className="text-sm font-semibold text-slate-900">{t("expenses.tablePending")}</h3>
              <MonthPicker value={month} onChange={setMonth} showArrows className="h-8" />
              {loading ? (
                <Skeleton className="h-4 w-44 rounded" />
              ) : (
                <p className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs tabular-nums">
                  <span className="inline-flex items-baseline gap-1">
                    <span className="font-medium text-slate-400">{t("expenses.stat.income")}</span>
                    <span className="font-semibold text-emerald-600">
                      +{formatMoney(tableMonthTotals.income)}
                    </span>
                  </span>
                  <span className="text-slate-200" aria-hidden>
                    |
                  </span>
                  <span className="inline-flex items-baseline gap-1">
                    <span className="font-medium text-slate-400">{t("expenses.stat.expense")}</span>
                    <span className="font-semibold text-rose-600">
                      −{formatMoney(tableMonthTotals.expense)}
                    </span>
                  </span>
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={methodFilter} onValueChange={setMethodFilter}>
                <SelectTrigger
                  size="sm"
                  className="h-8 w-[10.5rem] min-w-[10.5rem] rounded-lg border-[#E8ECF1] text-xs"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("expenses.allTypes")}</SelectItem>
                  <SelectItem value="cash">{t("expenses.method.cash")}</SelectItem>
                  <SelectItem value="card">{t("expenses.method.card")}</SelectItem>
                  <SelectItem value="transfer">{t("expenses.method.transfer")}</SelectItem>
                </SelectContent>
              </Select>
              <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                <SelectTrigger
                  size="sm"
                  className="h-8 w-[13rem] min-w-[13rem] rounded-lg border-[#E8ECF1] text-xs"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("expenses.allDepartments")}</SelectItem>
                  {categories.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {expenseCategoryLabel(c, t)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="outline"
                className="h-8 cursor-pointer gap-1.5 rounded-lg border-[#E8ECF1] px-2.5 text-xs font-medium text-slate-600"
                onClick={handleExportExcel}
              >
                <Download className="size-3.5" />
                {t("expenses.exportExcel")}
              </Button>
            </div>
          </div>

          <div ref={tableViewportRef} className="min-h-0 flex-1 overflow-x-auto overflow-y-hidden">
            {loading ? (
              <div className="space-y-2 p-4">
                {Array.from({ length: Math.min(pageSize, 8) }).map((_, i) => (
                  <Skeleton key={i} className="h-9 w-full rounded-lg" />
                ))}
              </div>
            ) : (
              <table className="w-full min-w-[980px] caption-bottom text-sm">
                <TableHeader className="bg-white [&_tr]:border-b">
                  <TableRow className="border-[#EEF2F6] hover:bg-transparent">
                    {(
                      [
                        { label: t("expenses.col.requestId") },
                        { label: t("expenses.col.employee") },
                        { label: t("expenses.col.type") },
                        { key: "amount" as const, label: t("expenses.col.amount"), align: "right" },
                        { label: t("expenses.col.department") },
                        { label: t("expenses.col.comment") },
                        { key: "submitted" as const, label: t("expenses.col.submitted") },
                      ] as Array<{ key?: SortKey; label: string; align?: "right" }>
                    ).map((col) => {
                      const sortable = Boolean(col.key)
                      const active = col.key != null && sortKey === col.key
                      const Icon = active
                        ? sortDir === "asc"
                          ? ArrowUp
                          : ArrowDown
                        : ArrowUpDown
                      return (
                        <TableHead
                          key={col.label}
                          className={cn(
                            "h-8 bg-white px-3 text-[10px] font-medium uppercase tracking-wide text-slate-400",
                            col.align === "right" && "text-right",
                          )}
                        >
                          {sortable && col.key ? (
                            <button
                              type="button"
                              onClick={() => toggleSort(col.key!)}
                              className={cn(
                                "inline-flex cursor-pointer items-center gap-1 transition-colors hover:text-slate-700",
                                col.align === "right" && "w-full justify-end",
                                active && "text-slate-700",
                              )}
                            >
                              {col.label}
                              <Icon
                                className={cn(
                                  "size-3 shrink-0",
                                  active ? "text-slate-600" : "text-slate-300",
                                )}
                              />
                            </button>
                          ) : (
                            col.label
                          )}
                        </TableHead>
                      )
                    })}
                    <TableHead className="h-8 w-12 bg-white px-3 text-right text-[10px] font-medium uppercase tracking-wide text-slate-400">
                      {t("expenses.col.actions")}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pageRows.length === 0 ? (
                    <TableRow className="border-[#EEF2F6] hover:bg-transparent">
                      <TableCell colSpan={8} className="px-3 py-8 text-center text-xs text-slate-400">
                        {t("expenses.empty")}
                      </TableCell>
                    </TableRow>
                  ) : (
                    pageRows.map((row) => {
                      const isIncome = row.kind === "income"
                      return (
                        <TableRow
                          key={row.id}
                          data-ledger-row=""
                          className={cn(
                            "border-[#EEF2F6] hover:bg-slate-50/80",
                            isIncome
                              ? "border-l-4 border-l-emerald-500"
                              : "border-l-4 border-l-rose-500",
                          )}
                        >
                          <TableCell className="px-3 py-1.5">
                            <span
                              className={cn(
                                "text-xs font-semibold",
                                isIncome ? "text-emerald-600" : "text-rose-600",
                              )}
                            >
                              {shortLedgerId(
                                row.payment?.id ?? row.expense?.id ?? row.id,
                              )}
                            </span>
                          </TableCell>
                          <TableCell className="px-3 py-1.5">
                            <div className="flex items-center gap-2">
                              <Avatar className="size-6 border border-slate-100">
                                <AvatarFallback className="bg-slate-100 text-[10px] font-semibold text-slate-600">
                                  {initials(row.name)}
                                </AvatarFallback>
                              </Avatar>
                              <span className="text-xs font-medium text-slate-800">{row.name}</span>
                            </div>
                          </TableCell>
                          <TableCell className="px-3 py-1.5">
                            {row.method ? (
                              <MethodBadge method={row.method} label={methodLabel(row.method)} />
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </TableCell>
                          <TableCell
                            className={cn(
                              "px-3 py-1.5 text-right text-xs font-semibold tabular-nums",
                              isIncome ? "text-emerald-700" : "text-rose-700",
                            )}
                          >
                            {isIncome ? "+" : "−"}
                            {formatMoney(row.amount)}
                          </TableCell>
                          <TableCell className="px-3 py-1.5 text-xs text-slate-600">
                            {row.category}
                          </TableCell>
                          <TableCell className="max-w-[220px] px-3 py-1.5 text-xs text-slate-600">
                            <span className="line-clamp-2" title={row.comment || undefined}>
                              {row.comment || "—"}
                            </span>
                          </TableCell>
                          <TableCell className="px-3 py-1.5 text-xs text-slate-500">
                            {formatDateTime(row.at)}
                          </TableCell>
                          <TableCell className="px-2 py-1.5">
                            <div className="flex items-center justify-end">
                              {(() => {
                                const canEditRow = row.payment
                                  ? canUpdateIncome
                                  : row.expense
                                    ? canUpdate
                                    : false
                                const canDeleteRow = row.payment
                                  ? canDeleteIncome
                                  : row.expense
                                    ? canDelete
                                    : false
                                if (!canEditRow && !canDeleteRow) {
                                  return <span className="text-xs text-slate-300">—</span>
                                }
                                return (
                                  <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        className="size-6 text-slate-400"
                                        aria-label={t("expenses.more")}
                                      >
                                        <MoreHorizontal className="size-3.5" />
                                      </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end" className="w-40">
                                      {canEditRow ? (
                                        <DropdownMenuItem
                                          className="cursor-pointer gap-2 text-xs"
                                          onClick={() => {
                                            if (row.payment) openEditPayment(row.payment)
                                            else if (row.expense) openEditExpense(row.expense)
                                          }}
                                        >
                                          <Pencil className="size-3.5" />
                                          {t("common.edit")}
                                        </DropdownMenuItem>
                                      ) : null}
                                      {canDeleteRow ? (
                                        <DropdownMenuItem
                                          className="cursor-pointer gap-2 text-xs text-rose-600 focus:text-rose-600"
                                          onClick={() => {
                                            if (row.payment) setDeletePaymentId(row.payment.id)
                                            else if (row.expense) setDeleteExpenseId(row.expense.id)
                                          }}
                                        >
                                          <Trash2 className="size-3.5" />
                                          {t("common.delete")}
                                        </DropdownMenuItem>
                                      ) : null}
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                )
                              })()}
                            </div>
                          </TableCell>
                        </TableRow>
                      )
                    })
                  )}
                </TableBody>
              </table>
            )}
          </div>

          <div className="flex shrink-0 items-center justify-between border-t border-[#EEF2F6] px-4 py-1.5">
            <p className="text-xs text-slate-500">
              {t("expenses.showing", { from, to, total: filtered.length })}
            </p>
            <div className="flex items-center gap-1">
              {Array.from({ length: Math.min(pageCount, 7) }).map((_, idx) => {
                const p = idx + 1
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPage(p)}
                    className={cn(
                      "inline-flex size-7 items-center justify-center rounded-md text-[11px] font-medium",
                      p === safePage
                        ? "bg-emerald-600 text-white"
                        : "cursor-pointer text-slate-600 hover:bg-slate-100",
                    )}
                  >
                    {p}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      </div>

      <Dialog
        open={categoriesOpen}
        onOpenChange={(open) => {
          setCategoriesOpen(open)
          if (!open) {
            setEditingCategoryId(null)
            setEditingCategoryName("")
            setNewCategoryName("")
          }
        }}
      >
        <DialogContent className="max-w-md gap-0 overflow-hidden rounded-2xl border-[#E8ECF1] p-0 sm:max-w-md">
          <DialogHeader className="border-b border-[#EEF2F6] px-5 py-4 text-left">
            <DialogTitle className="text-base font-semibold text-slate-900">
              {t("expenses.categoryManage")}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              {t("expenses.categoryManageHint")}
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-[min(52vh,420px)] space-y-1 overflow-auto px-3 py-3">
            {categories.length === 0 ? (
              <p className="px-2 py-8 text-center text-xs text-slate-400">
                {t("expenses.categoryEmpty")}
              </p>
            ) : (
              categories.map((cat) => {
                const editing = editingCategoryId === cat.id
                return (
                  <div
                    key={cat.id}
                    className="flex items-center gap-2 rounded-xl border border-[#EEF2F6] bg-white px-2.5 py-2"
                  >
                    {editing ? (
                      <Input
                        value={editingCategoryName}
                        onChange={(e) => setEditingCategoryName(e.target.value)}
                        className="h-8 flex-1 rounded-lg border-[#E8ECF1] text-xs"
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === "Enter") void handleUpdateCategory(cat.id)
                          if (e.key === "Escape") {
                            setEditingCategoryId(null)
                            setEditingCategoryName("")
                          }
                        }}
                        disabled={categorySaving}
                      />
                    ) : (
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-slate-800">
                          {expenseCategoryLabel(cat, t)}
                        </p>
                        {cat.isDefault ? (
                          <p className="text-[10px] text-slate-400">
                            {t("expenses.categoryDefault")}
                          </p>
                        ) : null}
                      </div>
                    )}
                    <div className="flex shrink-0 items-center gap-0.5">
                      {editing ? (
                        <Button
                          type="button"
                          size="sm"
                          className="h-8 rounded-lg px-2.5 text-xs text-white hover:bg-emerald-700"
                          style={{ backgroundColor: GREEN_DARK }}
                          disabled={categorySaving || !canUpdate}
                          onClick={() => void handleUpdateCategory(cat.id)}
                        >
                          {t("common.save")}
                        </Button>
                      ) : canUpdate ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-8 text-slate-400"
                          aria-label={t("common.edit")}
                          onClick={() => {
                            setEditingCategoryId(cat.id)
                            setEditingCategoryName(cat.name)
                          }}
                        >
                          <Pencil className="size-3.5" />
                        </Button>
                      ) : null}
                      {canDelete ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-8 text-slate-400 hover:text-rose-600"
                          aria-label={t("common.delete")}
                          disabled={categorySaving || categories.length <= 1}
                          onClick={() => setDeleteCategoryId(cat.id)}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      ) : null}
                    </div>
                  </div>
                )
              })
            )}
          </div>

          {canCreate ? (
            <DialogFooter className="border-t border-[#EEF2F6] px-4 py-3 sm:justify-stretch">
              <div className="flex w-full items-center gap-2">
                <Input
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  className="h-9 flex-1 rounded-lg border-[#E8ECF1] text-sm"
                  placeholder={t("expenses.categoryNamePh")}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleCreateCategory()
                  }}
                  disabled={categorySaving}
                />
                <Button
                  type="button"
                  className="h-9 shrink-0 rounded-xl px-3 text-sm text-white hover:bg-emerald-700"
                  style={{ backgroundColor: GREEN_DARK }}
                  disabled={categorySaving || !newCategoryName.trim()}
                  onClick={() => void handleCreateCategory()}
                >
                  <Plus className="mr-1 size-3.5" />
                  {t("common.add")}
                </Button>
              </div>
            </DialogFooter>
          ) : null}
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(deleteCategoryId)}
        onOpenChange={(open) => {
          if (!open) setDeleteCategoryId(null)
        }}
      >
        <AlertDialogContent className="rounded-2xl border-[#E8ECF1]">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("expenses.categoryDeleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("expenses.categoryDeleteHint", {
                name: deleteTarget ? expenseCategoryLabel(deleteTarget, t) : "",
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={categorySaving}>
              {t("common.cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-rose-600 text-white hover:bg-rose-700"
              disabled={categorySaving}
              onClick={(e) => {
                e.preventDefault()
                void handleDeleteCategory()
              }}
            >
              {t("common.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog
        open={Boolean(editingExpense) || Boolean(editingPayment)}
        onOpenChange={(open) => {
          if (!open) closeEditExpense()
        }}
      >
        <DialogContent className="max-w-md gap-0 overflow-hidden rounded-2xl border-[#E8ECF1] p-0 sm:max-w-md">
          <DialogHeader className="border-b border-[#EEF2F6] px-5 py-4 text-left">
            <DialogTitle className="text-base font-semibold text-slate-900">
              {editingPayment || editingExpense?.kind === "income"
                ? t("expenses.editIncomeTitle")
                : t("expenses.editTitle")}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              {editingPayment || editingExpense?.kind === "income"
                ? t("expenses.editIncomeHint")
                : t("expenses.editHint")}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 px-5 py-4">
            <div className="space-y-1.5">
              <Label className="text-[11px] text-slate-500">{t("expenses.amount")}</Label>
              <Input
                value={formatThousands(editAmount)}
                onChange={(e) => setEditAmount(parseDigits(e.target.value))}
                inputMode="numeric"
                autoComplete="off"
                placeholder={t("expenses.amountPh")}
                className="h-9 rounded-lg border-[#E8ECF1] text-sm tabular-nums"
                disabled={rowSaving}
              />
            </div>
            {editingExpense && editingExpense.kind !== "income" ? (
              <div className="space-y-1.5">
                <Label className="text-[11px] text-slate-500">{t("expenses.category")}</Label>
                <Select
                  value={editCategoryId || undefined}
                  onValueChange={setEditCategoryId}
                  disabled={rowSaving}
                >
                  <SelectTrigger className="h-9 rounded-lg border-[#E8ECF1] text-sm">
                    <SelectValue placeholder={t("expenses.category")} />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {expenseCategoryLabel(c, t)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            <div className="space-y-1.5">
              <Label className="text-[11px] text-slate-500">{t("expenses.methodLabel")}</Label>
              <Select
                value={editMethod}
                onValueChange={(v) => setEditMethod(v as PaymentMethod)}
                disabled={rowSaving}
              >
                <SelectTrigger className="h-9 rounded-lg border-[#E8ECF1] text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">{t("expenses.method.cash")}</SelectItem>
                  <SelectItem value="card">{t("expenses.method.card")}</SelectItem>
                  <SelectItem value="transfer">{t("expenses.method.transfer")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-[11px] text-slate-500">{t("expenses.date")}</Label>
              <AppDatePicker
                id="finance-edit-date"
                variant="field"
                size="sm"
                value={editDate}
                onChange={setEditDate}
                isDisabled={rowSaving}
                aria-label={t("expenses.date")}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-[11px] text-slate-500">{t("expenses.comment")}</Label>
              <Input
                value={editComment}
                onChange={(e) => setEditComment(e.target.value)}
                className="h-9 rounded-lg border-[#E8ECF1] text-sm"
                placeholder={t("expenses.commentPh")}
                disabled={rowSaving}
              />
            </div>
          </div>
          <DialogFooter className="border-t border-[#EEF2F6] px-4 py-3 sm:justify-end">
            <Button
              type="button"
              variant="outline"
              className="h-9 rounded-xl border-[#E8ECF1]"
              onClick={closeEditExpense}
              disabled={rowSaving}
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              className="h-9 rounded-xl text-white hover:bg-emerald-700"
              style={{ backgroundColor: GREEN_DARK }}
              onClick={() =>
                void (editingPayment ? handleUpdatePaymentIncome() : handleUpdateExpense())
              }
              disabled={rowSaving}
            >
              {t("common.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(deleteExpenseId)}
        onOpenChange={(open) => {
          if (!open) setDeleteExpenseId(null)
        }}
      >
        <AlertDialogContent className="rounded-2xl border-[#E8ECF1]">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {deleteExpenseTarget?.kind === "income"
                ? t("expenses.deleteIncomeTitle")
                : t("expenses.deleteTitle")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deleteExpenseTarget?.kind === "income"
                ? t("expenses.deleteIncomeHint", {
                    name:
                      deleteExpenseTarget.comment?.trim() ||
                      deleteExpenseTarget.createdByName?.trim() ||
                      "—",
                    amount: formatMoney(deleteExpenseTarget.amount),
                  })
                : t("expenses.deleteHint", {
                    category: categoryLabel(
                      deleteExpenseTarget?.categoryId,
                      deleteExpenseTarget?.categoryName,
                    ),
                    amount: deleteExpenseTarget
                      ? formatMoney(deleteExpenseTarget.amount)
                      : "—",
                  })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={rowSaving}>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-rose-600 text-white hover:bg-rose-700"
              disabled={rowSaving}
              onClick={(e) => {
                e.preventDefault()
                void handleDeleteExpense()
              }}
            >
              {t("common.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={Boolean(deletePaymentId)}
        onOpenChange={(open) => {
          if (!open) setDeletePaymentId(null)
        }}
      >
        <AlertDialogContent className="rounded-2xl border-[#E8ECF1]">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("expenses.deleteIncomeTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("expenses.deleteIncomeHint", {
                name:
                  (deletePaymentTarget
                    ? studentById.get(deletePaymentTarget.studentId)?.name
                    : null) ?? "—",
                amount: deletePaymentTarget
                  ? formatMoney(paymentPaidAmount(deletePaymentTarget))
                  : "—",
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={rowSaving}>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-rose-600 text-white hover:bg-rose-700"
              disabled={rowSaving}
              onClick={(e) => {
                e.preventDefault()
                void handleDeletePaymentIncome()
              }}
            >
              {t("common.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

const UZ_MONTHS_SHORT = [
  "yan",
  "fev",
  "mar",
  "apr",
  "may",
  "iyn",
  "iyl",
  "avg",
  "sen",
  "okt",
  "noy",
  "dek",
] as const

function localeTag(locale: string) {
  return locale === "uz" ? "uz-UZ" : locale === "ru" ? "ru-RU" : "en-US"
}

/** Org-calendar days for a YYYY-MM period (through today when current month). */
function overviewDayKeys(periodMonth: string): string[] {
  const current = orgCurrentPeriodMonth()
  const { year: cy, month: cm, day: cd } = orgWallParts()
  const [year, monthNum] = periodMonth.split("-").map(Number)
  const safeYear = year || cy
  const safeMonthNum = monthNum || cm
  const daysInMonth = new Date(Date.UTC(safeYear, safeMonthNum, 0)).getUTCDate()
  const isCurrent = periodMonth === current || (!year && !monthNum)
  const lastDay = isCurrent ? Math.min(cd, daysInMonth) : daysInMonth
  const keys: string[] = []
  for (let d = 1; d <= lastDay; d++) {
    keys.push(
      `${safeYear}-${String(safeMonthNum).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
    )
  }
  return keys
}

function emptyOverviewSeries(
  chartRange: RecentMonthSpan,
  locale: Locale,
  periodMonth: string,
) {
  if (chartRange === 1) {
    const dayKeys = overviewDayKeys(periodMonth)
    const count = Math.min(7, Math.max(1, dayKeys.length))
    const step = Math.max(1, Math.floor((dayKeys.length - 1) / Math.max(1, count - 1)))
    const points: Array<{ label: string; income: number; expense: number; full: string }> = []
    for (let i = 0; i < count; i++) {
      const iso = dayKeys[Math.min(dayKeys.length - 1, i * step)] ?? dayKeys[0]
      if (!iso) continue
      const d = new Date(`${iso}T12:00:00Z`)
      points.push({
        label: chartDayLabel(d, locale),
        income: 0,
        expense: 0,
        full: chartDayFull(d, locale),
      })
    }
    return points
  }

  return recentMonthKeys(chartRange)
    .slice()
    .reverse()
    .map((key) => ({
      label: chartMonthLabel(key, locale),
      income: 0,
      expense: 0,
      full: formatPeriodLabel(key, locale),
    }))
}

function chartDayLabel(date: Date, locale: string) {
  if (locale === "uz") {
    return `${date.getUTCDate()}-${UZ_MONTHS_SHORT[date.getUTCMonth()]}`
  }
  return date.toLocaleDateString(localeTag(locale), {
    month: "short",
    day: "2-digit",
    timeZone: "UTC",
  })
}

function chartDayFull(date: Date, locale: string) {
  if (locale === "uz") {
    return `${date.getUTCDate()}-${UZ_MONTHS_SHORT[date.getUTCMonth()]}, ${date.getUTCFullYear()}`
  }
  return date.toLocaleDateString(localeTag(locale), {
    year: "numeric",
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  })
}

function chartMonthLabel(periodMonth: string, locale: string) {
  const [year, month] = periodMonth.split("-").map(Number)
  if (!year || !month) return periodMonth
  if (locale === "uz") return UZ_MONTHS_SHORT[month - 1]
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(localeTag(locale), {
    month: "short",
    timeZone: "UTC",
  })
}

function formatAxisMoney(value: number, locale: string) {
  if (value === 0) return "0"
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(value % 1_000_000 === 0 ? 0 : 1)}M`
  }
  if (value >= 1000) {
    return `${(value / 1000).toFixed(value % 1000 === 0 ? 0 : 1)}K`
  }
  return new Intl.NumberFormat(localeTag(locale), { maximumFractionDigits: 0 }).format(value)
}
