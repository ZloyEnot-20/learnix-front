"use client"

import { useCallback, useEffect, useState } from "react"
import { expensesApi, paymentsApi, type CashMonthSummary } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { useToast } from "@/hooks/use-toast"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { currentPeriodMonth } from "@/lib/payment-period"

function Delta({
  current,
  previous,
  formatMoney,
}: {
  current: number
  previous: number
  formatMoney: (amount: number) => string
}) {
  const diff = current - previous
  if (diff === 0) return <span className="text-xs text-slate-400">=</span>
  const positive = diff > 0
  return (
    <span className={`text-xs font-medium ${positive ? "text-emerald-600" : "text-rose-600"}`}>
      {positive ? "+" : ""}
      {formatMoney(diff)}
    </span>
  )
}

function CashSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-10 w-40" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28 rounded-xl" />
        ))}
      </div>
    </div>
  )
}

export default function CashRegister() {
  const { t, formatMoney } = useI18n()
  const { toast } = useToast()
  const [month, setMonth] = useState(currentPeriodMonth())
  const [current, setCurrent] = useState<CashMonthSummary | null>(null)
  const [previous, setPrevious] = useState<CashMonthSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await expensesApi.cash(month)
      setCurrent(data.current)
      setPrevious(data.previous)
    } catch (err) {
      toast({
        title: t("cash.errorLoad"),
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }, [month, t, toast])

  useEffect(() => {
    void load()
  }, [load])

  const handleGenerate = async () => {
    setGenerating(true)
    try {
      const result = await paymentsApi.generateMonth(month)
      toast({
        title: t("cash.generated", { created: result.created, skipped: result.skipped }),
      })
      await load()
    } catch (err) {
      toast({
        title: t("cash.generateFailed"),
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      })
    } finally {
      setGenerating(false)
    }
  }

  if (loading && !current) return <CashSkeleton />
  if (!current || !previous) return null

  const cards = [
    { key: "expected", label: t("cash.expected"), value: current.expected, prev: previous.expected },
    { key: "received", label: t("cash.received"), value: current.received, prev: previous.received },
    { key: "spent", label: t("cash.spent"), value: current.spent, prev: previous.spent },
    {
      key: "remaining",
      label: t("cash.remaining"),
      value: current.remaining,
      prev: previous.remaining,
    },
  ]

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">{t("cash.title")}</h2>
          <p className="text-sm text-slate-500">{t("cash.description")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="h-9 w-[160px]"
          />
          <Button variant="outline" loading={generating} onClick={() => void handleGenerate()}>
            {t("cash.generateInvoices")}
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => (
          <Card key={card.key} className="shadow-none">
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center justify-between gap-2">
                <span>{card.label}</span>
                <Delta current={card.value} previous={card.prev} formatMoney={formatMoney} />
              </CardDescription>
              <CardTitle className="text-2xl tabular-nums">{formatMoney(card.value)}</CardTitle>
              <p className="text-xs text-slate-400">
                {t("cash.prevMonth")}: {formatMoney(card.prev)}
              </p>
            </CardHeader>
          </Card>
        ))}
      </div>

      <Card className="shadow-none">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">{t("cash.byMethod")}</CardTitle>
          <CardDescription>{t("cash.byMethodDesc")}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          {(["cash", "card", "transfer"] as const).map((method) => (
            <div key={method} className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
              <p className="text-xs uppercase tracking-wide text-slate-500">
                {t(`expenses.method.${method}`)}
              </p>
              <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">
                {formatMoney(current.byMethod[method] ?? 0)}
              </p>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}
