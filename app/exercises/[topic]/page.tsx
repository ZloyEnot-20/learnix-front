"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { AppDatePicker } from "@/components/ui/app-date-picker"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  ArrowRight,
  ChevronLeft,
  Clock,
  Eye,
  Infinity,
  FileText,
  ListChecks,
  Send,
  Users,
} from "lucide-react"
import ExercisePreviewDialog from "@/components/exercises/exercise-preview-dialog"
import MaterialsGrid from "@/components/exercises/materials-grid"
import ExerciseTypeFilter, {
  type ExerciseTypeValue,
} from "@/components/exercises/exercise-type-filter"
import { getMaterialsForTopic } from "@/lib/grammar-materials"
import { getExercises, getTopicsMeta } from "@/lib/exercises-cache"
import {
  groupExercisesByTopic,
  buildTopicSummaries,
  topicTitle,
  type TopicMeta,
  type TopicSummary,
} from "@/lib/grammar-utils"
import type { GrammarExercise } from "@/lib/grammar-types"
import { exerciseMatchesType } from "@/lib/grammar-question-types"
import type { Group } from "@/lib/admin-storage"
import { getGroups, peekGroups } from "@/lib/admin-cache"
import { homeworkApi } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import { useToast } from "@/hooks/use-toast"
import { CardGridSkeleton } from "@/components/admin/skeletons"
import { cn } from "@/lib/utils"
import { selectableGroups } from "@/lib/entry-test-group"
import { useI18n } from "@/lib/i18n/i18n-provider"

const DIFFICULTY_META: Record<
  GrammarExercise["difficulty"],
  { label: string; cls: string; dot: string }
> = {
  easy: {
    label: "Easy",
    cls: "bg-emerald-50 text-emerald-700 ring-emerald-200/60",
    dot: "bg-emerald-500",
  },
  medium: {
    label: "Medium",
    cls: "bg-amber-50 text-amber-800 ring-amber-200/60",
    dot: "bg-amber-500",
  },
  hard: {
    label: "Hard",
    cls: "bg-rose-50 text-rose-700 ring-rose-200/60",
    dot: "bg-rose-500",
  },
  mixed: {
    label: "Mixed",
    cls: "bg-violet-50 text-violet-700 ring-violet-200/60",
    dot: "bg-violet-500",
  },
}

const LEVEL_PALETTE: Record<string, string> = {
  A1: "bg-emerald-100 text-emerald-700 ring-emerald-200/70",
  A2: "bg-lime-100 text-lime-800 ring-lime-200/70",
  B1: "bg-sky-100 text-sky-700 ring-sky-200/70",
  B2: "bg-amber-100 text-amber-800 ring-amber-200/70",
  C1: "bg-rose-100 text-rose-700 ring-rose-200/70",
  C2: "bg-purple-100 text-purple-700 ring-purple-200/70",
}

function levelBadgeClass(level: string): string {
  const key = level.split(/[-–]/)[0].trim().toUpperCase()
  return LEVEL_PALETTE[key] ?? "bg-slate-100 text-slate-700 ring-slate-200/70"
}

function prettifySubtopic(subtopic: string): string {
  return subtopic
    .split("-")
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ")
}

export default function ExercisesTopicPage() {
  const params = useParams<{ topic: string }>()
  const topic = params?.topic
  const router = useRouter()
  const { user } = useAuth()
  const { toast } = useToast()
  const { t } = useI18n()

  const canAssign = user ? user.type !== "student" : false

  const [allExercises, setAllExercises] = useState<GrammarExercise[]>([])
  const [topicsMeta, setTopicsMeta] = useState<TopicMeta[]>([])
  const [groups, setGroups] = useState<Group[]>(() => selectableGroups(peekGroups() ?? []))
  const [assignTarget, setAssignTarget] = useState<GrammarExercise | null>(null)
  const [previewTarget, setPreviewTarget] = useState<GrammarExercise | null>(null)
  const [view, setView] = useState<"list" | "materials">("list")
  const [typeFilter, setTypeFilter] = useState<ExerciseTypeValue>("all")
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    Promise.all([getExercises(), getTopicsMeta()])
      .then(([ex, metas]) => {
        if (cancelled) return
        setAllExercises(ex)
        setTopicsMeta(metas)
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Only staff can assign homework, so only they need the group list.
  useEffect(() => {
    if (!canAssign) return
    getGroups()
      .then((loaded) => setGroups(selectableGroups(loaded)))
      .catch(() => {})
  }, [canAssign])

  const exercises = useMemo(
    () => allExercises.filter((e) => e.topic === topic),
    [allExercises, topic],
  )

  const summary = useMemo<TopicSummary | null>(() => {
    if (!topic) return null
    if (exercises.length > 0) {
      return groupExercisesByTopic(exercises)[0] ?? null
    }
    return (
      buildTopicSummaries(allExercises, topicsMeta).find((t) => t.topic === topic) ?? null
    )
  }, [exercises, allExercises, topicsMeta, topic])

  const visibleExercises = useMemo(
    () =>
      typeFilter === "all"
        ? exercises
        : exercises.filter((e) => exerciseMatchesType(e, typeFilter)),
    [exercises, typeFilter],
  )

  if (!topic) return null

  const title = summary?.title ?? topicTitle(topic)
  const totalCount = exercises.length
  const visibleCount = visibleExercises.length
  const isComingSoon = summary?.comingSoon ?? false
  const materials = getMaterialsForTopic(topic)
  const hasMaterials = materials.length > 0

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5">
          <Button
            asChild
            variant="outline"
            size="sm"
            className="gap-1.5 border-slate-300 bg-white text-slate-700 shadow-sm hover:bg-slate-50 hover:text-slate-900"
          >
            <Link href="/exercises">
              <ChevronLeft className="h-4 w-4" />
              {t("appExercises.allTopics")}
            </Link>
          </Button>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">{title}</h1>
          {summary && (
            <p className="mt-1 text-sm text-slate-500">
              {t("appExercises.summaryLine", {
                exercises: summary.exerciseCount,
                questions: summary.questionCount,
                levels: summary.levels.join(", "),
              })}
            </p>
          )}

          {hasMaterials && (
            <div className="mt-4">
              <button
                type="button"
                onClick={() => setView((v) => (v === "materials" ? "list" : "materials"))}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-sm font-medium transition-colors",
                  view === "materials"
                    ? "border-slate-900 bg-slate-900 text-white shadow-sm"
                    : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50",
                )}
              >
                <FileText className="h-4 w-4" />
                {view === "materials" ? t("appExercises.backToExercises") : t("appExercises.materials")}
                {view !== "materials" && (
                  <span className="ml-1 rounded-full bg-slate-200 px-1.5 text-[10px] font-semibold tabular-nums text-slate-700">
                    {materials.length}
                  </span>
                )}
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-4">
        {view === "materials" ? (
          <MaterialsGrid materials={materials} />
        ) : loading && exercises.length === 0 ? (
          <CardGridSkeleton count={4} columns={2} />
        ) : (
          <>
        {exercises.length > 0 && (
          <div className="space-y-3">
            <h2 className="text-xl font-bold text-slate-900">
              {typeFilter === "all"
                ? t("appExercises.allExercises", { n: totalCount, title })
                : t("appExercises.filteredExercises", { n: visibleCount, title })}
            </h2>
            <ExerciseTypeFilter
              exercises={exercises}
              value={typeFilter}
              onChange={setTypeFilter}
            />
          </div>
        )}

        {exercises.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-12 text-center">
            <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-200 to-amber-400 ring-1 ring-amber-300/50">
              <span className="text-2xl" aria-hidden>
                📁
              </span>
            </div>
            <p className="mt-3 font-semibold text-slate-900">
              {isComingSoon ? t("appExercises.comingSoon") : t("appExercises.noInTopic")}
            </p>
            <p className="mt-1 mx-auto max-w-md text-sm text-slate-500">
              {summary?.description ?? t("appExercises.noInTopicHint")}
            </p>
            <Button
              asChild
              variant="outline"
              size="sm"
              className="mt-4 gap-1.5 border-slate-300 bg-white text-slate-700 shadow-sm hover:bg-slate-50 hover:text-slate-900"
            >
              <Link href="/exercises">
                <ChevronLeft className="h-4 w-4" />
                {t("appExercises.backAllTopics")}
              </Link>
            </Button>
          </div>
        ) : visibleExercises.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-12 text-center">
            <p className="font-semibold text-slate-900">{t("appExercises.noOfType")}</p>
            <p className="mt-1 mx-auto max-w-md text-sm text-slate-500">
              {t("appExercises.noOfTypeHint")}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setTypeFilter("all")}
              className="mt-4 gap-1.5 border-slate-300 bg-white text-slate-700 shadow-sm hover:bg-slate-50 hover:text-slate-900"
            >
              {t("appExercises.showAllTypes")}
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
            {visibleExercises.map((ex) => {
              const diffBase = DIFFICULTY_META[ex.difficulty]
              const diff = diffBase
                ? { ...diffBase, label: t(`appExercises.difficulty.${ex.difficulty}`) }
                : diffBase
              const levelCls = levelBadgeClass(ex.level)
              return (
                <Card
                  key={ex.id}
                  className="group h-full overflow-hidden border-slate-200/80 transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md"
                >
                  <CardContent className="flex h-full flex-col gap-3 p-4 sm:gap-4 sm:p-5">
                    <div className="flex items-start justify-between gap-3">
                      <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wider text-slate-600">
                        {prettifySubtopic(ex.subtopic)}
                      </span>
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ring-1",
                          levelCls,
                        )}
                      >
                        {ex.level}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <h3 className="text-base font-bold leading-snug text-slate-900 sm:text-lg">
                        {ex.title}
                      </h3>
                      <p className="line-clamp-3 text-sm leading-relaxed text-slate-600">
                        {ex.description}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                      <span className="inline-flex items-center gap-1 rounded-lg bg-slate-50 px-2 py-1 text-xs font-medium text-slate-700">
                        <ListChecks className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span className="tabular-nums">{ex.totalQuestions}</span>
                        <span className="hidden text-slate-500 sm:inline">{t("common.questions")}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-lg bg-slate-50 px-2 py-1 text-xs font-medium text-slate-700">
                        <Clock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span className="tabular-nums">{ex.estimatedTime}</span>
                        <span className="text-slate-500">{t("common.minutes")}</span>
                      </span>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1",
                          diff.cls,
                        )}
                      >
                        <span className={cn("h-1.5 w-1.5 rounded-full", diff.dot)} />
                        {diff.label}
                      </span>
                    </div>

                    <div className="mt-auto flex flex-col gap-2 pt-1">
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <Button
                          onClick={() => router.push(`/exercises/${topic}/${ex.slug}`)}
                          className="h-9 w-full gap-1.5 bg-blue-500 text-white hover:bg-blue-600 sm:flex-1"
                        >
                          {t("common.start")}
                          <ArrowRight className="h-4 w-4" />
                        </Button>
                        {canAssign && (
                          <Button
                            variant="outline"
                            onClick={() => setPreviewTarget(ex)}
                            className="h-9 w-full gap-1.5 sm:w-auto"
                          >
                            <Eye className="h-4 w-4" />
                            {t("appExercises.preview")}
                          </Button>
                        )}
                      </div>
                      {canAssign && (
                        <Button
                          variant="outline"
                          onClick={() => setAssignTarget(ex)}
                          className="h-9 w-full gap-1.5"
                        >
                          <Send className="h-4 w-4" />
                          {t("appExercises.assign")}
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        )}
          </>
        )}
      </div>

      <AssignDialog
        exercise={assignTarget}
        groups={groups}
        open={!!assignTarget}
        onOpenChange={(open) => !open && setAssignTarget(null)}
        onAssigned={() => {
          toast({ title: t("appExercises.assignedToast") })
          setAssignTarget(null)
        }}
        createdByName={user?.name ?? "Admin"}
      />

      <ExercisePreviewDialog
        exercise={previewTarget}
        open={!!previewTarget}
        onOpenChange={(open) => !open && setPreviewTarget(null)}
      />
    </div>
  )
}

function AssignDialog({
  exercise,
  groups,
  open,
  onOpenChange,
  onAssigned,
  createdByName,
}: {
  exercise: GrammarExercise | null
  groups: Group[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onAssigned: () => void
  createdByName: string
}) {
  const { t } = useI18n()
  const { toast } = useToast()
  const [groupId, setGroupId] = useState<string>("")
  const [dueDate, setDueDate] = useState<string>("")
  const [unlimited, setUnlimited] = useState<boolean>(true)
  const [timeLimit, setTimeLimit] = useState<string>("20")
  const [assigning, setAssigning] = useState(false)

  useEffect(() => {
    if (!open) return
    setGroupId("")
    setUnlimited(true)
    setTimeLimit(String(exercise?.estimatedTime ?? 20))
    setDueDate(
      new Date(Date.now() + 1000 * 60 * 60 * 24 * 3).toISOString().slice(0, 10),
    )
  }, [open, exercise])

  const submit = async () => {
    if (!exercise) return
    if (!groupId) {
      toast({ title: t("appExercises.pickGroup"), variant: "destructive" })
      return
    }
    if (!dueDate) {
      toast({ title: t("appExercises.pickDue"), variant: "destructive" })
      return
    }
    const parsedLimit = Number.parseInt(timeLimit, 10)
    if (!unlimited && (!Number.isFinite(parsedLimit) || parsedLimit <= 0)) {
      toast({ title: t("appExercises.validTime"), variant: "destructive" })
      return
    }
    setAssigning(true)
    try {
      await homeworkApi.create({
        title: exercise.title,
        description: exercise.description,
        subject: "grammar",
        groupId,
        dueAt: new Date(dueDate).toISOString(),
        estimatedMinutes: Math.max(1, exercise.estimatedTime),
        createdBy: createdByName,
        exerciseSlug: exercise.slug,
        timeLimitMinutes: unlimited ? undefined : parsedLimit,
      })
      onAssigned()
    } catch (err) {
      toast({
        title: t("appExercises.couldNotAssign"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setAssigning(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Send className="h-4 w-4 text-slate-500" />
            {t("appExercises.assignTitle")}
          </DialogTitle>
          <DialogDescription>
            {exercise ? (
              <>
                <span className="font-medium text-slate-900">{exercise.title}</span>
                <span className="text-slate-500"> · {t("appExercises.nQuestions", { n: exercise.totalQuestions })}</span>
              </>
            ) : (
              t("appExercises.assignPick")
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>{t("appExercises.groupRequired")}</Label>
            <Select value={groupId} onValueChange={setGroupId}>
              <SelectTrigger>
                <SelectValue placeholder={groups.length === 0 ? t("exercises.noGroupsYet") : t("appExercises.pickGroup")} />
              </SelectTrigger>
              <SelectContent>
                {groups.map((g) => (
                  <SelectItem key={g.id} value={g.id}>
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-slate-400" />
                      {g.name}
                      <span className="text-xs text-slate-500">
                        · {t("appExercises.nStudents", { n: g.studentIds.length })}
                      </span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="assign-due">{t("appExercises.dueRequired")}</Label>
            <AppDatePicker
              id="assign-due"
              value={dueDate}
              onChange={setDueDate}
              aria-label={t("appExercises.dueRequired")}
            />
          </div>

          <div className="space-y-1.5">
            <Label>{t("appExercises.timeLimit")}</Label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setUnlimited((v) => !v)}
                aria-pressed={unlimited}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                  unlimited
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                    : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50",
                )}
              >
                <Infinity className="h-3.5 w-3.5" />
                {t("appExercises.unlimited")}
              </button>
              {!unlimited && (
                <div className="flex items-center gap-1.5">
                  <div className="relative">
                    <Clock className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <Input
                      type="number"
                      min={1}
                      value={timeLimit}
                      onChange={(e) => setTimeLimit(e.target.value)}
                      className="h-9 w-24 pl-8"
                    />
                  </div>
                  <span className="text-xs text-slate-500">{t("appExercises.minutesUnit")}</span>
                </div>
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              {unlimited
                ? t("appExercises.unlimitedHint")
                : t("appExercises.countdownHint")}
            </p>
          </div>
        </div>
        <DialogFooter className="flex-row justify-end gap-2 sm:space-x-0">
          <Button
            onClick={submit}
            loading={assigning}
            disabled={groups.length === 0}
            className="bg-blue-500 hover:bg-blue-600 gap-1.5"
          >
            <Send className="h-4 w-4" />
            {t("appExercises.assign")}
          </Button>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
