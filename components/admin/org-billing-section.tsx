"use client"

import { useCallback, useEffect, useMemo, useState, type ComponentType } from "react"
import { orgApi, type OrgBillingInfo } from "@/lib/api"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { cn } from "@/lib/utils"
import {
  AlertCircle,
  CalendarRange,
  CreditCard,
  GraduationCap,
  Receipt,
  RefreshCw,
  Sparkles,
  Users,
} from "lucide-react"
import { TableCardSkeleton } from "./skeletons"

const STATUS_CLS: Record<string, string> = {
  trialing: "border-sky-200/80 bg-sky-50 text-sky-800",
  active: "border-emerald-200/80 bg-emerald-50 text-emerald-800",
  past_due: "border-amber-200/80 bg-amber-50 text-amber-900",
  canceled: "border-slate-200 bg-slate-100 text-slate-700",
}

const STATUS_DOT: Record<string, string> = {
  trialing: "bg-sky-500",
  active: "bg-emerald-500",
  past_due: "bg-amber-500",
  canceled: "bg-slate-400",
}

const PAY_STATUS_CLS: Record<string, string> = {
  paid: "border-emerald-200 bg-emerald-50 text-emerald-800",
  pending: "border-slate-200 bg-slate-50 text-slate-700",
  failed: "border-rose-200 bg-rose-50 text-rose-800",
  refunded: "border-amber-200 bg-amber-50 text-amber-900",
}

function BillingSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-live="polite">
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 bg-gradient-to-br from-slate-50 via-white to-sky-50/40 px-6 py-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-4">
              <Skeleton className="h-12 w-12 rounded-2xl" />
              <div className="space-y-2">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-8 w-40" />
                <Skeleton className="h-4 w-56" />
              </div>
            </div>
            <Skeleton className="h-7 w-24 rounded-full" />
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="space-y-2">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-5 w-36" />
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {[0, 1].map((i) => (
          <div
            key={i}
            className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4"
          >
            <Skeleton className="h-11 w-11 rounded-xl" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-6 w-16" />
            </div>
          </div>
        ))}
      </div>

      <TableCardSkeleton rows={5} columns={4} />
    </div>
  )
}

export default function OrgBillingSection() {
  const { t, formatDate, formatMoney } = useI18n()
  const [data, setData] = useState<OrgBillingInfo | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fmtDate = (value: string | null) => (value ? formatDate(value) : "—")

  const load = useCallback(async () => {
    try {
      setError(null)
      setLoading(true)
      const result = await orgApi.billing()
      setData(result)
    } catch {
      setError(t("billing.loadError"))
      setData(null)
    } finally {
      setLoading(false)
    }
  }, [t])

  useEffect(() => {
    void load()
  }, [load])

  const statusLabel = useCallback(
    (status: string) => {
      const key = `billing.status.${status}` as const
      const translated = t(key)
      return translated === key ? status.replace("_", " ") : translated
    },
    [t],
  )

  const payStatusLabel = useCallback(
    (status: string) => {
      const key = `billing.payStatus.${status}` as const
      const translated = t(key)
      return translated === key ? status : translated
    },
    [t],
  )

  const planLabel = useCallback(
    (plan: string) => {
      const key = `billing.plan.${plan}` as const
      const translated = t(key)
      return translated === key ? plan : translated
    },
    [t],
  )

  const heroMeta = useMemo(() => {
    if (!data) return null
    const { organization: org, subscription: sub } = data
    const status = sub?.status ?? "trialing"
    return {
      org,
      sub,
      status,
      plan: sub?.plan ?? org.plan,
      trialEnds: sub?.trialEndsAt ?? org.trialEndsAt,
    }
  }, [data])

  if (loading) return <BillingSkeleton />

  if (error || !data || !heroMeta) {
    return (
      <Card className="border-rose-200/70 bg-rose-50/40 shadow-none">
        <CardContent className="flex flex-col items-start gap-4 px-6 py-8 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-700">
              <AlertCircle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-semibold text-rose-900">
                {error ?? t("billing.unavailable")}
              </p>
              <p className="mt-1 text-xs text-rose-700/80">{t("billing.loadHint")}</p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            className="cursor-pointer gap-2 border-rose-200 bg-white text-rose-900 hover:bg-rose-50"
            onClick={() => void load()}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            {t("common.refresh")}
          </Button>
        </CardContent>
      </Card>
    )
  }

  const { organization: org, subscription: sub, payments } = data
  const { status, plan, trialEnds } = heroMeta
  const isPastDue = status === "past_due"
  const isCanceled = status === "canceled"

  return (
    <div className="space-y-6">
      {/* Plan hero — one primary composition */}
      <section
        className={cn(
          "animate-in fade-in-0 slide-in-from-bottom-2 overflow-hidden rounded-2xl border bg-white duration-300 motion-reduce:animate-none",
          isPastDue
            ? "border-amber-200/80"
            : isCanceled
              ? "border-slate-200"
              : "border-slate-200",
        )}
      >
        <div
          className={cn(
            "relative border-b px-5 py-6 sm:px-7 sm:py-7",
            isPastDue
              ? "border-amber-100 bg-gradient-to-br from-amber-50/90 via-white to-orange-50/40"
              : isCanceled
                ? "border-slate-100 bg-gradient-to-br from-slate-50 via-white to-slate-100/60"
                : "border-slate-100 bg-gradient-to-br from-slate-50 via-white to-sky-50/50",
          )}
        >
          <div
            className="pointer-events-none absolute inset-0 opacity-[0.35]"
            style={{
              backgroundImage:
                "radial-gradient(circle at 12% 18%, rgba(37,99,235,0.08), transparent 42%), radial-gradient(circle at 88% 0%, rgba(14,165,233,0.1), transparent 36%)",
            }}
            aria-hidden="true"
          />

          <div className="relative flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-4">
              <div
                className={cn(
                  "flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white shadow-sm",
                  isPastDue
                    ? "bg-amber-600"
                    : isCanceled
                      ? "bg-slate-700"
                      : "bg-slate-900",
                )}
              >
                <CreditCard className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  {t("billing.currentPlan")}
                </p>
                <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
                  {planLabel(plan)}
                </h2>
                <p className="mt-1 truncate text-sm text-slate-500">
                  {org.name}
                  <span className="mx-1.5 text-slate-300">·</span>
                  <span className="font-medium text-slate-600">{org.subdomain}.learnix</span>
                </p>
              </div>
            </div>

            <span
              role="status"
              aria-atomic="true"
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold capitalize",
                STATUS_CLS[status] ?? STATUS_CLS.canceled,
              )}
            >
              <span
                className={cn("h-1.5 w-1.5 rounded-full", STATUS_DOT[status] ?? STATUS_DOT.canceled)}
                aria-hidden="true"
              />
              {statusLabel(status)}
            </span>
          </div>

          <div className="relative mt-7 grid gap-5 sm:grid-cols-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                {t("billing.trialEnds")}
              </p>
              <p className="mt-1.5 flex items-center gap-2 text-sm font-medium text-slate-900">
                <CalendarRange className="h-4 w-4 text-slate-400" aria-hidden="true" />
                {fmtDate(trialEnds)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                {t("billing.currentPeriod")}
              </p>
              <p className="mt-1.5 text-sm font-medium text-slate-900">
                {fmtDate(sub?.currentPeriodStart ?? null)}
                <span className="mx-1.5 text-slate-300">—</span>
                {fmtDate(sub?.currentPeriodEnd ?? null)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                {t("billing.orgStatus")}
              </p>
              <p className="mt-1.5 text-sm font-medium capitalize text-slate-900">
                {org.status === "blocked" ? t("billing.orgBlocked") : t("billing.orgActive")}
                {sub?.canceledAt ? (
                  <span className="mt-0.5 block text-xs font-normal text-slate-500">
                    {t("billing.canceledAt")}: {fmtDate(sub.canceledAt)}
                  </span>
                ) : null}
              </p>
            </div>
          </div>

          {isPastDue ? (
            <div className="relative mt-6 flex items-start gap-2 rounded-xl border border-amber-200/80 bg-white/70 px-3.5 py-3 text-sm text-amber-950">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              <p>{t("billing.pastDueHint")}</p>
            </div>
          ) : null}
        </div>
      </section>

      {/* Limits — secondary, one job */}
      <section className="space-y-3 animate-in fade-in-0 slide-in-from-bottom-2 duration-300 delay-75 motion-reduce:animate-none">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{t("billing.limitsTitle")}</h3>
          <p className="text-xs text-slate-500">{t("billing.limitsSubtitle")}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <LimitCard
            icon={Users}
            label={t("billing.studentLimit")}
            value={org.limits.maxStudents}
            accent="bg-sky-50 text-sky-700 ring-sky-100"
          />
          <LimitCard
            icon={GraduationCap}
            label={t("billing.teacherLimit")}
            value={org.limits.maxTeachers}
            accent="bg-teal-50 text-teal-700 ring-teal-100"
          />
        </div>
      </section>

      {/* Payment history — dense table */}
      <section className="animate-in fade-in-0 slide-in-from-bottom-2 duration-300 delay-150 motion-reduce:animate-none">
        <Card className="gap-0 overflow-hidden py-0 shadow-none">
          <CardHeader className="border-b border-slate-100 px-5 py-4 sm:px-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle className="text-base">{t("billing.paymentsTitle")}</CardTitle>
                <CardDescription className="mt-0.5">
                  {t("billing.paymentsSubtitle")}
                </CardDescription>
              </div>
              <Badge variant="secondary" className="tabular-nums">
                {payments.length}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="px-0 py-0">
            {payments.length === 0 ? (
              <div className="flex flex-col items-center px-6 py-12 text-center">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
                  <Receipt className="h-6 w-6" aria-hidden="true" />
                </div>
                <p className="text-sm font-medium text-slate-900">{t("billing.paymentsEmpty")}</p>
                <p className="mt-1 max-w-sm text-xs text-slate-500">
                  {t("billing.paymentsEmptyHint")}
                </p>
                <div className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-medium text-slate-600">
                  <Sparkles className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                  {t("billing.paymentsEmptyCta")}
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/70 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      <th className="px-5 py-3 sm:px-6">{t("billing.colPeriod")}</th>
                      <th className="px-3 py-3">{t("billing.colAmount")}</th>
                      <th className="px-3 py-3">{t("billing.colStatus")}</th>
                      <th className="px-5 py-3 sm:px-6">{t("billing.colPaid")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((p) => (
                      <tr
                        key={p.id}
                        className="border-b border-slate-100 last:border-0 transition-colors hover:bg-slate-50/80"
                      >
                        <td className="px-5 py-3.5 font-medium text-slate-900 sm:px-6">
                          {p.periodLabel}
                        </td>
                        <td className="px-3 py-3.5 tabular-nums text-slate-700">
                          {formatMoney(p.amount)}{" "}
                          <span className="text-xs uppercase text-slate-400">{p.currency}</span>
                        </td>
                        <td className="px-3 py-3.5">
                          <span
                            className={cn(
                              "inline-flex rounded-full border px-2 py-0.5 text-xs font-medium capitalize",
                              PAY_STATUS_CLS[p.status] ?? PAY_STATUS_CLS.pending,
                            )}
                          >
                            {payStatusLabel(p.status)}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-slate-600 sm:px-6">
                          {fmtDate(p.paidAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  )
}

function LimitCard({
  icon: Icon,
  label,
  value,
  accent,
}: {
  icon: ComponentType<{ className?: string }>
  label: string
  value: number
  accent: string
}) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300">
      <div
        className={cn(
          "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset",
          accent,
        )}
      >
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <p className="text-xs text-slate-500">{label}</p>
        <p className="mt-0.5 text-xl font-semibold tabular-nums tracking-tight text-slate-900">
          {value.toLocaleString()}
        </p>
      </div>
    </div>
  )
}
