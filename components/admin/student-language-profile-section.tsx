"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import {
  AlertTriangle,
  BookMarked,
  BookOpen,
  CheckCircle2,
  GraduationCap,
  Headphones,
  Lightbulb,
  Mic,
  PenTool,
  RefreshCw,
  Sparkles,
  TrendingUp,
} from "lucide-react"
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import type { Student } from "@/lib/admin-storage"
import {
  studentsApi,
  type LanguageProfileHistory,
  type LanguageRecommendation,
  type StudentLanguageProfile,
} from "@/lib/api"
import {
  CEFR_LEVEL_COLORS,
  collectAllTopics,
  confidenceClass,
  formatTopicLabel,
  groupTopicsByLevel,
  learnixLevelToCefr,
  learnixScoreFillPercent,
  learnixScoreToIeltsBand,
  scoreClass,
  type TopicWithSkill,
} from "@/lib/language-profile"
import { cn } from "@/lib/utils"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { LearnixLevelScale } from "./learnix-level-scale"
import { SkillProgressBarsBlock, type SkillProgressRow } from "./skill-progress-bars"
import { StudentLanguageProfileSkeleton } from "./skeletons"

function priorityClass(p: string): string {
  if (p === "high") return "text-rose-700 bg-rose-50 border-rose-100"
  if (p === "medium") return "text-amber-800 bg-amber-50 border-amber-100"
  return "text-slate-600 bg-slate-50 border-slate-100"
}

function recommendationLabel(
  rec: LanguageRecommendation,
  t: (key: string, vars?: Record<string, string | number>) => string,
): string {
  switch (rec.type) {
    case "review_topic":
      return t("students.lang.rec.review", {
        title: rec.title ?? formatTopicLabel(rec.topic ?? ""),
      })
    case "practice_topic":
      return t("students.lang.rec.practice", {
        title: rec.title ?? formatTopicLabel(rec.topic ?? ""),
      })
    case "increase_vocabulary":
      return t("students.lang.rec.increaseVocab")
    case "improve_fluency":
      return t("students.lang.rec.improveFluency")
    case "improve_pronunciation":
      return t("students.lang.rec.improvePronunciation")
    default:
      return rec.title ?? rec.type
  }
}

const LANGUAGE_SKILL_ROWS = [
  { key: "grammar", skillKey: "skill.grammar" as const, icon: GraduationCap },
  { key: "vocabulary", skillKey: "skill.vocabulary" as const, icon: BookMarked },
  { key: "reading", skillKey: "skill.reading" as const, icon: BookOpen },
  { key: "listening", skillKey: "skill.listening" as const, icon: Headphones },
  { key: "writing", skillKey: "skill.writing" as const, icon: PenTool },
  { key: "speaking", skillKey: "skill.speaking" as const, icon: Mic },
] as const

function buildLanguageSkillRows(
  profile: StudentLanguageProfile,
  t: (key: string) => string,
): SkillProgressRow[] {
  const componentBands = profile.ieltsEstimation?.componentBands ?? {}
  return LANGUAGE_SKILL_ROWS.map((meta) => {
    const skill = profile[meta.key]
    const hasData = Boolean(skill?.hasData)
    const bandFromEstimation = componentBands[meta.key]
    const ieltsBand = hasData
      ? typeof bandFromEstimation === "number"
        ? bandFromEstimation
        : learnixScoreToIeltsBand(skill.score)
      : null
    return {
      key: meta.key,
      label: t(meta.skillKey),
      icon: meta.icon,
      hasData,
      fillPercent: hasData && ieltsBand != null ? (ieltsBand / 9) * 100 : 0,
      ieltsBand,
    }
  })
}

function IeltsEstimationCard({ profile }: { profile: StudentLanguageProfile }) {
  const { t } = useI18n()
  const est = profile.ieltsEstimation
  if (!est?.estimatedBand) return null

  return (
    <div className="rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50 to-white p-4">
      <p className="text-[11px] font-medium uppercase tracking-wide text-indigo-700/80">
        {t("students.lang.ieltsEstimate")}
      </p>
      <div className="mt-1 flex items-end gap-2">
        <p className="text-3xl font-bold tabular-nums text-indigo-900">
          {est.estimatedBand.toFixed(1)}
        </p>
        {est.potentialBand != null && est.potentialBand > est.estimatedBand ? (
          <span className="mb-1 text-xs text-indigo-600/70">
            {t("students.lang.rawBand", { n: est.potentialBand.toFixed(1) })}
          </span>
        ) : null}
      </div>
      <p className="mt-1 text-xs text-indigo-800/80">
        {t("students.lang.pipelineConfidence", { n: est.confidence })}
      </p>
      {est.limitingFactors?.length ? (
        <p className="mt-2 text-[10px] text-amber-800">
          {t("students.lang.ceiling", { factors: est.limitingFactors.slice(0, 3).join(", ") })}
        </p>
      ) : null}
    </div>
  )
}

function CefrProfileGrid({ cefrProfile }: { cefrProfile: Record<string, number> }) {
  const { t } = useI18n()
  const levels = ["A1", "A2", "B1", "B2", "C1", "C2"] as const
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
        {t("students.lang.cefrProfile")}
      </p>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {levels.map((level) => {
          const pct = cefrProfile[level] ?? 0
          return (
            <div key={level} className="rounded-lg bg-slate-50 px-2 py-2 text-center">
              <p
                className="text-[10px] font-semibold"
                style={{ color: CEFR_LEVEL_COLORS[level] ?? "#64748b" }}
              >
                {level}
              </p>
              <p className="text-lg font-bold tabular-nums text-slate-900">{pct}%</p>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function OverallScoreCard({ profile }: { profile: StudentLanguageProfile }) {
  const { t } = useI18n()
  const cefr = learnixLevelToCefr(profile.overall.level)
  const coveragePct =
    profile.coverage.totalTopics > 0
      ? Math.round((profile.coverage.attemptedTopics / profile.coverage.totalTopics) * 100)
      : 0

  return (
    <div className="rounded-xl border border-violet-200 bg-gradient-to-br from-violet-50 to-white p-4">
      <p className="text-[11px] font-medium uppercase tracking-wide text-violet-700/80">
        {t("skill.overall")}
      </p>
      <div className="mt-1 flex items-end gap-2">
        <p
          className={cn("text-3xl font-bold tabular-nums", scoreClass(profile.overall.score))}
        >
          {profile.overall.score}
        </p>
        <Badge
          className="mb-1 text-[10px]"
          style={{
            backgroundColor: `${CEFR_LEVEL_COLORS[cefr] ?? "#7c3aed"}22`,
            color: CEFR_LEVEL_COLORS[cefr] ?? "#7c3aed",
            border: "none",
          }}
        >
          {cefr}
        </Badge>
      </div>
      <p className="mt-1 text-sm font-medium text-violet-900">
        {t("students.lang.learnixLevel", { n: profile.overall.level })}
      </p>
      <div className="mt-3 space-y-1.5">
        <div className="flex justify-between text-[10px] text-violet-800/70">
          <span>{t("students.lang.catalogueExplored")}</span>
          <span className="tabular-nums">
            {profile.coverage.attemptedTopics} / {profile.coverage.totalTopics} ({coveragePct}%)
          </span>
        </div>
        <Progress value={coveragePct} className="h-1.5 bg-violet-100" />
        <p className="text-[10px] text-violet-700/60">
          {t("students.lang.coverageSummary", {
            mastered: profile.coverage.masteredTopics,
            review: profile.coverage.needsReviewTopics,
          })}
        </p>
      </div>
    </div>
  )
}

const SKILL_BADGE: Record<TopicWithSkill["skill"], string> = {
  grammar: "bg-amber-100 text-amber-800",
  vocabulary: "bg-purple-100 text-purple-800",
  speaking: "bg-sky-100 text-sky-800",
  reading: "bg-emerald-100 text-emerald-800",
  listening: "bg-indigo-100 text-indigo-800",
}

function TopicsMasteryPanel({ topics }: { topics: TopicWithSkill[] }) {
  const { t } = useI18n()
  const mastered = topics.filter((topic) => topic.mastered)
  const inProgress = topics.filter((topic) => !topic.mastered && topic.attemptedQuestions >= 3)
  const byLevel = groupTopicsByLevel(mastered)

  if (!mastered.length && !inProgress.length) return null

  return (
    <div className="space-y-4">
      {mastered.length > 0 ? (
        <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-4">
          <p className="mb-3 flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {t("students.lang.masteredTopics", { n: mastered.length })}
          </p>
          <div className="space-y-3">
            {Array.from(byLevel.entries())
              .sort(([a], [b]) => a - b)
              .map(([level, levelTopics]) => (
                <div key={level}>
                  <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700/80">
                    {t("students.lang.levelCefr", { n: level, cefr: learnixLevelToCefr(level) })}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {levelTopics.map((topic) => (
                      <span
                        key={`${topic.skill}-${topic.slug}`}
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-white px-2 py-1 text-[10px] text-emerald-900"
                        title={t("students.lang.accuracyQuestions", {
                          pct: topic.weightedAccuracy,
                          n: topic.attemptedQuestions,
                        })}
                      >
                        <span
                          className={cn(
                            "rounded px-1 py-0.5 text-[9px] font-semibold uppercase",
                            SKILL_BADGE[topic.skill],
                          )}
                        >
                          {topic.skill.slice(0, 4)}
                        </span>
                        {topic.title || formatTopicLabel(topic.slug)}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
          </div>
        </div>
      ) : null}

      {inProgress.length > 0 ? (
        <div className="rounded-xl border border-amber-100 bg-amber-50/40 p-4">
          <p className="mb-3 text-xs font-semibold text-amber-900">
            {t("students.lang.inProgress", { n: inProgress.length })}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {inProgress
              .sort((a, b) => b.weightedAccuracy - a.weightedAccuracy)
              .map((topic) => (
                <span
                  key={`${topic.skill}-${topic.slug}`}
                  className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-white px-2 py-1 text-[10px] text-amber-950"
                  title={t("students.lang.weightedAccuracy", {
                    pct: Math.round(topic.weightedAccuracy),
                  })}
                >
                  <span
                    className={cn(
                      "rounded px-1 py-0.5 text-[9px] font-semibold uppercase",
                      SKILL_BADGE[topic.skill],
                    )}
                  >
                    {topic.skill.slice(0, 4)}
                  </span>
                  {topic.title || formatTopicLabel(topic.slug)}
                  <span className="text-amber-600">{Math.round(topic.weightedAccuracy)}%</span>
                </span>
              ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}

function historyPointToBand(point?: { band?: number | null; score?: number } | null): number | null {
  if (!point) return null
  if (typeof point.band === "number") return point.band
  if (typeof point.score === "number" && point.score > 0) return learnixScoreToIeltsBand(point.score)
  return null
}

function ProgressHistoryChart({ history }: { history: LanguageProfileHistory | null }) {
  const { t, locale } = useI18n()
  const tag = locale === "uz" ? "uz-UZ" : locale === "ru" ? "ru-RU" : "en-US"
  const chartData = useMemo(() => {
    if (!history?.overall?.length) return []
    return history.overall.map((point, i) => ({
      label: new Date(point.date).toLocaleDateString(tag, {
        month: "short",
        day: "numeric",
      }),
      grammar: historyPointToBand(history.grammar[i]),
      vocabulary: historyPointToBand(history.vocabulary[i]),
      speaking: historyPointToBand(history.speaking[i]),
      reading: historyPointToBand(history.reading?.[i]),
      listening: historyPointToBand(history.listening?.[i]),
      overall: historyPointToBand(point),
    }))
  }, [history, tag])

  if (!chartData.length) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
        {t("students.lang.historyEmpty")}
      </div>
    )
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
        <TrendingUp className="h-3.5 w-3.5" />
        {t("students.lang.bandHistory")}
      </p>
      <div className="h-52 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="label" tick={{ fontSize: 10 }} />
            <YAxis domain={[4, 9]} tick={{ fontSize: 10 }} width={28} tickCount={6} />
            <Tooltip
              contentStyle={{ fontSize: 12 }}
              formatter={(value: number) => [typeof value === "number" ? value.toFixed(1) : "—", ""]}
            />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <Line type="monotone" dataKey="grammar" stroke="#F59E0B" strokeWidth={2.5} dot={false} name={t("skill.grammar")} />
            <Line type="monotone" dataKey="vocabulary" stroke="#A855F7" strokeWidth={2.5} dot={false} name={t("skill.vocabulary")} />
            <Line type="monotone" dataKey="speaking" stroke="#0EA5E9" strokeWidth={2.5} dot={false} name={t("skill.speaking")} />
            <Line type="monotone" dataKey="reading" stroke="#10B981" strokeWidth={2} dot={false} name={t("skill.reading")} />
            <Line type="monotone" dataKey="listening" stroke="#6366F1" strokeWidth={2} dot={false} name={t("skill.listening")} />
            <Line type="monotone" dataKey="overall" stroke="#6D28D9" strokeWidth={3} dot={false} name={t("skill.overall")} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

interface StudentLanguageProfileSectionProps {
  student: Student
}

export function StudentLanguageProfileSection({ student }: StudentLanguageProfileSectionProps) {
  const { t } = useI18n()
  const [profile, setProfile] = useState<StudentLanguageProfile | null>(null)
  const [history, setHistory] = useState<LanguageProfileHistory | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(
    async (force = false) => {
      setError(null)
      try {
        const [profileData, historyData] = await Promise.all([
          studentsApi.languageProfile(student.id, force),
          studentsApi.languageProfileHistory(student.id),
        ])
        setProfile(profileData)
        setHistory(historyData)
      } catch {
        setError(t("students.lang.loadError"))
        setProfile(null)
        setHistory(null)
      }
    },
    [student.id, t],
  )

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    load()
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [load])

  const handleRefresh = async () => {
    setRefreshing(true)
    await load(true)
    setRefreshing(false)
  }

  const allTopics = useMemo(
    () => (profile ? collectAllTopics(profile) : []),
    [profile],
  )

  if (loading) {
    return <StudentLanguageProfileSkeleton />
  }

  if (error || !profile) {
    return (
      <section className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center">
        <p className="text-sm text-slate-500">{error ?? t("students.lang.noData")}</p>
        <Button variant="outline" size="sm" className="mt-3" onClick={() => load(true)}>
          {t("common.retry")}
        </Button>
      </section>
    )
  }

  const hasAnySkill =
    profile.grammar.hasData || profile.vocabulary.hasData || profile.speaking.hasData

  const recommendations = profile.recommendations ?? []

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-gradient-to-br from-white to-slate-50/80 p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-violet-600" />
            <h3 className="text-sm font-semibold text-slate-900">{t("students.lang.title")}</h3>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {t("students.lang.subtitle")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge className={confidenceClass(profile.overall.confidence)}>
            {t("students.lang.confidenceBadge", {
              label: t(
                profile.overall.confidence >= 0.8
                  ? "students.lang.confidence.high"
                  : profile.overall.confidence >= 0.5
                    ? "students.lang.confidence.medium"
                    : "students.lang.confidence.low",
              ),
            })}
          </Badge>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={handleRefresh}
            disabled={refreshing}
            title={t("students.lang.forceRecompute")}
          >
            <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
          </Button>
        </div>
      </div>

      {!hasAnySkill ? (
        <p className="rounded-lg border border-dashed border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-500">
          {t("students.lang.noActivity")}
        </p>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <IeltsEstimationCard profile={profile} />
            <OverallScoreCard profile={profile} />
          </div>
          <SkillProgressBarsBlock rows={buildLanguageSkillRows(profile, t)} />

          {profile.cefrProfile ? <CefrProfileGrid cefrProfile={profile.cefrProfile} /> : null}

          <LearnixLevelScale
            levelCoverage={profile.levelCoverage ?? {}}
            studentLevel={profile.overall.level}
            studentTopics={allTopics.filter((t) => t.skill === "grammar")}
          />

          <TopicsMasteryPanel topics={allTopics} />

          <div className="grid gap-4 lg:grid-cols-2">
            <ProgressHistoryChart history={history} />

            {profile.needsReviewTopics.length > 0 ? (
              <div className="rounded-xl border border-amber-100 bg-amber-50/50 p-4">
                <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {t("students.lang.needsReview", { n: profile.needsReviewTopics.length })}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {profile.needsReviewTopics.map((slug) => (
                    <span
                      key={slug}
                      className="rounded-md border border-amber-200 bg-white px-2 py-1 text-[10px] text-amber-950"
                    >
                      {formatTopicLabel(slug)}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
                {t("students.lang.noReviewTopics")}
              </div>
            )}
          </div>

          {recommendations.length > 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <Lightbulb className="h-3.5 w-3.5" />
                {t("students.lang.recommendations")}
              </p>
              <ul className="space-y-2">
                {recommendations.map((rec, i) => (
                  <li
                    key={`${rec.type}-${rec.topic ?? i}`}
                    className={cn(
                      "flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs",
                      priorityClass(rec.priority),
                    )}
                  >
                    <span className="flex items-center gap-1.5">
                      {rec.priority === "high" ? (
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      ) : null}
                      {recommendationLabel(rec, t)}
                    </span>
                    <Badge variant="outline" className="text-[10px] capitalize">
                      {t(
                        rec.priority === "high"
                          ? "students.lang.priority.high"
                          : rec.priority === "medium"
                            ? "students.lang.priority.medium"
                            : "students.lang.priority.low",
                      )}
                    </Badge>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {profile.ieltsRecommendation?.recommendedTopics?.length ? (
            <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-4">
              <p className="mb-2 text-xs font-semibold text-indigo-900">
                {t("students.lang.pathToBand", {
                  n: profile.ieltsRecommendation.nextBandTarget,
                })}
              </p>
              {profile.ieltsRecommendation.explanation ? (
                <p className="mb-3 text-[11px] text-indigo-800/80">
                  {profile.ieltsRecommendation.explanation}
                </p>
              ) : null}
              <div className="flex flex-wrap gap-1.5">
                {profile.ieltsRecommendation.recommendedTopics.map((topic) => (
                  <span
                    key={topic.topicId}
                    className="rounded-md border border-indigo-200 bg-white px-2 py-1 text-[10px] text-indigo-950"
                  >
                    {topic.name}
                    <span className="ml-1 text-indigo-600">{topic.masteryScore}%</span>
                  </span>
                ))}
              </div>
            </div>
          ) : null}

          {profile.speaking.hasData && profile.speaking.dimensions ? (
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
                {t("skill.speaking")}
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(
                  [
                    ["grammar", "skill.grammar"],
                    ["vocabulary", "skill.vocabulary"],
                    ["fluency", "skill.fluency"],
                    ["pronunciation", "skill.pronunciation"],
                  ] as const
                ).map(([key, labelKey]) => {
                  const val = profile.speaking.dimensions?.[key] ?? 0
                  const label = t(labelKey)
                  return (
                    <div key={key} className="rounded-lg bg-slate-50 px-3 py-2 text-center">
                      <p className="text-[10px] text-slate-500">{label}</p>
                      <p className={cn("text-lg font-bold tabular-nums", val > 0 ? scoreClass(val) : "text-slate-300")}>
                        {val > 0 ? val : "—"}
                      </p>
                    </div>
                  )
                })}
              </div>
            </div>
          ) : null}

          {profile.lastComputedAt ? (
            <p className="text-right text-[10px] text-slate-400">
              {t("students.lang.updated", {
                date: new Date(profile.lastComputedAt).toLocaleString(),
              })}
            </p>
          ) : null}
        </>
      )}
    </section>
  )
}
