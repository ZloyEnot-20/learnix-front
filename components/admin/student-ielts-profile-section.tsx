"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { brand } from "@/lib/brand-colors"
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  Headphones,
  Mic,
  PenTool,
  Sparkles,
  Target,
} from "lucide-react"
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { AppDatePicker } from "@/components/ui/app-date-picker"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import type { Student } from "@/lib/admin-storage"
import {
  studentsApi,
  type IeltsReadinessStatus,
  type StudentIeltsProfile,
} from "@/lib/api"
import { cn } from "@/lib/utils"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { ieltsBandFillPercent } from "@/lib/language-profile"
import { SkillProgressBarsBlock, type SkillProgressRow } from "./skill-progress-bars"
import { StudentIeltsProfileSkeleton } from "./skeletons"

const SKILL_META = {
  reading: { key: "skill.reading" as const, icon: BookOpen, color: "#c1bffd" },
  listening: { key: "skill.listening" as const, icon: Headphones, color: "#ffcc3e" },
  writing: { key: "skill.writing" as const, icon: PenTool, color: "#a7e237" },
  speaking: { key: "skill.speaking" as const, icon: Mic, color: "#9fcffb" },
} as const

const BAND_OPTIONS = Array.from({ length: 11 }, (_, i) => 4 + i * 0.5)

const READINESS_CLS: Record<IeltsReadinessStatus, string> = {
  ready: "bg-emerald-100 text-emerald-800",
  on_track: "bg-sky-100 text-sky-800",
  at_risk: "bg-rose-100 text-rose-800",
  not_ready: "bg-amber-100 text-amber-800",
  insufficient_data: "bg-slate-100 text-slate-600",
}

const READINESS_KEY: Record<IeltsReadinessStatus, string> = {
  ready: "students.ielts.ready",
  on_track: "students.ielts.onTrack",
  at_risk: "students.ielts.atRisk",
  not_ready: "students.ielts.notReady",
  insufficient_data: "students.ielts.insufficientData",
}

/** @deprecated Prefer localized readiness via useI18n — kept for external badge consumers. */
export const READINESS_META: Record<
  IeltsReadinessStatus,
  { label: string; cls: string }
> = {
  ready: { label: "Ready", cls: READINESS_CLS.ready },
  on_track: { label: "On track", cls: READINESS_CLS.on_track },
  at_risk: { label: "At risk", cls: READINESS_CLS.at_risk },
  not_ready: { label: "Not ready", cls: READINESS_CLS.not_ready },
  insufficient_data: { label: "Insufficient data", cls: READINESS_CLS.insufficient_data },
}

function formatBand(band: number | null | undefined): string {
  return band != null ? band.toFixed(1) : "—"
}

function buildIeltsSkillRows(
  profile: StudentIeltsProfile,
  t: (key: string) => string,
): SkillProgressRow[] {
  return profile.skills.map((skill) => {
    const meta = SKILL_META[skill.skill as keyof typeof SKILL_META]
    const hasData = skill.estimatedBand != null
    const band = skill.estimatedBand ?? 0
    return {
      key: skill.skill,
      label: meta ? t(meta.key) : skill.skill,
      icon: meta?.icon ?? Sparkles,
      hasData,
      fillPercent: hasData ? ieltsBandFillPercent(band) : 0,
      ieltsBand: hasData ? band : null,
    }
  })
}

function toDateInputValue(iso: string | null | undefined): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  return d.toISOString().slice(0, 10)
}

interface StudentIeltsProfileSectionProps {
  student: Student
}

export function StudentIeltsProfileSection({ student }: StudentIeltsProfileSectionProps) {
  const { t } = useI18n()
  const [profile, setProfile] = useState<StudentIeltsProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [targetBand, setTargetBand] = useState<string>("")
  const [targetExamDate, setTargetExamDate] = useState("")

  const loadProfile = useCallback(async () => {
    setLoading(true)
    try {
      const data = await studentsApi.ieltsProfile(student.id)
      setProfile(data)
      setTargetBand(data.targetBand != null ? String(data.targetBand) : "")
      setTargetExamDate(toDateInputValue(data.targetExamDate))
    } catch {
      setProfile(null)
    } finally {
      setLoading(false)
    }
  }, [student.id])

  useEffect(() => {
    void loadProfile()
  }, [loadProfile])

  const saveTargets = async (band: string, examDate: string) => {
    setSaving(true)
    try {
      await studentsApi.update(student.id, {
        targetBand: band ? Number(band) : null,
        targetExamDate: examDate ? new Date(examDate).toISOString() : null,
      })
      await loadProfile()
    } finally {
      setSaving(false)
    }
  }

  const handleBandChange = (value: string) => {
    setTargetBand(value)
    void saveTargets(value, targetExamDate)
  }

  const handleExamDateChange = (value: string) => {
    setTargetExamDate(value)
    void saveTargets(targetBand, value)
  }

  const chartData = useMemo(() => {
    if (!profile?.bandHistory.length) return []
    const byMonth = new Map<string, { label: string; bands: number[] }>()
    for (const row of profile.bandHistory) {
      const d = new Date(row.date)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
      const label = d.toLocaleDateString(undefined, { month: "short", year: "2-digit" })
      const bucket = byMonth.get(key) ?? { label, bands: [] }
      bucket.bands.push(row.band)
      byMonth.set(key, bucket)
    }
    return [...byMonth.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, v]) => ({
        label: v.label,
        band: Math.round((v.bands.reduce((a, b) => a + b, 0) / v.bands.length) * 10) / 10,
      }))
  }, [profile?.bandHistory])

  const skillRows = useMemo(
    () => (profile ? buildIeltsSkillRows(profile, t) : []),
    [profile, t],
  )

  if (loading) {
    return <StudentIeltsProfileSkeleton />
  }

  if (!profile) {
    return (
      <section className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
        {t("students.ielts.loadError")}
      </section>
    )
  }

  const readinessCls = READINESS_CLS[profile.readinessStatus]
  const readinessLabel = t(READINESS_KEY[profile.readinessStatus])

  return (
    <section className="space-y-5 rounded-xl border border-slate-200 bg-gradient-to-br from-slate-50/80 to-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-500">
            <Sparkles className="h-4 w-4" />
            {t("students.ielts.title")}
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            {t("students.ielts.subtitle", { name: student.name })}
          </p>
        </div>
        <Badge className={cn("text-[11px] font-semibold uppercase tracking-wide", readinessCls)}>
          {readinessLabel}
        </Badge>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <Label className="text-[10px] uppercase tracking-wider text-slate-400">
            {t("students.ielts.targetBand")}
          </Label>
          <Select value={targetBand || undefined} onValueChange={handleBandChange} disabled={saving}>
            <SelectTrigger className="mt-1.5 h-9">
              <SelectValue placeholder={t("students.ielts.setTarget")} />
            </SelectTrigger>
            <SelectContent>
              {BAND_OPTIONS.map((b) => (
                <SelectItem key={b} value={String(b)}>
                  {b.toFixed(1)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <Label className="text-[10px] uppercase tracking-wider text-slate-400">
            {t("students.ielts.examDate")}
          </Label>
          <AppDatePicker
            className="mt-1.5"
            value={targetExamDate}
            onChange={handleExamDateChange}
            isDisabled={saving}
            aria-label={t("students.ielts.examDate")}
          />
        </div>
        <KpiTile
          icon={Target}
          label={t("students.ielts.estimatedOverall")}
          value={formatBand(profile.overallBand)}
          sub={
            profile.gapToTarget != null && profile.gapToTarget > 0
              ? t("students.ielts.belowTarget", { n: profile.gapToTarget.toFixed(1) })
              : profile.gapToTarget != null && profile.gapToTarget <= 0
                ? t("students.ielts.atOrAbove")
                : t("students.ielts.setTargetCompare")
          }
        />
        <KpiTile
          icon={Calendar}
          label={t("students.ielts.daysToExam")}
          value={
            profile.daysToExam != null
              ? profile.daysToExam >= 0
                ? String(profile.daysToExam)
                : t("students.ielts.daysAgo", { n: Math.abs(profile.daysToExam) })
              : "—"
          }
          sub={
            profile.estimatedReadyDate
              ? t("students.ielts.estReady", {
                  date: new Date(profile.estimatedReadyDate).toLocaleDateString(),
                })
              : profile.confidence === "low"
                ? t("students.ielts.notEnoughData")
                : t("students.ielts.forecastPending")
          }
        />
      </div>

      {!targetBand && (
        <p className="rounded-lg border border-dashed border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {t("students.ielts.setTargetHint")}
        </p>
      )}

      <p className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700">
        {profile.recommendation}
      </p>

      <SkillProgressBarsBlock rows={skillRows} />

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <p className="mb-3 text-sm font-semibold text-slate-900">{t("students.ielts.mockProgress")}</p>
        {chartData.length > 0 ? (
          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis domain={[4, 9]} stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
              <Tooltip
                formatter={(value: number) => [value.toFixed(1), t("students.ielts.avgBand")]}
              />
              <Line type="monotone" dataKey="band" stroke={brand.primary} strokeWidth={2} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <p className="py-8 text-center text-xs text-slate-400">{t("students.ielts.noMockHistory")}</p>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <p className="mb-3 text-sm font-semibold text-slate-900">{t("students.ielts.learningHealth")}</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <HealthStat
            label={t("students.ielts.hwCompletion")}
            value={
              profile.learningHealth.completionRate != null
                ? `${profile.learningHealth.completionRate}%`
                : "—"
            }
          />
          <HealthStat
            label={t("students.ielts.avgAccuracy")}
            value={
              profile.learningHealth.avgAccuracy != null
                ? `${profile.learningHealth.avgAccuracy}%`
                : "—"
            }
          />
          <HealthStat
            label={t("students.ielts.entryLevel")}
            value={profile.learningHealth.entryLevel ?? "—"}
          />
          <HealthStat
            label={t("students.ielts.integrity")}
            value={
              profile.learningHealth.cheatingIncidents > 0
                ? t("students.ielts.issues", { n: profile.learningHealth.cheatingIncidents })
                : t("students.ielts.ok")
            }
            warn={profile.learningHealth.cheatingIncidents > 0}
          />
        </div>
        {profile.learningHealth.weakestTopics.length > 0 && (
          <div className="mt-3 border-t border-slate-100 pt-3">
            <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-slate-400">
              {t("students.ielts.weakestTopics")}
            </p>
            <ul className="flex flex-wrap gap-2">
              {profile.learningHealth.weakestTopics.map((topic) => (
                <li
                  key={topic.topic}
                  className="rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-medium text-rose-700"
                >
                  {topic.topic}
                  {topic.accuracy != null ? ` · ${topic.accuracy}%` : ""}
                </li>
              ))}
            </ul>
          </div>
        )}
        {profile.learningHealth.cheatingIncidents > 0 && (
          <p className="mt-3 flex items-center gap-1.5 text-xs text-rose-700">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            {t("students.ielts.integrityWarn")}
          </p>
        )}
      </div>
    </section>
  )
}

function KpiTile({
  icon: Icon,
  label,
  value,
  sub,
}: {
  icon: typeof Target
  label: string
  value: string
  sub: string
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
        <Icon className="h-3.5 w-3.5" />
      </div>
      <p className="mt-2 text-lg font-bold tabular-nums text-slate-900">{value}</p>
      <p className="text-[10px] uppercase tracking-wider text-slate-400">{label}</p>
      <p className="mt-0.5 text-[11px] text-slate-500">{sub}</p>
    </div>
  )
}

function HealthStat({
  label,
  value,
  warn = false,
}: {
  label: string
  value: string
  warn?: boolean
}) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2">
      <p className="text-[10px] uppercase tracking-wider text-slate-400">{label}</p>
      <p className={cn("mt-0.5 text-sm font-semibold tabular-nums", warn ? "text-rose-700" : "text-slate-900")}>
        {value}
      </p>
    </div>
  )
}

export function ReadinessBadge({ status }: { status: IeltsReadinessStatus }) {
  const { t } = useI18n()
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
        READINESS_CLS[status],
      )}
    >
      {t(READINESS_KEY[status])}
    </span>
  )
}
