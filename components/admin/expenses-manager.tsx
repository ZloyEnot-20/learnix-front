"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { Plus } from "lucide-react"
import {
  expensesApi,
  type Expense,
  type ExpenseCategory,
  type PaymentMethod,
} from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { useToast } from "@/hooks/use-toast"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { formatMoney, formatThousands, parseDigits } from "@/lib/utils"
import { currentPeriodMonth } from "@/lib/payment-period"

const METHODS: PaymentMethod[] = ["cash", "card", "transfer"]

function ExpensesSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-10 w-48" />
      <div className="grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-64 rounded-xl" />
    </div>
  )
}

export default function ExpensesManager() {
  const { t } = useI18n()
  const { toast } = useToast()
  const [month, setMonth] = useState(currentPeriodMonth())
  const [categories, setCategories] = useState<ExpenseCategory[]>([])
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [byCategory, setByCategory] = useState<
    Array<{ categoryId: string; categoryName: string; total: number }>
  >([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [categoryFilter, setCategoryFilter] = useState<string>("all")
  const [amount, setAmount] = useState(0)
  const [categoryId, setCategoryId] = useState("")
  const [method, setMethod] = useState<PaymentMethod>("transfer")
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [comment, setComment] = useState("")
  const [saving, setSaving] = useState(false)
  const [newCategory, setNewCategory] = useState("")
  const [addingCategory, setAddingCategory] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [cats, list] = await Promise.all([
        expensesApi.categories(),
        expensesApi.list(month, categoryFilter === "all" ? undefined : categoryFilter),
      ])
      setCategories(cats)
      setExpenses(list.expenses)
      setByCategory(list.byCategory)
      setTotal(list.total)
      if (!categoryId && cats[0]) setCategoryId(cats[0].id)
    } catch (err) {
      toast({
        title: t("expenses.errorLoad"),
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }, [month, categoryFilter, categoryId, t, toast])

  useEffect(() => {
    void load()
  }, [load])

  const methodLabel = useMemo(
    () => ({
      cash: t("expenses.method.cash"),
      card: t("expenses.method.card"),
      transfer: t("expenses.method.transfer"),
    }),
    [t],
  )

  const handleCreate = async () => {
    if (!(amount > 0) || !categoryId) {
      toast({ title: t("expenses.formInvalid"), variant: "destructive" })
      return
    }
    setSaving(true)
    try {
      await expensesApi.create({
        amount,
        categoryId,
        method,
        date,
        comment: comment.trim() || undefined,
      })
      setAmount(0)
      setComment("")
      toast({ title: t("expenses.toastCreated") })
      await load()
    } catch (err) {
      toast({
        title: t("expenses.errorSave"),
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      })
    } finally {
      setSaving(false)
    }
  }

  const handleAddCategory = async () => {
    const name = newCategory.trim()
    if (!name) return
    setAddingCategory(true)
    try {
      const created = await expensesApi.createCategory(name)
      setCategories((prev) => [...prev, created])
      setCategoryId(created.id)
      setNewCategory("")
      toast({ title: t("expenses.categoryCreated") })
    } catch (err) {
      toast({
        title: t("expenses.errorSave"),
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      })
    } finally {
      setAddingCategory(false)
    }
  }

  if (loading && expenses.length === 0) return <ExpensesSkeleton />

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">{t("expenses.title")}</h2>
          <p className="text-sm text-slate-500">{t("expenses.description")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="h-9 w-[160px]"
          />
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="h-9 w-[180px]">
              <SelectValue placeholder={t("expenses.allCategories")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("expenses.allCategories")}</SelectItem>
              {categories.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="shadow-none">
          <CardHeader className="pb-2">
            <CardDescription>{t("expenses.totalMonth")}</CardDescription>
            <CardTitle className="text-2xl tabular-nums">{formatMoney(total)}</CardTitle>
          </CardHeader>
        </Card>
        {byCategory.slice(0, 2).map((row) => (
          <Card key={row.categoryId} className="shadow-none">
            <CardHeader className="pb-2">
              <CardDescription>{row.categoryName}</CardDescription>
              <CardTitle className="text-xl tabular-nums">{formatMoney(row.total)}</CardTitle>
            </CardHeader>
          </Card>
        ))}
      </div>

      <Card className="shadow-none">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{t("expenses.addTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1.5">
            <Label>{t("expenses.amount")}</Label>
            <Input
              value={formatThousands(amount)}
              onChange={(e) => setAmount(parseDigits(e.target.value))}
              className="tabular-nums"
            />
          </div>
          <div className="space-y-1.5">
            <Label>{t("expenses.category")}</Label>
            <Select value={categoryId} onValueChange={setCategoryId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {categories.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>{t("expenses.methodLabel")}</Label>
            <Select value={method} onValueChange={(v) => setMethod(v as PaymentMethod)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {METHODS.map((m) => (
                  <SelectItem key={m} value={m}>
                    {methodLabel[m]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>{t("expenses.date")}</Label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>{t("expenses.comment")}</Label>
            <Textarea
              rows={2}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder={t("expenses.commentPh")}
            />
          </div>
          <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-3">
            <Button loading={saving} onClick={() => void handleCreate()}>
              <Plus className="mr-1 h-3.5 w-3.5" />
              {t("expenses.add")}
            </Button>
            <div className="ml-auto flex gap-2">
              <Input
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder={t("expenses.newCategoryPh")}
                className="h-9 w-44"
              />
              <Button
                variant="outline"
                size="sm"
                className="h-9"
                loading={addingCategory}
                onClick={() => void handleAddCategory()}
              >
                {t("expenses.addCategory")}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="shadow-none">
        <CardContent className="p-0">
          {expenses.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-slate-500">{t("expenses.empty")}</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {expenses.map((expense) => (
                <li
                  key={expense.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900">
                      {expense.categoryName ?? "—"} · {formatMoney(expense.amount)}
                    </p>
                    <p className="text-xs text-slate-500">
                      {new Date(expense.date).toLocaleDateString()} · {methodLabel[expense.method]} ·{" "}
                      {expense.createdByName ?? "—"}
                      {expense.comment ? ` · ${expense.comment}` : ""}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
