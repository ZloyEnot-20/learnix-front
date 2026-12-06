"use client"

import { useEffect, useState } from "react"
import {
  Activity,
  ClipboardList,
  GraduationCap,
  UserPlus,
  Users,
  Wifi,
} from "lucide-react"
import { adminApi, type AdminDashboardStats } from "@/lib/api"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { StatCardsSkeleton } from "./skeletons"
import { cn } from "@/lib/utils"

interface KpiCard {
  id: string
  label: string
  value: number
  icon: typeof Users
  tone: string
  tab: string
}

interface Props {
  refreshKey?: number
  onSelectTab?: (id: string) => void
}

export default function AdminKpiDashboard({ refreshKey = 0, onSelectTab }: Props) {
  const { t } = useI18n()
  const [stats, setStats] = useState<AdminDashboardStats | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    adminApi
      .dashboard()
      .then((data) => {
        if (!cancelled) setStats(data)
      })
      .catch(() => {
        if (!cancelled) setStats(null)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [refreshKey])

  if (loading) return <StatCardsSkeleton count={6} />

  const cards: KpiCard[] = [
    {
      id: "students-total",
      label: t("dash.totalStudents"),
      value: stats?.totalStudents ?? 0,
      icon: Users,
      tone: "from-sky-500 to-blue-600",
      tab: "students",
    },
    {
      id: "teachers-total",
      label: t("dash.totalTeachers"),
      value: stats?.totalTeachers ?? 0,
      icon: GraduationCap,
      tone: "from-violet-500 to-purple-600",
      tab: "teachers",
    },
    {
      id: "active-today",
      label: t("dash.activeToday"),
      value: stats?.activeUsersToday ?? 0,
      icon: Activity,
      tone: "from-emerald-500 to-teal-600",
      tab: "students",
    },
    {
      id: "online-now",
      label: t("dash.onlineNow"),
      value: stats?.usersOnlineNow ?? 0,
      icon: Wifi,
      tone: "from-amber-500 to-orange-600",
      tab: "students",
    },
    {
      id: "pending-homework",
      label: t("dash.awaitingReview"),
      value: stats?.pendingHomeworkReview ?? 0,
      icon: ClipboardList,
      tone: "from-rose-500 to-red-600",
      tab: "homework",
    },
    {
      id: "new-today",
      label: t("dash.newToday"),
      value: stats?.newRegistrationsToday ?? 0,
      icon: UserPlus,
      tone: "from-indigo-500 to-blue-700",
      tab: "students",
    },
  ]

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
      {cards.map((card) => {
        const Icon = card.icon
        return (
          <button
            key={card.id}
            type="button"
            onClick={() => onSelectTab?.(card.tab)}
            className={cn(
              "group rounded-2xl border border-slate-200 bg-white p-5 text-left transition-all",
              "hover:border-slate-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300",
            )}
          >
            <div className="flex items-start justify-between gap-3">
              <div
                className={cn(
                  "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-sm",
                  card.tone,
                )}
              >
                <Icon className="h-5 w-5" />
              </div>
              <span className="text-[11px] font-medium uppercase tracking-wide text-slate-400 group-hover:text-slate-500">
                {t("common.open")}
              </span>
            </div>
            <p className="mt-4 text-3xl font-bold tabular-nums text-slate-900">{card.value}</p>
            <p className="mt-1 text-sm text-slate-500">{card.label}</p>
          </button>
        )
      })}
    </div>
  )
}
