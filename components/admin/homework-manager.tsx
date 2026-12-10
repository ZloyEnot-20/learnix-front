"use client"

import { Fragment, useCallback, useEffect, useMemo, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { AppDatePicker } from "@/components/ui/app-date-picker"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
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
  AlertTriangle,
  BarChart3,
  BookMarked,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock,
  Filter,
  GraduationCap,
  Infinity,
  Headphones,
  History,
  Mic,
  PenTool,
  PlayCircle,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react"
import type {
  Group,
  HomeworkAssignment,
  HomeworkSubmission,
  Student,
  Subject,
} from "@/lib/admin-storage"
import { groupMemberCount } from "@/lib/admin-storage"
import { useAdminData } from "@/lib/admin-data-context"
import { useBranchOptional } from "@/lib/branch-context"
import { TableSkeleton } from "./skeletons"
import { homeworkApi } from "@/lib/api"
import {
  dueDateToEndOfDayIso,
  endOfDueDay,
  isHomeworkPast,
} from "@/lib/homework-dates"
import type { GrammarExercise } from "@/lib/grammar-types"
import { groupExercisesByTopic } from "@/lib/grammar-utils"
import { useToast } from "@/hooks/use-toast"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { cn } from "@/lib/utils"
import { HomeworkStudentResults } from "./homework-student-results"
import ExerciseStatsPanel from "./exercise-stats-panel"
import { selectableGroups } from "@/lib/entry-test-group"
import { isPodcastHomework, PODCAST_SUBJECT_COLOR } from "@/lib/podcast-data"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { getOrgNowMs, orgTodayDateString } from "@/lib/org-time"

const DIFFICULTY_CLS: Record<GrammarExercise["difficulty"], string> = {
  easy: "bg-emerald-100 text-emerald-700",
  medium: "bg-amber-100 text-amber-800",
  hard: "bg-rose-100 text-rose-700",
  mixed: "bg-violet-100 text-violet-700",
}

const SUBJECT_ICONS: Record<Subject, { icon: typeof BookOpen; color: string }> = {
  reading: { icon: BookOpen, color: "#c1bffd" },
  listening: { icon: Headphones, color: "#ffcc3e" },
  writing: { icon: PenTool, color: "#a7e237" },
  speaking: { icon: Mic, color: "#9fcffb" },
  grammar: { icon: GraduationCap, color: "#fcd5a4" },
  vocabulary: { icon: BookMarked, color: "#d8b4fe" },
}

function homeworkSubjectMeta(
  homework: HomeworkAssignment,
  t: (key: string, vars?: Record<string, string | number>) => string,
) {
  if (isPodcastHomework(homework.subject, homework.exerciseSlug)) {
    return { label: t("homework.subject.podcast"), icon: Headphones, color: PODCAST_SUBJECT_COLOR }
  }
  const base = SUBJECT_ICONS[homework.subject]
  if (base) {
    return { ...base, label: t(`homework.subject.${homework.subject}`) }
  }
  return {
    label: t("homework.subject.other"),
    icon: ClipboardList,
    color: "#e2e8f0",
  }
}

interface HwRow {
  homework: HomeworkAssignment
  group?: Group
  total: number
  pending: number
  in_progress: number
  submitted: number
  graded: number
  cheating: number
  done: number
  pct: number
  isPast: boolean
}

interface HomeworkManagerProps {
  createdByName: string
  canCreate?: boolean
  onChanged?: () => void
}

export default function HomeworkManager({
  createdByName,
  canCreate = true,
  onChanged,
}: HomeworkManagerProps) {
  const { t } = useI18n()
  const { toast } = useToast()
  const { students, groups, exercises: grammarExercises } = useAdminData()
  const assignableGroups = useMemo(() => selectableGroups(groups), [groups])
  const [homework, setHomework] = useState<HomeworkAssignment[]>([])
  const [submissions, setSubmissions] = useState<HomeworkSubmission[]>([])

  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [showStats, setShowStats] = useState(false)
  const [assigning, setAssigning] = useState(false)
  const [removingId, setRemovingId] = useState<string | null>(null)
  const [pendingRemove, setPendingRemove] = useState<HomeworkAssignment | null>(null)

  const [search, setSearch] = useState("")
  const [groupFilter, setGroupFilter] = useState<string>("all")
  const [subjectFilter, setSubjectFilter] = useState<"all" | Subject>("all")

  const [assignForm, setAssignForm] = useState<{
    groupId: string
    dueDate: string
    subject: Subject
    topic: string
    exerciseSlugs: string[]
    unlimited: boolean
    timeLimitMinutes: string
  }>({
    groupId: "",
    dueDate: defaultDueDate(),
    subject: "grammar",
    topic: "",
    exerciseSlugs: [],
    unlimited: true,
    timeLimitMinutes: "20",
  })

  const branchId = useBranchOptional()?.branchId ?? null

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      const check = await homeworkApi.check()
      setHomework(check.assignments)
      setSubmissions(check.records)
    } catch {
      toast({
        title: t("homework.toast.loadFailed"),
        description: t("homework.common.backendRunning"),
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }, [t, toast])

  useEffect(() => {
    void refresh()
  }, [branchId, refresh])

  const grammarTopics = useMemo(
    () => groupExercisesByTopic(grammarExercises).filter((t) => t.category === "grammar"),
    [grammarExercises],
  )

  const speakingTopics = useMemo(
    () => groupExercisesByTopic(grammarExercises).filter((t) => t.category === "speaking"),
    [grammarExercises],
  )

  const assignableTopics = assignForm.subject === "speaking" ? speakingTopics : grammarTopics

  const topicExerciseList = useMemo(() => {
    if (!assignForm.topic) return []
    return grammarExercises.filter((e) => e.topic === assignForm.topic)
  }, [grammarExercises, assignForm.topic])

  const toggleExercise = (slug: string) => {
    setAssignForm((prev) => {
      const has = prev.exerciseSlugs.includes(slug)
      return {
        ...prev,
        exerciseSlugs: has
          ? prev.exerciseSlugs.filter((s) => s !== slug)
          : [...prev.exerciseSlugs, slug],
      }
    })
  }

  const selectAllInTopic = () => {
    setAssignForm((prev) => ({
      ...prev,
      exerciseSlugs: topicExerciseList.map((e) => e.slug),
    }))
  }

  const clearExerciseSelection = () => {
    setAssignForm((prev) => ({ ...prev, exerciseSlugs: [] }))
  }

  const hwRows: HwRow[] = useMemo(() => {
    const now = getOrgNowMs()
    return homework.map((hw) => {
      const subs = submissions.filter((s) => s.homeworkId === hw.id)
      const total = subs.length
      const c = { pending: 0, in_progress: 0, submitted: 0, graded: 0 }
      for (const s of subs) {
        const key = s.status === "paused" ? "in_progress" : s.status
        if (key in c) c[key as keyof typeof c] += 1
      }
      const cheating = subs.filter(
        (s) =>
          s.integrityStatus === "cheating_detected" || s.attempt?.failedDueToCheating,
      ).length
      const done = c.submitted + c.graded
      const pct = total > 0 ? Math.round((done / total) * 100) : 0
      return {
        homework: hw,
        group: groups.find((g) => g.id === hw.groupId),
        total,
        pending: c.pending,
        in_progress: c.in_progress,
        submitted: c.submitted,
        graded: c.graded,
        cheating,
        done,
        pct,
        isPast: isHomeworkPast(hw, subs, now),
      }
    })
  }, [homework, submissions, groups])

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase()
    return hwRows
      .filter((r) => (groupFilter === "all" ? true : r.homework.groupId === groupFilter))
      .filter((r) => (subjectFilter === "all" ? true : r.homework.subject === subjectFilter))
      .filter((r) => {
        if (!q) return true
        return (
          r.homework.title.toLowerCase().includes(q) ||
          (r.group?.name.toLowerCase().includes(q) ?? false)
        )
      })
  }, [hwRows, search, groupFilter, subjectFilter])

  const activeRows = useMemo(
    () =>
      filteredRows
        .filter((r) => !r.isPast)
        .sort((a, b) => new Date(b.homework.createdAt).getTime() - new Date(a.homework.createdAt).getTime()),
    [filteredRows],
  )

  const historyRows = useMemo(
    () =>
      filteredRows
        .filter((r) => r.isPast)
        .sort((a, b) => new Date(b.homework.dueAt).getTime() - new Date(a.homework.dueAt).getTime()),
    [filteredRows],
  )

  const totals = useMemo(() => {
    const c = { total: submissions.length, pending: 0, in_progress: 0, submitted: 0, graded: 0, cheating: 0 }
    for (const s of submissions) {
      const key = s.status === "paused" ? "in_progress" : s.status
      if (key in c) c[key as keyof typeof c] += 1
      if (s.integrityStatus === "cheating_detected" || s.attempt?.failedDueToCheating) {
        c.cheating += 1
      }
    }
    return c
  }, [submissions])

  const groupStats = useMemo(() => {
    return assignableGroups.map((g) => {
      const groupRows = hwRows.filter((r) => r.homework.groupId === g.id)
      const total = groupRows.reduce((acc, r) => acc + r.total, 0)
      const done = groupRows.reduce((acc, r) => acc + r.done, 0)
      const pending = groupRows.reduce((acc, r) => acc + r.pending + r.in_progress, 0)
      const pct = total > 0 ? Math.round((done / total) * 100) : 0
      const activeCount = groupRows.filter((r) => !r.isPast).length
      return { group: g, total, done, pending, pct, activeCount }
    })
  }, [assignableGroups, hwRows])

  const submit = async () => {
    if (!assignForm.groupId) {
      toast({ title: t("homework.toast.pickGroup"), variant: "destructive" })
      return
    }
    if (!assignForm.dueDate) {
      toast({ title: t("homework.toast.pickDueDate"), variant: "destructive" })
      return
    }
    if (!assignForm.topic) {
      toast({ title: t("homework.toast.pickTopic"), variant: "destructive" })
      return
    }
    if (assignForm.exerciseSlugs.length === 0) {
      toast({ title: t("homework.toast.selectExercise"), variant: "destructive" })
      return
    }
    const parsedLimit = Number.parseInt(assignForm.timeLimitMinutes, 10)
    if (!assignForm.unlimited && (!Number.isFinite(parsedLimit) || parsedLimit <= 0)) {
      toast({ title: t("homework.toast.validTimeLimit"), variant: "destructive" })
      return
    }
    const timeLimitMinutes = assignForm.unlimited ? undefined : parsedLimit
    const dueIso = dueDateToEndOfDayIso(assignForm.dueDate)
    const exercises = assignForm.exerciseSlugs
      .map((slug) => grammarExercises.find((e) => e.slug === slug))
      .filter((e): e is GrammarExercise => Boolean(e))
    setAssigning(true)
    try {
      await Promise.all(
        exercises.map((ex) =>
          homeworkApi.create({
            title: ex.title,
            description: ex.description,
            subject: assignForm.subject,
            groupId: assignForm.groupId,
            dueAt: dueIso,
            estimatedMinutes: Math.max(1, ex.estimatedTime),
            createdBy: createdByName,
            exerciseSlug: ex.slug,
            timeLimitMinutes,
          }),
        ),
      )
      const count = exercises.length
      const groupName =
        assignableGroups.find((g) => g.id === assignForm.groupId)?.name ?? ""
      toast({
        title:
          count === 1
            ? t("homework.toast.assignedOne", { group: groupName })
            : t("homework.toast.assignedOther", { n: count, group: groupName }),
      })
      setShowCreate(false)
      setAssignForm({
        groupId: "",
        dueDate: defaultDueDate(),
        subject: "grammar",
        topic: "",
        exerciseSlugs: [],
        unlimited: true,
        timeLimitMinutes: "20",
      })
      await refresh()
      onChanged?.()
    } catch (err) {
      toast({
        title: t("homework.toast.assignFailed"),
        description: err instanceof Error ? err.message : t("homework.common.pleaseTryAgain"),
        variant: "destructive",
      })
    } finally {
      setAssigning(false)
    }
  }

  const requestRemove = (hw: HomeworkAssignment) => {
    setPendingRemove(hw)
  }

  const confirmRemove = async () => {
    if (!pendingRemove) return
    setRemovingId(pendingRemove.id)
    try {
      await homeworkApi.remove(pendingRemove.id)
      setPendingRemove(null)
      await refresh()
      onChanged?.()
    } catch (err) {
      toast({
        title: t("homework.toast.deleteFailed"),
        description: err instanceof Error ? err.message : t("homework.common.pleaseTryAgain"),
        variant: "destructive",
      })
    } finally {
      setRemovingId(null)
    }
  }

  const subjectFilters: Array<{ key: "all" | Subject; label: string }> = useMemo(
    () => [
      { key: "all", label: t("homework.subject.all") },
      { key: "reading", label: t("homework.subject.reading") },
      { key: "listening", label: t("homework.subject.listening") },
      { key: "writing", label: t("homework.subject.writing") },
      { key: "speaking", label: t("homework.subject.speaking") },
      { key: "grammar", label: t("homework.subject.grammar") },
      { key: "vocabulary", label: t("homework.subject.vocabulary") },
    ],
    [t],
  )

  const activeCountTotal = hwRows.filter((r) => !r.isPast).length
  const pastCountTotal = hwRows.filter((r) => r.isPast).length

  return (
    <>
      <div className="space-y-6">
        <div>
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">{t("homework.manager.statusTitle")}</h2>
              <p className="text-xs text-slate-500">
                {t("homework.manager.summary", { count: homework.length, subs: totals.total })}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={() => setShowStats(true)}
                className="gap-1.5"
              >
                <BarChart3 className="h-4 w-4" />
                {t("homework.manager.statistics")}
              </Button>
              <Button
                variant="outline"
                onClick={() => setShowHistory(true)}
                disabled={pastCountTotal === 0}
                className="gap-1.5"
              >
                <History className="h-4 w-4" />
                {t("homework.manager.submissionsHistory")}
                {pastCountTotal > 0 && (
                  <span className="ml-1 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-slate-100 px-1.5 text-[11px] font-semibold text-slate-700">
                    {pastCountTotal}
                  </span>
                )}
              </Button>
              {canCreate ? (
                <Button
                  onClick={() => setShowCreate(true)}
                  disabled={groups.length === 0 || grammarExercises.length === 0}
                  className="gap-1.5 bg-primary hover:bg-primary/90"
                >
                  <Plus className="h-4 w-4" />
                  {t("homework.manager.assignHomework")}
                </Button>
              ) : null}
            </div>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Stat
              icon={PlayCircle}
              label={t("homework.manager.statActiveTests")}
              value={String(activeCountTotal)}
              accent="bg-sky-50 text-sky-700"
            />
            <Stat
              icon={History}
              label={t("homework.manager.statPastTests")}
              value={String(pastCountTotal)}
              accent="bg-slate-100 text-slate-700"
            />
            <Stat
              icon={Clock}
              label={t("homework.manager.statPending")}
              value={String(totals.pending + totals.in_progress)}
              accent="bg-amber-50 text-amber-700"
            />
            <Stat
              icon={CheckCircle2}
              label={t("homework.manager.statGraded")}
              value={String(totals.graded)}
              accent="bg-emerald-50 text-emerald-700"
            />
          </div>
        </div>

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle>{t("homework.manager.byGroup")}</CardTitle>
                <CardDescription>{t("homework.manager.byGroupHint")}</CardDescription>
              </div>
              {groupFilter !== "all" && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setGroupFilter("all")}
                  className="gap-1.5 text-xs"
                >
                  <X className="h-3.5 w-3.5" />
                  {t("homework.manager.showAllGroups")}
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {groupStats.length === 0 ? (
              <p className="text-sm text-slate-500">{t("homework.common.noGroupsYet")}</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {groupStats.map(({ group, total, done, pending, pct, activeCount }) => {
                  const isSelected = groupFilter === group.id
                  const isDimmed = groupFilter !== "all" && !isSelected
                  return (
                    <button
                      key={group.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setGroupFilter(isSelected ? "all" : group.id)}
                      className={cn(
                        "group relative overflow-hidden rounded-2xl border p-4 text-left transition-all",
                        isSelected
                          ? "border-slate-900 bg-gradient-to-br from-slate-900/[0.04] to-emerald-100/40 ring-2 ring-slate-900 ring-offset-2 shadow-md"
                          : "border-slate-200 bg-white hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-sm",
                        isDimmed && "opacity-60",
                      )}
                    >
                      {isSelected && (
                        <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-white shadow-sm">
                          <CheckCircle2 className="h-3 w-3" />
                          {t("homework.manager.selected")}
                        </span>
                      )}
                      <div className={cn("flex items-start justify-between gap-2", isSelected && "pr-20")}>
                        <h3 className="truncate font-semibold text-slate-900">{group.name}</h3>
                        {!isSelected && (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                            {t("homework.manager.pctDone", { pct })}
                          </span>
                        )}
                      </div>
                      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-emerald-500 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="mt-3 grid grid-cols-4 gap-2 text-xs">
                        <Mini label={t("homework.manager.miniActive")} value={String(activeCount)} cls="text-sky-700" />
                        <Mini label={t("homework.manager.miniSubs")} value={String(total)} cls="text-slate-700" />
                        <Mini label={t("homework.manager.miniDone")} value={String(done)} cls="text-emerald-700" />
                        <Mini
                          label={t("homework.manager.miniPending")}
                          value={String(pending)}
                          cls={pending > 0 ? "text-amber-700" : "text-slate-400"}
                        />
                      </div>
                      {isSelected && (
                        <div className="mt-3 flex items-center gap-1.5 text-[11px] font-medium text-slate-700">
                          <Filter className="h-3 w-3" />
                          {t("homework.manager.filteringByGroup")}
                        </div>
                      )}
                    </button>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <CardTitle className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="flex h-6 w-6 items-center justify-center rounded-md bg-sky-50 text-sky-700">
                      <PlayCircle className="h-3.5 w-3.5" />
                    </span>
                    {t("homework.manager.activeTests")}
                  </span>
                  {groupFilter !== "all" && (
                    <GroupChip
                      name={groups.find((g) => g.id === groupFilter)?.name ?? t("homework.common.group")}
                      onClear={() => setGroupFilter("all")}
                    />
                  )}
                </CardTitle>
                <CardDescription>{t("homework.manager.activeTestsHint")}</CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                <div className="relative w-full sm:w-56">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t("homework.manager.searchPlaceholder")}
                    className="pl-9"
                  />
                </div>
                <Select value={subjectFilter} onValueChange={(v) => setSubjectFilter(v as typeof subjectFilter)}>
                  <SelectTrigger className="w-36">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {subjectFilters.map((f) => (
                      <SelectItem key={f.key} value={f.key}>
                        {f.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <TableSkeleton rows={5} columns={5} />
            ) : (
              <HomeworkTable
                rows={activeRows}
                students={students}
                groups={groups}
                submissions={submissions}
                emptyTitle={t("homework.manager.emptyActive")}
                emptyHint={
                  groups.length === 0
                    ? t("homework.manager.emptyActiveHintNoGroup")
                    : t("homework.manager.emptyActiveHint")
                }
                onChanged={() => {
                  refresh()
                  onChanged?.()
                }}
                onDelete={requestRemove}
                deletingId={removingId}
                mode="active"
              />
            )}
          </CardContent>
        </Card>
      </div>

      {/* Submissions history dialog */}
      <Dialog open={showHistory} onOpenChange={setShowHistory}>
        <DialogContent className="!max-w-5xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-100 text-slate-700">
                <History className="h-4 w-4" />
              </span>
              {t("homework.manager.historyTitle")}
            </DialogTitle>
            <DialogDescription>
              {t("homework.manager.historyDesc", { n: historyRows.length, total: pastCountTotal })}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-2">
            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("homework.manager.searchPlaceholder")}
                className="pl-9"
              />
            </div>
            <Select value={groupFilter} onValueChange={setGroupFilter}>
              <SelectTrigger className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("homework.common.allGroups")}</SelectItem>
                {assignableGroups.map((g) => (
                  <SelectItem key={g.id} value={g.id}>
                    {g.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={subjectFilter} onValueChange={(v) => setSubjectFilter(v as typeof subjectFilter)}>
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {subjectFilters.map((f) => (
                  <SelectItem key={f.key} value={f.key}>
                    {f.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="max-h-[60vh] overflow-auto">
            <HomeworkTable
              rows={historyRows}
              students={students}
              groups={groups}
              submissions={submissions}
              emptyTitle={t("homework.manager.emptyHistory")}
              emptyHint={t("homework.manager.emptyHistoryHint")}
              onChanged={() => {
                refresh()
                onChanged?.()
              }}
              onDelete={requestRemove}
              deletingId={removingId}
              mode="history"
            />
          </div>
        </DialogContent>
      </Dialog>

      {/* Assign homework dialog */}
      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="!max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle>{t("homework.assign.title")}</DialogTitle>
            <DialogDescription>{t("homework.assign.description")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 overflow-y-auto pr-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{t("homework.assign.groupRequired")}</Label>
                <Select
                  value={assignForm.groupId}
                  onValueChange={(v) => setAssignForm((p) => ({ ...p, groupId: v }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t("homework.common.pickGroup")} />
                  </SelectTrigger>
                  <SelectContent>
                    {assignableGroups.map((g) => (
                      <SelectItem key={g.id} value={g.id}>
                        {g.name}{" "}
                        <span className="text-xs text-slate-500">
                          {t("homework.assign.studentsSuffix", {
                            n: groupMemberCount(students, g.id),
                          })}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hw-due">{t("homework.assign.dueDateRequired")}</Label>
                <AppDatePicker
                  id="hw-due"
                  value={assignForm.dueDate}
                  onChange={(dueDate) => setAssignForm((p) => ({ ...p, dueDate }))}
                  aria-label={t("homework.assign.dueDateRequired")}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>{t("homework.assign.timeLimit")}</Label>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAssignForm((p) => ({ ...p, unlimited: !p.unlimited }))}
                  aria-pressed={assignForm.unlimited}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                    assignForm.unlimited
                      ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                      : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50",
                  )}
                >
                  <Infinity className="h-3.5 w-3.5" />
                  {t("homework.assign.unlimited")}
                </button>
                {!assignForm.unlimited && (
                  <div className="flex items-center gap-1.5">
                    <div className="relative">
                      <Clock className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <Input
                        type="number"
                        min={1}
                        value={assignForm.timeLimitMinutes}
                        onChange={(e) =>
                          setAssignForm((p) => ({ ...p, timeLimitMinutes: e.target.value }))
                        }
                        className="h-9 w-24 pl-8"
                      />
                    </div>
                    <span className="text-xs text-slate-500">{t("homework.common.minutes")}</span>
                  </div>
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                {assignForm.unlimited
                  ? t("homework.assign.unlimitedHint")
                  : t("homework.assign.countdownHint")}
              </p>
            </div>

            <div className="space-y-1.5">
              <Label>{t("homework.assign.subjectRequired")}</Label>
              <Select
                value={assignForm.subject}
                onValueChange={(v) =>
                  setAssignForm((p) => ({
                    ...p,
                    subject: v as Subject,
                    topic: "",
                    exerciseSlugs: [],
                  }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="grammar">{t("homework.subject.grammar")}</SelectItem>
                  <SelectItem value="speaking">{t("homework.subject.speaking")}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>{t("homework.assign.topicRequired")}</Label>
              <Select
                value={assignForm.topic}
                onValueChange={(v) =>
                  setAssignForm((p) => ({ ...p, topic: v, exerciseSlugs: [] }))
                }
              >
                <SelectTrigger>
                  <SelectValue
                    placeholder={
                      assignableTopics.length === 0
                        ? t("homework.assign.noTopicsYet")
                        : t("homework.assign.pickTopic")
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {assignableTopics.map((topic) => (
                    <SelectItem key={topic.topic} value={topic.topic}>
                      {topic.title}{" "}
                      <span className="text-xs text-slate-500">
                        · {t("homework.common.exercisesCount", { n: topic.exerciseCount })}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {assignForm.topic && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label>
                    {t("homework.assign.exercisesRequired")}{" "}
                    <span className="text-xs font-normal text-slate-500">
                      {t("homework.assign.selectedCount", {
                        n: assignForm.exerciseSlugs.length,
                        total: topicExerciseList.length,
                      })}
                    </span>
                  </Label>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={selectAllInTopic}
                      disabled={
                        topicExerciseList.length === 0 ||
                        assignForm.exerciseSlugs.length === topicExerciseList.length
                      }
                      className="text-xs font-medium text-slate-700 hover:text-slate-900 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {t("homework.assign.selectAll")}
                    </button>
                    <span className="text-slate-300 text-xs">·</span>
                    <button
                      type="button"
                      onClick={clearExerciseSelection}
                      disabled={assignForm.exerciseSlugs.length === 0}
                      className="text-xs font-medium text-slate-700 hover:text-slate-900 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {t("homework.assign.clear")}
                    </button>
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 divide-y divide-slate-100 max-h-72 overflow-y-auto">
                  {topicExerciseList.length === 0 ? (
                    <p className="text-sm text-slate-500 px-3 py-6 text-center">
                      {t("homework.assign.noExercisesInTopic")}
                    </p>
                  ) : (
                    topicExerciseList.map((ex) => {
                      const selected = assignForm.exerciseSlugs.includes(ex.slug)
                      const diffCls = DIFFICULTY_CLS[ex.difficulty]
                      return (
                        <label
                          key={ex.id}
                          className={cn(
                            "flex items-start gap-3 px-3 py-2.5 cursor-pointer transition-colors",
                            selected ? "bg-slate-50" : "hover:bg-slate-50/60",
                          )}
                        >
                          <Checkbox
                            checked={selected}
                            onCheckedChange={() => toggleExercise(ex.slug)}
                            className="mt-0.5"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <p className="font-medium text-slate-900 text-sm leading-snug">
                                {ex.title}
                              </p>
                              <span
                                className={cn(
                                  "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium",
                                  diffCls,
                                )}
                              >
                                {t(`homework.difficulty.${ex.difficulty}`)}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 line-clamp-1">
                              {ex.description}
                            </p>
                            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                              <span>{t("homework.assign.questions", { n: ex.totalQuestions })}</span>
                              <span>{t("homework.assign.estimatedMin", { n: ex.estimatedTime })}</span>
                              <span className="font-semibold text-slate-600">{ex.level}</span>
                            </div>
                          </div>
                        </label>
                      )
                    })
                  )}
                </div>
              </div>
            )}
          </div>
          <DialogFooter className="flex-row justify-end gap-2 sm:space-x-0">
            <Button
              onClick={submit}
              loading={assigning}
              disabled={
                !assignForm.groupId ||
                !assignForm.topic ||
                assignForm.exerciseSlugs.length === 0
              }
              className="bg-primary hover:bg-primary/90"
            >
              {assignForm.exerciseSlugs.length > 0
                ? t("homework.assign.submitN", { n: assignForm.exerciseSlugs.length })
                : t("homework.assign.submit")}
            </Button>
            <Button variant="outline" onClick={() => setShowCreate(false)}>
              {t("common.cancel")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showStats} onOpenChange={setShowStats}>
        <DialogContent className="!max-w-3xl max-h-[90vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-slate-500" />
              {t("homework.manager.statsTitle")}
            </DialogTitle>
            <DialogDescription>{t("homework.manager.statsDesc")}</DialogDescription>
          </DialogHeader>
          <div className="overflow-y-auto pr-1">
            <ExerciseStatsPanel />
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!pendingRemove}
        onOpenChange={(open) => !open && setPendingRemove(null)}
        title={t("homework.confirm.deleteTitle")}
        description={
          pendingRemove
            ? t("homework.confirm.deleteDesc", { title: pendingRemove.title })
            : undefined
        }
        onConfirm={confirmRemove}
        loading={!!pendingRemove && removingId === pendingRemove.id}
      />
    </>
  )
}

function HomeworkTable({
  rows,
  students,
  groups,
  submissions,
  emptyTitle,
  emptyHint,
  onChanged,
  onDelete,
  deletingId,
  mode,
}: {
  rows: HwRow[]
  students: Student[]
  groups: Group[]
  submissions: HomeworkSubmission[]
  emptyTitle: string
  emptyHint: string
  onChanged?: () => void
  onDelete: (hw: HomeworkAssignment) => void
  deletingId?: string | null
  mode: "active" | "history"
}) {
  const { t } = useI18n()
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})
  const [mountedIds, setMountedIds] = useState<Record<string, boolean>>({})

  const toggleExpanded = (homeworkId: string) => {
    const expanding = !expandedIds[homeworkId]
    if (expanding) {
      setMountedIds((prev) => ({ ...prev, [homeworkId]: true }))
      setExpandedIds((prev) => ({ ...prev, [homeworkId]: true }))
      return
    }
    setExpandedIds((prev) => ({ ...prev, [homeworkId]: false }))
  }

  const unmountExpanded = useCallback((homeworkId: string) => {
    setMountedIds((prev) => {
      const next = { ...prev }
      delete next[homeworkId]
      return next
    })
  }, [])

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-12 text-center">
        <p className="font-medium text-slate-900">{emptyTitle}</p>
        <p className="text-sm text-slate-500">{emptyHint}</p>
      </div>
    )
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-[11px] uppercase tracking-wider text-slate-500">
            <th className="py-3 px-3 font-semibold">{t("homework.table.test")}</th>
            <th className="py-3 px-3 font-semibold">{t("homework.table.group")}</th>
            <th className="py-3 px-3 font-semibold">{t("homework.table.assigned")}</th>
            <th className="py-3 px-3 font-semibold">{t("homework.table.subject")}</th>
            <th className="py-3 px-3 font-semibold">
              {mode === "active" ? t("homework.table.due") : t("homework.table.closed")}
            </th>
            <th className="py-3 px-3 font-semibold">{t("homework.table.progress")}</th>
            <th className="py-3 px-3 font-semibold">{t("homework.table.pending")}</th>
            <th className="py-3 px-3 font-semibold">{t("homework.table.cheating")}</th>
            <th className="py-3 px-3 font-semibold">{t("homework.table.graded")}</th>
            <th className="py-3 px-3 w-20"></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, idx) => {
            const subjectMeta = homeworkSubjectMeta(row.homework, t)
            const SubjectIcon = subjectMeta.icon
            const overdueActive =
              mode === "active" &&
              endOfDueDay(row.homework.dueAt) < getOrgNowMs() &&
              row.done < row.total
            const dueLabel = formatDue(row.homework.dueAt, mode, t)
            const isExpanded = !!expandedIds[row.homework.id]
            return (
              <Fragment key={row.homework.id}>
                <tr
                  onClick={() => toggleExpanded(row.homework.id)}
                  aria-expanded={isExpanded}
                  className={cn(
                    "cursor-pointer border-b transition-colors",
                    isExpanded
                      ? "border-blue-100 bg-blue-50/60 hover:bg-blue-50/80"
                      : cn(
                          "border-slate-100 hover:bg-slate-200/60",
                          idx % 2 === 1 ? "bg-slate-100/70" : "bg-white",
                        ),
                  )}
                >
                  <td className="py-3 px-3 max-w-xs">
                    <p className="truncate font-medium text-slate-900">{row.homework.title}</p>
                  </td>
                  <td className="py-3 px-3 text-slate-600">
                    {row.group?.name ?? t("homework.common.emDash")}
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap text-xs text-slate-600">
                    {formatShortDateTime(row.homework.createdAt)}
                  </td>
                  <td className="py-3 px-3">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="flex h-6 w-6 items-center justify-center rounded-md ring-1 ring-black/5"
                        style={{ backgroundColor: subjectMeta.color }}
                      >
                        <SubjectIcon className="h-3 w-3 text-slate-900/80" />
                      </span>
                      <span className="text-xs text-slate-600">{subjectMeta.label}</span>
                    </span>
                  </td>
                  <td className="py-3 px-3">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 text-xs",
                        overdueActive
                          ? "font-semibold text-amber-600"
                          : mode === "history"
                            ? "text-slate-500"
                            : "text-slate-700",
                      )}
                    >
                      <CalendarClock className="h-3.5 w-3.5" />
                      {dueLabel}
                    </span>
                  </td>
                  <td className="py-3 px-3 min-w-[180px]">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={cn(
                            "h-full rounded-full transition-all",
                            row.pct === 100
                              ? "bg-emerald-500"
                              : mode === "history"
                                ? "bg-slate-400"
                                : "bg-sky-500",
                          )}
                          style={{ width: `${row.pct}%` }}
                        />
                      </div>
                      <span className="w-16 text-right text-xs font-semibold tabular-nums text-slate-700">
                        {row.done}/{row.total}
                      </span>
                    </div>
                  </td>
                  <td className="py-3 px-3">
                    {row.pending + row.in_progress > 0 ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                        <Clock className="h-3 w-3" />
                        {row.pending + row.in_progress}
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400">{t("homework.common.emDash")}</span>
                    )}
                  </td>
                  <td className="py-3 px-3">
                    {row.cheating > 0 ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-800">
                        <AlertTriangle className="h-3 w-3" />
                        {row.cheating}
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400">{t("homework.common.emDash")}</span>
                    )}
                  </td>
                  <td className="py-3 px-3">
                    {row.graded > 0 ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                        <Sparkles className="h-3 w-3" />
                        {row.graded}
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400">{t("homework.common.emDash")}</span>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right">
                    <div className="flex items-center justify-end gap-1 text-slate-400">
                      <Button
                        variant="ghost"
                        size="sm"
                        loading={deletingId === row.homework.id}
                        onClick={(e) => {
                          e.stopPropagation()
                          onDelete(row.homework)
                        }}
                        className="h-7 w-7 p-0 hover:text-rose-600"
                        aria-label={t("homework.manager.deleteHomework")}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                      <ChevronRight
                        className={cn(
                          "h-4 w-4 transition-transform",
                          isExpanded && "rotate-90",
                        )}
                      />
                    </div>
                  </td>
                </tr>
                {mountedIds[row.homework.id] && (
                  <tr className="border-b border-blue-100 bg-blue-50/30">
                    <td colSpan={10} className="p-0">
                      <ExpandableRowContent
                        open={isExpanded}
                        onClosed={unmountExpanded}
                        homeworkId={row.homework.id}
                      >
                        <div className="px-3 py-4 sm:px-4">
                          <HomeworkStudentResults
                            homework={row.homework}
                            students={students}
                            groups={groups}
                            submissions={submissions.filter(
                              (s) => s.homeworkId === row.homework.id,
                            )}
                            onChanged={onChanged}
                          />
                        </div>
                      </ExpandableRowContent>
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

const EXPAND_ANIMATION_MS = 300

/** Smoothly animates content open and closed (0 ↔ full height). */
function ExpandableRowContent({
  open,
  homeworkId,
  onClosed,
  children,
}: {
  open: boolean
  homeworkId: string
  onClosed?: (homeworkId: string) => void
  children: React.ReactNode
}) {
  const [animateOpen, setAnimateOpen] = useState(false)

  useEffect(() => {
    if (open) {
      setAnimateOpen(false)
      const id = requestAnimationFrame(() => setAnimateOpen(true))
      return () => cancelAnimationFrame(id)
    }
    setAnimateOpen(false)
  }, [open])

  useEffect(() => {
    if (open) return
    const timer = window.setTimeout(() => onClosed?.(homeworkId), EXPAND_ANIMATION_MS)
    return () => window.clearTimeout(timer)
  }, [open, homeworkId, onClosed])

  const expanded = open && animateOpen

  return (
    <div
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none",
        expanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
      )}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  )
}

function GroupChip({ name, onClear }: { name: string; onClear: () => void }) {
  const { t } = useI18n()
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-semibold text-white">
      <Filter className="h-3 w-3" />
      {name}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          onClear()
        }}
        aria-label={t("homework.manager.clearGroupFilter")}
        className="ml-0.5 rounded-full p-0.5 transition-colors hover:bg-white/15"
      >
        <X className="h-3 w-3" />
      </button>
    </span>
  )
}

function Stat({
  icon: Icon,
  label,
  value,
  accent,
}: {
  icon: typeof ClipboardList
  label: string
  value: string
  accent: string
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-2xl font-bold tabular-nums text-slate-900">{value}</p>
          <p className="text-xs uppercase tracking-wider text-slate-500">{label}</p>
        </div>
        <div
          className={cn(
            "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
            accent,
          )}
        >
          <Icon className="h-4 w-4" />
        </div>
      </div>
    </div>
  )
}

function Mini({ label, value, cls }: { label: string; value: string; cls: string }) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-wider text-slate-400">{label}</p>
      <p className={cn("font-semibold tabular-nums", cls)}>{value}</p>
    </div>
  )
}

function formatDue(
  dueAt: string,
  mode: "active" | "history",
  t: (key: string, vars?: Record<string, string | number>) => string,
) {
  const now = getOrgNowMs()
  const dueEnd = endOfDueDay(dueAt)
  const diff = dueEnd - now
  const day = 24 * 60 * 60 * 1000
  const dateStr = new Date(dueAt).toLocaleDateString()
  if (mode === "active") {
    if (diff < 0) return t("homework.due.overdue", { date: dateStr })
    const days = Math.ceil(diff / day)
    if (days === 0) return t("homework.due.today", { date: dateStr })
    if (days === 1) return t("homework.due.tomorrow", { date: dateStr })
    if (days <= 7) return t("homework.due.inDays", { n: days, date: dateStr })
    return dateStr
  }
  const daysAgo = Math.floor((now - dueEnd) / day)
  if (daysAgo === 0) return t("homework.due.today", { date: dateStr })
  if (daysAgo === 1) return t("homework.due.oneDayAgo", { date: dateStr })
  if (daysAgo <= 30) return t("homework.due.daysAgo", { n: daysAgo, date: dateStr })
  return dateStr
}

function defaultDueDate(): string {
  const today = orgTodayDateString()
  const [y, m, d] = today.split("-").map(Number)
  const endUtc = new Date(Date.UTC(y, m - 1, d + 3))
  return `${endUtc.getUTCFullYear()}-${String(endUtc.getUTCMonth() + 1).padStart(2, "0")}-${String(endUtc.getUTCDate()).padStart(2, "0")}`
}

function formatShortDateTime(iso: string): string {
  return new Date(iso).toLocaleString([], {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}
