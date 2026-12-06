"use client"

import {
  AlertTriangle,
  CalendarDays,
  ClipboardCheck,
  Layers,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { cn } from "@/lib/utils"

export type DashboardMetricId =
  | "revenue30d"
  | "newStudentsMonth"
  | "newStudentsToday"
  | "overdue"
  | "students"
  | "groups"
  | "toGrade"
  | "lessonsWeek"
  | "unassigned"
  | "completionRate"
  | "expectedTotal"

export type MetricSnapshot = Record<
  DashboardMetricId,
  { value: string | number; sub?: string; tab?: string }
>

type RoleVariant = "admin" | "teacher"

const ADMIN_CARDS: DashboardMetricId[] = [
  "revenue30d",
  "expectedTotal",
  "overdue",
  "newStudentsMonth",
  "newStudentsToday",
  "students",
  "groups",
  "unassigned",
  "toGrade",
  "completionRate",
]

const TEACHER_CARDS: DashboardMetricId[] = [
  "students",
  "groups",
  "lessonsWeek",
  "toGrade",
  "completionRate",
  "newStudentsMonth",
]

const META: Record<
  DashboardMetricId,
  { labelKey: string; icon: LucideIcon; accent: string }
> = {
  revenue30d: {
    labelKey: "dash.revenue30d",
    icon: Wallet,
    accent: "bg-emerald-50 text-emerald-700",
  },
  newStudentsMonth: {
    labelKey: "dash.newStudentsMonth",
    icon: UserPlus,
    accent: "bg-sky-50 text-sky-700",
  },
  newStudentsToday: {
    labelKey: "dash.newStudentsToday",
    icon: TrendingUp,
    accent: "bg-indigo-50 text-indigo-700",
  },
  overdue: {
    labelKey: "dash.overdue",
    icon: AlertTriangle,
    accent: "bg-rose-50 text-rose-700",
  },
  students: {
    labelKey: "dash.students",
    icon: Users,
    accent: "bg-blue-50 text-blue-700",
  },
  groups: {
    labelKey: "dash.groups",
    icon: Layers,
    accent: "bg-violet-50 text-violet-700",
  },
  toGrade: {
    labelKey: "dash.toGrade",
    icon: ClipboardCheck,
    accent: "bg-amber-50 text-amber-700",
  },
  lessonsWeek: {
    labelKey: "dash.lessonsWeek",
    icon: CalendarDays,
    accent: "bg-sky-50 text-sky-700",
  },
  unassigned: {
    labelKey: "dash.unassigned",
    icon: Users,
    accent: "bg-slate-100 text-slate-700",
  },
  completionRate: {
    labelKey: "dash.completionRate",
    icon: ClipboardCheck,
    accent: "bg-teal-50 text-teal-700",
  },
  expectedTotal: {
    labelKey: "dash.expectedTotal",
    icon: Wallet,
    accent: "bg-emerald-50 text-emerald-700",
  },
}

interface Props {
  variant: RoleVariant
  metrics: MetricSnapshot
  onSelectTab?: (id: string) => void
}

export function DashboardKpiBoard({ variant, metrics, onSelectTab }: Props) {
  const { t } = useI18n()
  const cardIds = variant === "teacher" ? TEACHER_CARDS : ADMIN_CARDS

  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-sm font-semibold text-slate-900">{t("dash.kpiTitle")}</h2>
        <p className="text-xs text-slate-500">{t("dash.kpiHint")}</p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {cardIds.map((id) => {
          const meta = META[id]
          const snap = metrics[id]
          if (!meta || !snap) return null
          const Icon = meta.icon
          return (
            <button
              key={id}
              type="button"
              onClick={() => snap.tab && onSelectTab?.(snap.tab)}
              className={cn(
                "w-full rounded-2xl border border-slate-200 bg-white p-4 text-left transition-all",
                snap.tab && "hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md",
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    {t(meta.labelKey)}
                  </p>
                  <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">{snap.value}</p>
                  {snap.sub ? (
                    <p className="mt-1 line-clamp-1 text-[11px] text-slate-500">{snap.sub}</p>
                  ) : null}
                </div>
                <span
                  className={cn(
                    "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                    meta.accent,
                  )}
                >
                  <Icon className="h-4 w-4" />
                </span>
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
