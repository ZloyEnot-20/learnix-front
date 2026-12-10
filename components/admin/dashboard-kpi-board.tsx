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
import { AdminStatCard, type StatGradient } from "./admin-stat-card"

export type DashboardMetricId =
  | "revenueMonth"
  | "newStudentsMonth"
  | "newStudentsToday"
  | "newLeadsMonth"
  | "overdue"
  | "students"
  | "groups"
  | "toGrade"
  | "lessonsWeek"
  | "unassigned"
  | "completionRate"
  | "expectedTotal"

export type MetricTone = "emerald" | "sky" | "amber" | "rose" | "slate"

export type MetricSnapshot = Partial<
  Record<
    DashboardMetricId,
    {
      value: string | number
      sub?: string
      tab?: string
      /** Use emerald only for positive dynamics footer. */
      subTone?: MetricTone
      badge?: string
      iconClassName?: string
      gradient?: StatGradient
    }
  >
>

type RoleVariant = "admin" | "teacher"

const ADMIN_CARDS: DashboardMetricId[] = [
  "revenueMonth",
  "expectedTotal",
  "overdue",
  "newLeadsMonth",
  "newStudentsMonth",
]

const TEACHER_CARDS: DashboardMetricId[] = [
  "students",
  "groups",
  "lessonsWeek",
  "toGrade",
  "completionRate",
  "newStudentsMonth",
]

/** Green only for positive; everything else stays muted gray. */
const TONE_FOOTER: Record<MetricTone, string | undefined> = {
  emerald: "text-[#16A34A]",
  sky: undefined,
  amber: undefined,
  rose: undefined,
  slate: undefined,
}

/** Collection rate → green only when strong (≥80%). */
export function collectionRateTone(rate: number): MetricTone {
  if (rate >= 80) return "emerald"
  return "slate"
}

const META: Record<
  DashboardMetricId,
  {
    labelKey: string
    icon: LucideIcon
    iconClassName: string
    gradient: StatGradient
  }
> = {
  revenueMonth: {
    labelKey: "dash.revenueMonth",
    icon: Wallet,
    iconClassName: "text-[#10B981]",
    gradient: "green",
  },
  expectedTotal: {
    labelKey: "dash.expectedTotal",
    icon: Wallet,
    iconClassName: "text-[#3B82F6]",
    gradient: "blue",
  },
  overdue: {
    labelKey: "dash.overdue",
    icon: AlertTriangle,
    iconClassName: "text-[#3B82F6]",
    gradient: "rose",
  },
  newLeadsMonth: {
    labelKey: "dash.newLeadsMonth",
    icon: TrendingUp,
    iconClassName: "text-[#3B82F6]",
    gradient: "violet",
  },
  newStudentsMonth: {
    labelKey: "dash.newStudentsMonth",
    icon: UserPlus,
    iconClassName: "text-[#10B981]",
    gradient: "blue",
  },
  newStudentsToday: {
    labelKey: "dash.newStudentsToday",
    icon: TrendingUp,
    iconClassName: "text-[#3B82F6]",
    gradient: "violet",
  },
  students: {
    labelKey: "dash.students",
    icon: Users,
    iconClassName: "text-[#3B82F6]",
    gradient: "blue",
  },
  groups: {
    labelKey: "dash.groups",
    icon: Layers,
    iconClassName: "text-[#3B82F6]",
    gradient: "violet",
  },
  toGrade: {
    labelKey: "dash.toGrade",
    icon: ClipboardCheck,
    iconClassName: "text-[#3B82F6]",
    gradient: "amber",
  },
  lessonsWeek: {
    labelKey: "dash.lessonsWeek",
    icon: CalendarDays,
    iconClassName: "text-[#3B82F6]",
    gradient: "blue",
  },
  unassigned: {
    labelKey: "dash.unassigned",
    icon: Users,
    iconClassName: "text-[#3B82F6]",
    gradient: "slate",
  },
  completionRate: {
    labelKey: "dash.completionRate",
    icon: ClipboardCheck,
    iconClassName: "text-[#10B981]",
    gradient: "green",
  },
}

interface Props {
  variant: RoleVariant
  metrics: MetricSnapshot
}

function adminSectionHref(tab: string, localizePath: (path: string) => string) {
  return localizePath(tab === "dashboard" ? "/admin" : `/admin/${tab}`)
}

export function DashboardKpiBoard({ variant, metrics }: Props) {
  const { t, localizePath } = useI18n()
  const cardIds = variant === "teacher" ? TEACHER_CARDS : ADMIN_CARDS

  return (
    <div>
      <div className="mb-3">
        <h2 className="text-sm font-semibold text-slate-900">{t("dash.kpiTitle")}</h2>
        <p className="text-xs text-slate-500">{t("dash.kpiHint")}</p>
      </div>
      <div
        className={cn(
          "grid gap-3",
          variant === "teacher"
            ? "grid-cols-2 md:grid-cols-3 xl:grid-cols-6"
            : "grid-cols-2 md:grid-cols-5",
        )}
      >
        {cardIds.map((id) => {
          const meta = META[id]
          const snap = metrics[id]
          if (!meta || !snap) return null
          const href = snap.tab ? adminSectionHref(snap.tab, localizePath) : undefined
          return (
            <AdminStatCard
              key={id}
              icon={meta.icon}
              label={t(meta.labelKey)}
              value={snap.value}
              badge={snap.badge}
              iconClassName={snap.iconClassName ?? meta.iconClassName}
              gradient={snap.gradient ?? meta.gradient}
              footer={snap.sub}
              footerClassName={snap.subTone ? TONE_FOOTER[snap.subTone] : undefined}
              href={href}
              openInNewLabel={t("dash.openInNew")}
            />
          )
        })}
      </div>
    </div>
  )
}
