"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { Building2, Pencil, Plus } from "lucide-react"
import { useBranch } from "@/lib/branch-context"
import { useAuth, isAdminType } from "@/lib/auth-context"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { useToast } from "@/hooks/use-toast"
import { branchesApi, type Branch, type BranchStatsRow } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import { TableSkeleton } from "@/components/admin/skeletons"

type FormState = {
  name: string
  address: string
  phone: string
}

const EMPTY_FORM: FormState = { name: "", address: "", phone: "" }

const EMPTY_STATS: BranchStatsRow = {
  branchId: "",
  students: 0,
  teachers: 0,
  groups: 0,
  profit: 0,
  expense: 0,
}

function MetricSkeleton() {
  return <Skeleton className="ml-auto h-4 w-10" />
}

export default function BranchesManager() {
  const { t, formatMoney } = useI18n()
  const { toast } = useToast()
  const { user } = useAuth()
  const canManage = Boolean(user && isAdminType(user.type))
  const {
    branches,
    activeBranch,
    loading,
    createBranch,
    updateBranch,
  } = useBranch()

  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<Branch | null>(null)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const [statsById, setStatsById] = useState<Record<string, BranchStatsRow>>({})
  const [statsLoading, setStatsLoading] = useState(true)
  const [periodMonth, setPeriodMonth] = useState<string | null>(null)

  const sorted = useMemo(
    () =>
      [...branches].sort((a, b) => {
        if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1
        return a.name.localeCompare(b.name)
      }),
    [branches],
  )

  const loadStats = useCallback(async () => {
    setStatsLoading(true)
    try {
      const res = await branchesApi.stats()
      const map: Record<string, BranchStatsRow> = {}
      for (const row of res.branches) map[row.branchId] = row
      setStatsById(map)
      setPeriodMonth(res.periodMonth)
    } catch {
      setStatsById({})
      toast({
        title: t("branches.statsError"),
        variant: "destructive",
      })
    } finally {
      setStatsLoading(false)
    }
  }, [t, toast])

  useEffect(() => {
    void loadStats()
  }, [loadStats, branches.length])

  const totals = useMemo(() => {
    const base = sorted.reduce(
      (acc, branch) => {
        const row = statsById[branch.id] ?? EMPTY_STATS
        acc.students += row.students
        acc.teachers += row.teachers
        acc.groups += row.groups
        acc.profit += row.profit
        acc.expense += row.expense
        return acc
      },
      { students: 0, teachers: 0, groups: 0, profit: 0, expense: 0 },
    )
    return { ...base, net: base.profit - base.expense }
  }, [sorted, statsById])

  const openCreate = () => {
    setEditing(null)
    setForm(EMPTY_FORM)
    setFormError(null)
    setDialogOpen(true)
  }

  const openEdit = (branch: Branch) => {
    setEditing(branch)
    setForm({
      name: branch.name,
      address: branch.address ?? "",
      phone: branch.phone ?? "",
    })
    setFormError(null)
    setDialogOpen(true)
  }

  const submit = async () => {
    const name = form.name.trim()
    if (!name) {
      setFormError(t("branch.error.nameRequired"))
      return
    }
    setSaving(true)
    setFormError(null)
    try {
      const payload = {
        name,
        address: form.address.trim() || undefined,
        phone: form.phone.trim() || undefined,
      }
      if (editing) {
        await updateBranch(editing.id, payload)
        toast({ title: t("branches.toastUpdated") })
      } else {
        await createBranch(payload)
        toast({ title: t("branches.toastCreated") })
      }
      setDialogOpen(false)
      void loadStats()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t("branch.error.save"))
    } finally {
      setSaving(false)
    }
  }

  if (loading && branches.length === 0) {
    return <TableSkeleton rows={4} />
  }

  const metricClass =
    "font-mono text-sm font-semibold tabular-nums tracking-tight text-foreground"
  const moneyClass = (n: number) =>
    cn(
      metricClass,
      n > 0 && "text-emerald-700",
      n < 0 && "text-rose-700",
      n === 0 && "text-slate-500",
    )
  const expenseClass = cn(metricClass, "text-rose-600")

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">
            <span className="font-semibold tabular-nums text-foreground">{sorted.length}</span>
            <span className="ml-1.5 text-xs">{t("branches.countLabel")}</span>
          </p>
          {periodMonth ? (
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {t("branches.statsMonthHint", { month: periodMonth })}
            </p>
          ) : null}
        </div>
        {canManage ? (
          <Button size="sm" className="h-9" onClick={openCreate}>
            <Plus className="mr-1.5 h-4 w-4" aria-hidden />
            {t("branch.add")}
          </Button>
        ) : null}
      </div>

      {sorted.length === 0 ? (
        <Empty className="border-border bg-muted/20 py-8">
          <EmptyHeader>
            <EmptyTitle>{t("branches.emptyTitle")}</EmptyTitle>
            <EmptyDescription>{t("branches.emptyHint")}</EmptyDescription>
          </EmptyHeader>
          {canManage ? (
            <Button size="sm" onClick={openCreate}>
              <Plus className="mr-1.5 h-4 w-4" aria-hidden />
              {t("branch.add")}
            </Button>
          ) : null}
        </Empty>
      ) : (
        <div className="space-y-3">
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full min-w-[52rem] text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-left text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  <th className="px-3 py-2.5">{t("branches.colName")}</th>
                  <th className="hidden px-3 py-2.5 lg:table-cell">{t("branches.colAddress")}</th>
                  <th className="px-3 py-2.5 text-right">{t("branches.colStudents")}</th>
                  <th className="px-3 py-2.5 text-right">{t("branches.colTeachers")}</th>
                  <th className="px-3 py-2.5 text-right">{t("branches.colGroups")}</th>
                  <th className="px-3 py-2.5 text-right">{t("branches.colProfit")}</th>
                  <th className="px-3 py-2.5 text-right">{t("branches.colExpense")}</th>
                  <th className="px-3 py-2.5 text-right">{t("branches.colActions")}</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((branch) => {
                  const active = branch.id === activeBranch?.id
                  const stats = statsById[branch.id]
                  return (
                    <tr
                      key={branch.id}
                      className="border-b border-border last:border-0 hover:bg-muted/30"
                    >
                      <td className="px-3 py-2.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                            <Building2 className="h-4 w-4" aria-hidden />
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="truncate font-medium text-foreground">
                                {branch.name}
                              </span>
                              {branch.isDefault ? (
                                <Badge variant="secondary" className="text-[10px]">
                                  {t("branches.badgeDefault")}
                                </Badge>
                              ) : null}
                              {active ? (
                                <Badge variant="outline" className="text-[10px]">
                                  {t("branches.badgeActive")}
                                </Badge>
                              ) : null}
                            </div>
                            <p className="truncate text-xs text-muted-foreground lg:hidden">
                              {branch.address || t("homework.common.emDash")}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="hidden max-w-[14rem] truncate px-3 py-2.5 text-muted-foreground lg:table-cell">
                        {branch.address || t("homework.common.emDash")}
                      </td>
                      <td className={cn("px-3 py-2.5 text-right text-foreground", metricClass)}>
                        {statsLoading && !stats ? <MetricSkeleton /> : (stats?.students ?? 0)}
                      </td>
                      <td className={cn("px-3 py-2.5 text-right text-foreground", metricClass)}>
                        {statsLoading && !stats ? <MetricSkeleton /> : (stats?.teachers ?? 0)}
                      </td>
                      <td className={cn("px-3 py-2.5 text-right text-foreground", metricClass)}>
                        {statsLoading && !stats ? <MetricSkeleton /> : (stats?.groups ?? 0)}
                      </td>
                      <td className={cn("px-3 py-2.5 text-right", moneyClass(stats?.profit ?? 0))}>
                        {statsLoading && !stats ? (
                          <MetricSkeleton />
                        ) : (
                          formatMoney(stats?.profit ?? 0)
                        )}
                      </td>
                      <td className={cn("px-3 py-2.5 text-right", expenseClass)}>
                        {statsLoading && !stats ? (
                          <MetricSkeleton />
                        ) : (
                          formatMoney(stats?.expense ?? 0)
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center justify-end gap-1.5">
                          {canManage ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              aria-label={t("branch.rename")}
                              onClick={() => openEdit(branch)}
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden />
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-border bg-muted/50 text-sm font-medium">
                  <td className="px-3 py-2.5" />
                  <td className="hidden px-3 py-2.5 lg:table-cell" />
                  <td className={cn("px-3 py-2.5 text-right text-foreground", metricClass)}>
                    {statsLoading ? <MetricSkeleton /> : totals.students}
                  </td>
                  <td className={cn("px-3 py-2.5 text-right text-foreground", metricClass)}>
                    {statsLoading ? <MetricSkeleton /> : totals.teachers}
                  </td>
                  <td className={cn("px-3 py-2.5 text-right text-foreground", metricClass)}>
                    {statsLoading ? <MetricSkeleton /> : totals.groups}
                  </td>
                  <td className={cn("px-3 py-2.5 text-right", moneyClass(totals.profit))}>
                    {statsLoading ? <MetricSkeleton /> : formatMoney(totals.profit)}
                  </td>
                  <td className={cn("px-3 py-2.5 text-right", expenseClass)}>
                    {statsLoading ? <MetricSkeleton /> : formatMoney(totals.expense)}
                  </td>
                  <td className="px-3 py-2.5" />
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="flex items-center justify-end gap-2">
            <span className="text-sm font-medium text-foreground">
              {t("branches.totalRow")}:
            </span>
            {statsLoading ? (
              <Skeleton className="h-8 w-28 rounded-full" />
            ) : (
              <span
                className={cn(
                  "inline-flex items-center rounded-full border px-3.5 py-1.5 font-mono text-sm font-semibold tabular-nums tracking-tight",
                  totals.net > 0 && "border-emerald-300 bg-emerald-50 text-emerald-800",
                  totals.net < 0 && "border-rose-300 bg-rose-50 text-rose-800",
                  totals.net === 0 && "border-slate-200 bg-slate-50 text-slate-700",
                )}
              >
                {formatMoney(totals.net)}
              </span>
            )}
          </div>
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editing ? t("branch.renameTitle") : t("branch.createTitle")}
            </DialogTitle>
            <DialogDescription>
              {editing ? t("branches.editDesc") : t("branch.createDesc")}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 py-1">
            <div className="grid gap-1.5">
              <Label htmlFor="branches-name">{t("branch.field.name")}</Label>
              <Input
                id="branches-name"
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                maxLength={120}
                autoFocus
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="branches-address">{t("branch.field.address")}</Label>
              <Input
                id="branches-address"
                value={form.address}
                onChange={(e) => setForm((prev) => ({ ...prev, address: e.target.value }))}
                maxLength={300}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="branches-phone">{t("branch.field.phone")}</Label>
              <Input
                id="branches-phone"
                value={form.phone}
                onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))}
                maxLength={40}
              />
            </div>
            {formError ? <p className="text-sm text-rose-600">{formError}</p> : null}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDialogOpen(false)}
              disabled={saving}
            >
              {t("common.cancel")}
            </Button>
            <Button type="button" onClick={() => void submit()} disabled={saving}>
              {saving ? t("common.saving") : editing ? t("common.save") : t("branch.add")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
