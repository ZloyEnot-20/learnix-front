"use client"

import { useEffect, useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Award,
  CheckCircle2,
  ChevronRight,
  Clock,
  Headphones,
  RefreshCw,
  RotateCcw,
  Save,
  Target,
  XCircle,
} from "lucide-react"
import type {
  Group,
  HomeworkAssignment,
  HomeworkStatus,
  HomeworkSubmission,
  Student,
} from "@/lib/admin-storage"
import { homeworkApi } from "@/lib/api"
import {
  daysPastDue,
  endOfDueDay,
  isDuePassed,
} from "@/lib/homework-dates"
import { cn } from "@/lib/utils"
import { useToast } from "@/hooks/use-toast"
import { ConfirmDialog } from "@/components/confirm-dialog"
import {
  buildHomeworkStudentRows,
  hasSubmissionResults,
  type HomeworkStudentRow,
} from "@/lib/build-homework-student-rows"
import {
  SpeakingRecordingReviewCard,
  SpeakingRubricField,
  parseSpeakingRubric,
  recordingGradesFromMistakes,
  speakingRubricAverageFromMistakes,
  speakingRubricFromMistakes,
  type RecordingGradeDraft,
} from "@/components/admin/speaking-recording-review"
import { PodcastListenCoverageBar } from "@/components/admin/podcast-listen-coverage-bar"
import { listenedCoveragePercent, resolveListenedSegments } from "@/lib/podcast-listening"
import { useAdminData } from "@/lib/admin-data-context"
import { resolveMistakeCorrectAnswer } from "@/lib/homework-review"
import { isReadingHomework } from "@/lib/reading-data"
import { isPodcastHomework } from "@/lib/podcast-data"
import { ReadingAnswersReview } from "@/components/admin/reading-answers-review"
import { useI18n } from "@/lib/i18n/i18n-provider"

type Translate = (key: string, vars?: Record<string, string | number>) => string
type BadgeMeta = { label: string; cls: string; dot: string }

const STATUS_STYLE: Record<HomeworkStatus, { cls: string; dot: string }> = {
  pending: { cls: "bg-slate-100 text-slate-700", dot: "bg-slate-400" },
  in_progress: { cls: "bg-amber-100 text-amber-800", dot: "bg-amber-500" },
  paused: { cls: "bg-sky-100 text-sky-800", dot: "bg-sky-500" },
  needs_retry: { cls: "bg-orange-100 text-orange-800", dot: "bg-orange-500" },
  submitted: { cls: "bg-sky-100 text-sky-800", dot: "bg-sky-500" },
  graded: { cls: "bg-emerald-100 text-emerald-800", dot: "bg-emerald-500" },
}

const INTEGRITY_STYLE = {
  ok: { cls: "bg-emerald-50 text-emerald-700" },
  suspicion: { cls: "bg-amber-100 text-amber-800" },
  detected: { cls: "bg-red-100 text-red-800" },
} as const

const FAILED_STATUS_STYLE = {
  cls: "bg-red-100 text-red-800",
  dot: "bg-red-500",
} as const

const OVERDUE_STATUS_STYLE = {
  cls: "bg-rose-100 text-rose-800",
  dot: "bg-rose-500",
} as const

function homeworkStatusLabel(t: Translate, status: HomeworkStatus): string {
  const key: Record<HomeworkStatus, string> = {
    pending: "homework.status.pending",
    in_progress: "homework.status.inProgress",
    paused: "homework.status.paused",
    needs_retry: "homework.status.needsRetry",
    submitted: "homework.status.submitted",
    graded: "homework.status.graded",
  }
  return t(key[status])
}

function integrityLabel(t: Translate, key: keyof typeof INTEGRITY_STYLE): string {
  const map = {
    ok: "homework.integrity.ok",
    suspicion: "homework.integrity.suspicion",
    detected: "homework.integrity.cheating",
  } as const
  return t(map[key])
}

// Lower number = appears earlier. Completed first, not completed last.
const STATUS_RANK: Record<HomeworkStatus, number> = {
  graded: 0,
  submitted: 1,
  needs_retry: 2,
  paused: 3,
  in_progress: 4,
  pending: 5,
}

type Row = HomeworkStudentRow

function isAudioUrl(value: string | undefined): boolean {
  return !!value && /^https?:\/\//i.test(value)
}

function formatListenDuration(t: Translate, seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  if (m > 0) return t("homework.detail.durationMinutesSeconds", { n: m, s })
  return t("homework.detail.durationSeconds", { n: s })
}

function speakingRecordingsCount(sub?: HomeworkSubmission): number {
  return sub?.attempt?.mistakes?.filter((m) => isAudioUrl(m.userAnswer)).length ?? 0
}

type SortKey = "student" | "status" | "integrity" | "correct" | "submitted"
type SortDir = "asc" | "desc"

const INTEGRITY_RANK: Record<keyof typeof INTEGRITY_STYLE, number> = {
  detected: 0,
  suspicion: 1,
  ok: 2,
}

export function HomeworkStudentResults({
  homework,
  students,
  groups,
  submissions,
  onChanged,
}: {
  homework: HomeworkAssignment
  /** Preloaded by the parent — no per-click fetch. */
  students: Student[]
  groups: Group[]
  /** Submissions for THIS homework (already filtered by the parent). */
  submissions: HomeworkSubmission[]
  onChanged?: () => void
}) {
  const { t } = useI18n()
  const { toast } = useToast()
  const [rows, setRows] = useState<Row[]>([])
  const [savingId, setSavingId] = useState<string | null>(null)
  const [retryingId, setRetryingId] = useState<string | null>(null)
  const [pendingRetry, setPendingRetry] = useState<Row | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [sortKey, setSortKey] = useState<SortKey>("status")
  const [sortDir, setSortDir] = useState<SortDir>("asc")
  const [detailLoadingId, setDetailLoadingId] = useState<string | null>(null)

  const selectedRow = useMemo(
    () => rows.find((r) => r.studentId === selectedId) ?? null,
    [rows, selectedId],
  )

  // Build rows: current group members + anyone with a submission (e.g. former members).
  useEffect(() => {
    setRows(buildHomeworkStudentRows(students, submissions, homework.groupId))
    setSelectedId(null)
  }, [homework, students, groups, submissions])

  // Load full submission (with attempt) when opening the detail modal if missing.
  useEffect(() => {
    if (!selectedId || !selectedRow?.submission?.id) return
    const sub = selectedRow.submission
    if (sub.attempt && hasSubmissionResults(sub)) return
    if (sub.status !== "submitted" && sub.status !== "graded") return

    let cancelled = false
    setDetailLoadingId(selectedId)
    homeworkApi
      .submissions({ homeworkId: homework.id, studentId: selectedId })
      .then((freshSubs) => {
        if (cancelled || freshSubs.length === 0) return
        const fresh = freshSubs[0]
        setRows((prev) =>
          prev.map((r) =>
            r.studentId === selectedId
              ? {
                  ...r,
                  submission: fresh,
                  status: fresh.status as HomeworkStatus,
                  score: fresh.score != null ? String(fresh.score) : r.score,
                  feedback: fresh.feedback ?? r.feedback,
                  recordingGrades: recordingGradesFromMistakes(fresh.attempt?.mistakes ?? []),
                  speakingRubric: speakingRubricFromMistakes(fresh.attempt?.mistakes ?? []),
                }
              : r,
          ),
        )
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setDetailLoadingId(null)
      })

    return () => {
      cancelled = true
    }
  }, [selectedId, homework.id, selectedRow?.submission?.id, selectedRow?.submission?.status])

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"))
    } else {
      setSortKey(key)
      setSortDir(key === "student" ? "asc" : key === "submitted" ? "desc" : "asc")
    }
  }

  const sortedRows = useMemo(() => {
    const dueEnd = endOfDueDay(homework.dueAt)
    const dir = sortDir === "asc" ? 1 : -1

    return [...rows].sort((a, b) => {
      let cmp = 0
      switch (sortKey) {
        case "student":
          cmp = a.studentName.localeCompare(b.studentName, undefined, { sensitivity: "base" })
          break
        case "status":
          cmp = statusSortRank(a, homework.dueAt) - statusSortRank(b, homework.dueAt)
          break
        case "integrity":
          cmp = integritySortRank(a.submission) - integritySortRank(b.submission)
          break
        case "correct":
          cmp =
            accuracyOf(a.submission, homework.subject, homework.exerciseSlug) -
            accuracyOf(b.submission, homework.subject, homework.exerciseSlug)
          break
        case "submitted": {
          const subA = submittedSortTime(a.submission, dueEnd)
          const subB = submittedSortTime(b.submission, dueEnd)
          cmp = subA - subB
          break
        }
      }
      if (cmp !== 0) return cmp * dir
      return a.studentName.localeCompare(b.studentName, undefined, { sensitivity: "base" })
    })
  }, [rows, homework.dueAt, homework.subject, sortKey, sortDir])

  const counts = useMemo(() => {
    const c = { done: 0, working: 0, pending: 0, overdue: 0, cheating: 0, flagged: 0 }
    for (const r of rows) {
      if (isCheatingFailed(r.submission)) c.cheating += 1
      else if (hasTrackedAppExits(r.submission)) c.flagged += 1
      if (r.status === "submitted" || r.status === "graded") c.done += 1
      else if (r.status === "in_progress" || r.status === "paused") c.working += 1
      else if (isOverdueRow(r, homework.dueAt)) c.overdue += 1
      else c.pending += 1
    }
    return c
  }, [rows, homework.dueAt])

  const updateRow = (studentId: string, patch: Partial<Row>) => {
    setRows((prev) =>
      prev.map((r) => (r.studentId === studentId ? { ...r, ...patch, dirty: true } : r)),
    )
  }

  const updateRecordingGrade = (
    studentId: string,
    questionId: number,
    patch: Partial<RecordingGradeDraft>,
  ) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.studentId !== studentId) return r
        return {
          ...r,
          dirty: true,
          recordingGrades: r.recordingGrades.map((g) =>
            g.questionId === questionId ? { ...g, ...patch } : g,
          ),
        }
      }),
    )
  }

  const confirmRetry = async () => {
    const row = pendingRetry
    const submissionId = row?.submission?.id
    if (!submissionId) {
      toast({
        title: t("homework.toast.retryMissing"),
        description: t("homework.toast.retryMissingDesc"),
        variant: "destructive",
      })
      return
    }
    setRetryingId(row.studentId)
    try {
      const updated = await homeworkApi.retry(submissionId)
      setRows((prev) =>
        prev.map((r) =>
          r.studentId === row.studentId
            ? {
                ...r,
                submission: updated,
                status: "pending",
                score: "",
                feedback: "",
                recordingGrades: [],
                speakingRubric: speakingRubricFromMistakes([]),
                dirty: false,
              }
            : r,
        ),
      )
      setPendingRetry(null)
      toast({
        title: t("homework.toast.retryAssigned"),
        description: t("homework.toast.retryAssignedDesc", { name: row.studentName }),
      })
      onChanged?.()
    } catch (err) {
      toast({
        title: t("homework.toast.retryMissing"),
        description: err instanceof Error ? err.message : t("homework.common.pleaseTryAgain"),
        variant: "destructive",
      })
    } finally {
      setRetryingId(null)
    }
  }

  const saveRow = async (row: Row) => {
    if (!row.submission) {
      toast({
        title: t("homework.toast.noSubmission"),
        description: t("homework.toast.noSubmissionDesc"),
        variant: "destructive",
      })
      return
    }
    const isSpeakingHomework = homework.subject === "speaking"
    const parsedRubric = isSpeakingHomework ? parseSpeakingRubric(row.speakingRubric) : null
    const parsedScore =
      !isSpeakingHomework && row.score.trim()
        ? Number(row.score.replace(",", "."))
        : undefined

    if (isSpeakingHomework && !parsedRubric) {
      toast({
        title: t("homework.toast.incompleteSpeaking"),
        description: t("homework.toast.incompleteSpeakingDesc"),
        variant: "destructive",
      })
      return
    }
    if (
      parsedScore !== undefined &&
      (Number.isNaN(parsedScore) || parsedScore < 0 || parsedScore > 9)
    ) {
      toast({
        title: t("homework.toast.invalidScore"),
        description: t("homework.toast.invalidScore0to9"),
        variant: "destructive",
      })
      return
    }

    const submittedAt =
      row.status === "submitted" || row.status === "graded"
        ? row.submission.submittedAt ?? new Date().toISOString()
        : undefined
    const nextStatus =
      (isSpeakingHomework && parsedRubric) || parsedScore != null ? "graded" : row.status

    const recordingGrades = parsedRubric
      ? (
          row.recordingGrades.length > 0
            ? row.recordingGrades
            : (row.submission.attempt?.mistakes ?? [])
                .filter((m) => /^https?:\/\//i.test(m.userAnswer))
                .map((m) => ({ questionId: m.questionId, feedback: m.feedback ?? "" }))
        ).map((g) => ({
          questionId: g.questionId,
          grammarScore: parsedRubric.grammarScore,
          vocabularyScore: parsedRubric.vocabularyScore,
          fluencyScore: parsedRubric.fluencyScore,
          pronunciationScore: parsedRubric.pronunciationScore,
          feedback: g.feedback.trim() || undefined,
        }))
      : undefined

    setSavingId(row.studentId)
    try {
      await homeworkApi.grade(row.submission.id, {
        status: nextStatus,
        submittedAt,
        score: parsedScore,
        recordingGrades,
      })
      setRows((prev) =>
        prev.map((r) =>
          r.studentId === row.studentId
            ? {
                ...r,
                dirty: false,
                status: nextStatus,
                recordingGrades: recordingGradesFromMistakes(
                  r.submission?.attempt?.mistakes ?? [],
                ),
                speakingRubric: parsedRubric
                  ? {
                      grammarScore: String(parsedRubric.grammarScore),
                      vocabularyScore: String(parsedRubric.vocabularyScore),
                      fluencyScore: String(parsedRubric.fluencyScore),
                      pronunciationScore: String(parsedRubric.pronunciationScore),
                    }
                  : r.speakingRubric,
                submission: r.submission
                  ? {
                      ...r.submission,
                      status: nextStatus,
                      score: parsedScore,
                      submittedAt,
                      attempt: r.submission.attempt
                        ? {
                            ...r.submission.attempt,
                            mistakes: (r.submission.attempt.mistakes ?? []).map((m) => {
                              if (!/^https?:\/\//i.test(m.userAnswer) || !parsedRubric) return m
                              const grade = recordingGrades?.find(
                                (g) => g.questionId === m.questionId,
                              )
                              return {
                                ...m,
                                grammarScore: parsedRubric.grammarScore,
                                vocabularyScore: parsedRubric.vocabularyScore,
                                fluencyScore: parsedRubric.fluencyScore,
                                pronunciationScore: parsedRubric.pronunciationScore,
                                feedback: grade?.feedback,
                              }
                            }),
                          }
                        : undefined,
                    }
                  : undefined,
              }
            : r,
        ),
      )
      toast({
        title: t("homework.toast.saved"),
        description: t("homework.toast.savedDesc", { name: row.studentName }),
      })
      onChanged?.()
    } catch (err) {
      toast({
        title: t("homework.toast.saveFailed"),
        description: err instanceof Error ? err.message : t("homework.common.pleaseTryAgain"),
        variant: "destructive",
      })
    } finally {
      setSavingId(null)
    }
  }

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-8 text-center text-sm text-slate-500">
        {t("homework.results.emptyStudents")}
      </div>
    )
  }

  const isSpeaking = homework.subject === "speaking"
  const isListening = homework.subject === "listening"
  const isPodcast = isPodcastHomework(homework.subject, homework.exerciseSlug)
  const isReading =
    homework.subject === "reading" ||
    isReadingHomework(homework.subject, homework.exerciseSlug)

  return (
    <div className="space-y-3">
      <p className="text-[11px] text-slate-500">
        {t("homework.results.assignedMeta", {
          datetime: formatShortDateTime(homework.createdAt),
        })}
        {homework.timeLimitMinutes != null && homework.timeLimitMinutes > 0
          ? ` ${t("homework.results.timeLimit", { n: homework.timeLimitMinutes })}`
          : ` ${t("homework.results.unlimitedTime")}`}
      </p>
      <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-800">
          <CheckCircle2 className="h-3 w-3" />
          {t("homework.results.completed", { n: counts.done })}
        </span>
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-amber-800">
          <Clock className="h-3 w-3" />
          {t("homework.results.inProgress", { n: counts.working })}
        </span>
        {counts.overdue > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-rose-800">
            <AlertTriangle className="h-3 w-3" />
            {t("homework.results.overdue", { n: counts.overdue })}
          </span>
        )}
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">
          <XCircle className="h-3 w-3" />
          {t("homework.results.notStarted", { n: counts.pending })}
        </span>
        {counts.cheating > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-red-800">
            <AlertTriangle className="h-3 w-3" />
            {t("homework.results.cheating", { n: counts.cheating })}
          </span>
        )}
        {counts.flagged > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-amber-800">
            <AlertTriangle className="h-3 w-3" />
            {t("homework.results.flagged", { n: counts.flagged })}
          </span>
        )}
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-[11px] uppercase tracking-wider text-slate-500">
              <SortableTh label={t("homework.results.colStudent")} active={sortKey === "student"} dir={sortDir} onSort={() => toggleSort("student")} />
              <SortableTh label={t("homework.results.colStatus")} active={sortKey === "status"} dir={sortDir} onSort={() => toggleSort("status")} />
              <SortableTh label={t("homework.results.colIntegrity")} active={sortKey === "integrity"} dir={sortDir} onSort={() => toggleSort("integrity")} />
              <SortableTh
                label={
                  isSpeaking
                    ? t("homework.results.colRecordings")
                    : isListening
                      ? t("homework.results.colListening")
                      : t("homework.results.colCorrect")
                }
                active={sortKey === "correct"}
                dir={sortDir}
                onSort={() => toggleSort("correct")}
              />
              <SortableTh label={t("homework.results.colSubmitted")} active={sortKey === "submitted"} dir={sortDir} onSort={() => toggleSort("submitted")} />
              <th className="py-3 px-3 w-10"></th>
            </tr>
          </thead>
          <tbody>
            {sortedRows.map((row, idx) => {
              const sMeta = displayStatusMeta(t, row.status, row.submission, homework.dueAt)
              const cheatingFailed = isCheatingFailed(row.submission)
              const integrity = integrityDisplay(row.submission)
              const submissionLabel = submissionTimeLabel(t, row.submission, homework.dueAt)
              const attempt = row.submission?.attempt
              const recordingsCount = speakingRecordingsCount(row.submission)
              const accuracy =
                !isSpeaking &&
                !(isListening && isPodcast) &&
                attempt &&
                attempt.totalQuestions > 0
                  ? Math.round((attempt.correctCount / attempt.totalQuestions) * 100)
                  : null
              const numericScore = isSpeaking
                ? speakingRubricAverageFromMistakes(attempt?.mistakes ?? [])
                : row.submission?.score
              const canExpand = !!row.submission
              const isSelected = selectedId === row.studentId
              const rowBg = isSelected
                ? "bg-blue-50/60"
                : idx % 2 === 1
                  ? "bg-slate-100/70"
                  : "bg-white"
              return (
                  <tr
                    key={row.studentId}
                    onClick={() => canExpand && setSelectedId(row.studentId)}
                    className={cn(
                      "h-14 border-b border-slate-100 transition-colors",
                      rowBg,
                      canExpand && "cursor-pointer hover:bg-slate-200/60",
                    )}
                  >
                    <td className="py-3 px-3 font-medium text-slate-900">{row.studentName}</td>
                    <td className="py-3 px-3">
                      <span className="inline-flex flex-wrap items-center gap-1.5">
                        <StatusBadge meta={sMeta} />
                        {attempt?.timedOut && !cheatingFailed && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800">
                            <AlertTriangle className="h-3 w-3" />
                            {t("homework.results.timeBadge")}
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      {integrity ? (
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                            INTEGRITY_STYLE[integrity].cls,
                          )}
                        >
                          {integrity === "detected" && <AlertTriangle className="h-3 w-3" />}
                          {integrityLabel(t, integrity)}
                          {integrity === "suspicion" && (row.submission?.violationCount ?? 0) > 0
                            ? ` · ${row.submission?.violationCount}`
                            : null}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">{t("homework.common.emDash")}</span>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      {cheatingFailed ? (
                        <span className="text-xs font-semibold text-red-700">{t("homework.common.emDash")}</span>
                      ) : isSpeaking && attempt ? (
                        <span className="inline-flex items-center gap-2">
                          <span className="tabular-nums text-slate-700">
                            {recordingsCount}/{attempt.totalQuestions}
                          </span>
                          {typeof numericScore === "number" && !Number.isNaN(numericScore) ? (
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
                                bandClass(numericScore),
                              )}
                            >
                              <Award className="h-3 w-3" />
                              {isSpeaking
                                ? `${numericScore.toFixed(1)}/10`
                                : numericScore.toFixed(1)}
                            </span>
                          ) : null}
                        </span>
                      ) : isPodcast && attempt?.listeningStats ? (
                        <span className="inline-flex flex-col gap-0.5 text-xs">
                          <span className="tabular-nums text-slate-700">
                            {formatListenDuration(t, attempt.listeningStats.totalListenSeconds)}
                          </span>
                          <span className="text-[10px] text-slate-500">
                            {t("homework.results.seeks", { n: attempt.listeningStats.seekCount })}
                          </span>
                        </span>
                      ) : attempt && accuracy != null ? (
                        <span className="inline-flex items-center gap-2">
                          <span className="tabular-nums text-slate-700">
                            {attempt.correctCount}/{attempt.totalQuestions}
                          </span>
                          {typeof numericScore === "number" && !Number.isNaN(numericScore) ? (
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
                                bandClass(numericScore),
                              )}
                            >
                              <Award className="h-3 w-3" />
                              {isSpeaking
                                ? `${numericScore.toFixed(1)}/10`
                                : numericScore.toFixed(1)}
                            </span>
                          ) : (
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
                                accuracyClass(accuracy),
                              )}
                            >
                              {accuracy}%
                            </span>
                          )}
                          {(row.submission?.attemptsCount ??
                            row.submission?.attempts?.length ??
                            0) > 1 ? (
                            <span className="text-[10px] text-slate-500">
                              {row.submission?.attemptsCount ?? row.submission?.attempts?.length}x
                            </span>
                          ) : null}
                        </span>
                      ) : (
                        <span className="text-slate-400">{t("homework.common.emDash")}</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-slate-600">
                      <span className="inline-flex flex-col gap-0.5 whitespace-nowrap">
                        <span className={cn("text-xs", submissionLabel.primaryCls)}>
                          {submissionLabel.primary}
                        </span>
                        {submissionLabel.secondary && (
                          <span
                            className={cn(
                              "text-[11px] font-semibold",
                              submissionLabel.secondaryCls ?? "text-slate-400",
                            )}
                          >
                            {submissionLabel.secondary}
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right text-slate-400">
                      {canExpand && <ChevronRight className="h-4 w-4" />}
                    </td>
                  </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <Dialog open={!!selectedRow} onOpenChange={(open) => !open && setSelectedId(null)}>
        <DialogContent
          className="sm:max-w-3xl max-h-[85vh] flex flex-col p-0 gap-0 overflow-hidden"
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          {selectedRow && (
            <>
              <DialogHeader className="shrink-0 px-6 pt-6 pb-4 border-b border-slate-100">
                <div className="flex items-center gap-2 flex-wrap">
                  <StatusBadge
                    meta={displayStatusMeta(
                      t,
                      selectedRow.status,
                      selectedRow.submission,
                      homework.dueAt,
                    )}
                  />
                  {selectedRow.submission && integrityDisplay(selectedRow.submission) && (
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                        INTEGRITY_STYLE[integrityDisplay(selectedRow.submission)!].cls,
                      )}
                    >
                      {integrityDisplay(selectedRow.submission) === "detected" && (
                        <AlertTriangle className="h-3 w-3" />
                      )}
                      {integrityLabel(t, integrityDisplay(selectedRow.submission)!)}
                    </span>
                  )}
                  {selectedRow.submission?.startedAt && (
                    <span className="text-[11px] text-slate-500">
                      {t("homework.results.started", {
                        datetime: formatShortDateTime(selectedRow.submission.startedAt),
                      })}
                    </span>
                  )}
                  {selectedRow.submission?.submittedAt && (
                    <span className="text-[11px] text-slate-500">
                      ·{" "}
                      {isCheatingFailed(selectedRow.submission)
                        ? t("homework.results.failedAt", {
                            datetime: formatShortDateTime(selectedRow.submission.submittedAt),
                          })
                        : t("homework.results.submittedAt", {
                            datetime: formatShortDateTime(selectedRow.submission.submittedAt),
                          })}
                    </span>
                  )}
                </div>
                <DialogTitle className="text-xl mt-2 text-left">
                  {selectedRow.studentName}
                </DialogTitle>
              </DialogHeader>
              <ScrollArea className="min-h-0 flex-1 overflow-y-auto">
                <div className="px-6 py-5">
                  <StudentDetail
                    row={selectedRow}
                    homework={homework}
                    loadingDetails={detailLoadingId === selectedRow.studentId}
                    onUpdate={updateRow}
                    onRecordingGradeChange={updateRecordingGrade}
                    onChanged={onChanged}
                  />
                </div>
              </ScrollArea>
              <StudentReviewFooter
                row={selectedRow}
                homework={homework}
                onUpdate={updateRow}
                onSave={saveRow}
                onRequestRetry={() => setPendingRetry(selectedRow)}
                saving={savingId === selectedRow.studentId}
                retrying={retryingId === selectedRow.studentId}
              />
            </>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!pendingRetry}
        onOpenChange={(open) => !open && setPendingRetry(null)}
        title={t("homework.confirm.retryTitle")}
        description={
          pendingRetry
            ? t("homework.confirm.retryDesc", {
                name: pendingRetry.studentName,
                title: homework.title,
              })
            : undefined
        }
        confirmLabel={t("homework.confirm.retryConfirm")}
        destructive={false}
        onConfirm={confirmRetry}
        loading={!!pendingRetry && retryingId === pendingRetry.studentId}
      />
    </div>
  )
}

function StudentDetail({
  row,
  homework,
  loadingDetails = false,
  onUpdate,
  onRecordingGradeChange,
  onChanged,
}: {
  row: Row
  homework: HomeworkAssignment
  onUpdate: (studentId: string, patch: Partial<Row>) => void
  onRecordingGradeChange: (
    studentId: string,
    questionId: number,
    patch: Partial<RecordingGradeDraft>,
  ) => void
  onChanged?: () => void
  loadingDetails?: boolean
}) {
  const { t } = useI18n()
  const { toast } = useToast()
  const { exercises } = useAdminData()
  const exercise = useMemo(
    () => exercises.find((e) => e.slug === homework.exerciseSlug) ?? null,
    [exercises, homework.exerciseSlug],
  )
  const [transcribing, setTranscribing] = useState(false)
  const attempt = row.submission?.attempt
  const cheatingFailed = isCheatingFailed(row.submission)
  const isSpeaking = homework.subject === "speaking"
  const isListening = homework.subject === "listening"
  const isPodcast = isPodcastHomework(homework.subject, homework.exerciseSlug)
  const isReading =
    homework.subject === "reading" ||
    isReadingHomework(homework.subject, homework.exerciseSlug)
  const listeningStats = attempt?.listeningStats
  const podcastDurationSeconds = listeningStats?.podcastDurationSeconds ?? 0
  const listenCoveragePct =
    podcastDurationSeconds > 0 && listeningStats
      ? listenedCoveragePercent(
          resolveListenedSegments(listeningStats),
          podcastDurationSeconds,
        )
      : null
  const speakingRecordings =
    attempt?.mistakes?.filter((m) => isAudioUrl(m.userAnswer)) ?? []
  const missingTranscription = speakingRecordings.some((m) => !m.transcription?.trim())
  const accuracy =
    !isSpeaking &&
    !(isListening && isPodcast) &&
    attempt &&
    attempt.totalQuestions > 0
      ? Math.round((attempt.correctCount / attempt.totalQuestions) * 100)
      : null
  const numericScore = isSpeaking
    ? speakingRubricAverageFromMistakes(attempt?.mistakes ?? [])
    : row.submission?.score
  const overdueMissed = isOverdueRow(row, homework.dueAt)
  const submittedLate =
    row.submission?.submittedAt &&
    isDuePassed(homework.dueAt) &&
    new Date(row.submission.submittedAt).getTime() > endOfDueDay(homework.dueAt)

  const handleTranscribe = async () => {
    const submissionId = row.submission?.id
    if (!submissionId) return
    setTranscribing(true)
    try {
      const updated = await homeworkApi.transcribe(submissionId)
      onUpdate(row.studentId, {
        submission: updated,
        recordingGrades: recordingGradesFromMistakes(updated.attempt?.mistakes ?? []),
        speakingRubric: speakingRubricFromMistakes(updated.attempt?.mistakes ?? []),
      })
      onChanged?.()
      toast({ title: t("homework.toast.transcriptionComplete") })
    } catch (err) {
      toast({
        title: t("homework.toast.transcriptionFailed"),
        description:
          err instanceof Error ? err.message : t("homework.toast.transcribeFailedDesc"),
        variant: "destructive",
      })
    } finally {
      setTranscribing(false)
    }
  }

  return (
    <div className="space-y-3">
      {loadingDetails && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-4 text-center text-sm text-slate-500">
          {t("homework.results.loadingDetails")}
        </div>
      )}

      {overdueMissed && !row.submission?.submittedAt && (
        <OverdueNotice homework={homework} submission={row.submission} status={row.status} />
      )}

      {submittedLate && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {t("homework.results.submittedLate", { n: daysPastDue(homework.dueAt) })}
        </div>
      )}

      {cheatingFailed && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-red-700" />
            <span className="text-sm font-semibold text-red-800">
              {t("homework.results.cheatingDetected")}
            </span>
          </div>
          <p className="mt-1 text-xs text-red-700/90">
            {attempt?.cheatingReason
              ? t("homework.results.cheatingReason", {
                  reason: attempt.cheatingReason.replace(/_/g, " "),
                })
              : t("homework.results.cheatingDefault")}
          </p>
          {(row.submission?.entryCount ?? 0) > 0 && (
            <p className="mt-1 text-xs text-red-700/80">
              {t("homework.results.sessionEntries", { n: row.submission?.entryCount ?? 0 })}
            </p>
          )}
          {(row.submission?.violationCount ?? 0) > 0 && (
            <p className="mt-1 text-xs text-red-700/80">
              {t("homework.results.appExits", { n: row.submission?.violationCount ?? 0 })}
            </p>
          )}
          {row.submission?.submittedAt && (
            <p className="mt-2 text-[11px] text-red-700/80">
              {t("homework.results.failedAtLabel", {
                datetime: formatShortDateTime(row.submission.submittedAt),
              })}
            </p>
          )}
        </div>
      )}

      {hasTrackedAppExits(row.submission) && !cheatingFailed && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-700" />
            <span className="text-sm font-semibold text-amber-900">
              {t("homework.results.appExitFlagged")}
            </span>
          </div>
          <p className="mt-1 text-xs text-amber-800/90">
            {t("homework.results.appExitDesc", { n: row.submission?.violationCount ?? 0 })}
          </p>
          {formatViolationReasons(row.submission) ? (
            <p className="mt-1 text-xs text-amber-800/80">
              {t("homework.results.reasons", {
                reasons: formatViolationReasons(row.submission)!,
              })}
            </p>
          ) : null}
          {(row.submission?.entryCount ?? 0) > 0 && (
            <p className="mt-1 text-xs text-amber-800/80">
              {t("homework.results.sessionEntries", { n: row.submission?.entryCount ?? 0 })}
            </p>
          )}
        </div>
      )}

      {hasSubmissionResults(row.submission) && attempt ? (
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {isSpeaking
                  ? t("homework.detail.speakingRecordings")
                  : isListening
                    ? t("homework.results.listeningResult")
                    : isReading
                      ? t("homework.results.readingResult")
                      : t("homework.detail.exerciseResult")}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-50 px-2 py-0.5 text-[11px] font-bold tabular-nums text-slate-900 ring-1 ring-slate-200">
                {isSpeaking
                  ? t("homework.detail.recordingsSubmitted", {
                      n: speakingRecordings.length,
                      total: attempt.totalQuestions,
                    })
                  : isPodcast && listeningStats
                    ? formatListenDuration(t, listeningStats.totalListenSeconds)
                    : t("homework.detail.correctCount", {
                        n: attempt.correctCount,
                        total: attempt.totalQuestions,
                      })}
              </span>
              {typeof numericScore === "number" && !Number.isNaN(numericScore) ? (
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums",
                    bandClass(numericScore),
                  )}
                >
                  <Award className="h-3 w-3" />
                  {isSpeaking
                    ? `${numericScore.toFixed(1)}/10`
                    : numericScore.toFixed(1)}
                </span>
              ) : null}
              {accuracy != null && (
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums",
                    accuracyClass(accuracy),
                  )}
                >
                  <Target className="h-3 w-3" />
                  {t("homework.detail.accuracy", { n: accuracy })}
                </span>
              )}
              {attempt.timedOut && (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-800">
                  <AlertTriangle className="h-3 w-3" />
                  {t("homework.results.failedTimeOut")}
                  {typeof attempt.answeredCount === "number" &&
                    ` ${t("homework.results.answered", {
                      a: attempt.answeredCount,
                      t: attempt.totalQuestions,
                    })}`}
                </span>
              )}
            </div>
            {attempt.durationSeconds ? (
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                <Clock className="h-3 w-3" />
                {formatDuration(t, attempt.durationSeconds)}
              </span>
            ) : null}
          </div>
          {accuracy != null && (
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className={cn(
                  "h-full rounded-full transition-all",
                  accuracy >= 80
                    ? "bg-emerald-500"
                    : accuracy >= 60
                      ? "bg-sky-500"
                      : accuracy >= 40
                        ? "bg-amber-500"
                        : "bg-rose-500",
                )}
                style={{ width: `${accuracy}%` }}
              />
            </div>
          )}
          {isPodcast && listeningStats ? (
            <div className="mt-3 space-y-3">
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="rounded-lg border border-indigo-100 bg-indigo-50/50 px-3 py-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-indigo-800">
                    <Clock className="h-3.5 w-3.5" />
                    {t("homework.results.totalListened")}
                  </div>
                  <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">
                    {formatListenDuration(t, listeningStats.totalListenSeconds)}
                  </p>
                  {listenCoveragePct != null && listeningStats ? (
                    <div className="mt-2.5 space-y-2 rounded-md border border-indigo-100/80 bg-white/70 px-2.5 py-2">
                      <div className="flex items-end justify-between gap-3">
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                            {t("homework.results.episodeLength")}
                          </p>
                          <p className="mt-0.5 text-sm font-bold tabular-nums text-slate-800">
                            {formatListenDuration(t, podcastDurationSeconds)}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                            {t("homework.results.coverage")}
                          </p>
                          <p
                            className={cn(
                              "mt-0.5 text-xl font-bold tabular-nums leading-none",
                              listenCoveragePct >= 80
                                ? "text-emerald-600"
                                : listenCoveragePct >= 50
                                  ? "text-indigo-600"
                                  : "text-amber-600",
                            )}
                          >
                            {listenCoveragePct}%
                          </p>
                        </div>
                      </div>
                      <div className="space-y-1">
                        <PodcastListenCoverageBar
                          durationSeconds={podcastDurationSeconds}
                          segments={listeningStats.listenedSegments}
                          totalListenSeconds={listeningStats.totalListenSeconds}
                        />
                        <div className="flex items-center justify-between text-[10px] tabular-nums text-slate-500">
                          <span>
                            {t("homework.results.listened", {
                              dur: formatListenDuration(t, listeningStats.totalListenSeconds),
                            })}
                          </span>
                          <span>
                            {t("homework.results.total", {
                              dur: formatListenDuration(t, podcastDurationSeconds),
                            })}
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>
                <div className="rounded-lg border border-indigo-100 bg-indigo-50/50 px-3 py-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-indigo-800">
                    <Headphones className="h-3.5 w-3.5" />
                    {t("homework.results.seeksRewinds")}
                  </div>
                  <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">
                    {listeningStats.seekCount}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {t("homework.results.backwardForward", {
                      b: listeningStats.rewindCount,
                      f: listeningStats.forwardCount,
                    })}
                  </p>
                </div>
              </div>
              {listeningStats.wordsReviewed > 0 ? (
                <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
                  <CheckCircle2 className="h-3 w-3" />
                  {t("homework.results.wordsReviewed", { n: listeningStats.wordsReviewed })}
                </p>
              ) : null}
            </div>
          ) : isSpeaking ? (
            speakingRecordings.length > 0 ? (
              <>
                {missingTranscription ? (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-100 bg-amber-50 px-3 py-2">
                    <p className="text-[11px] text-amber-900">
                      {t("homework.results.noTranscriptionYet")}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 border-amber-200 bg-white text-xs"
                      onClick={() => void handleTranscribe()}
                      disabled={transcribing}
                    >
                      <RefreshCw className={cn("mr-1.5 h-3.5 w-3.5", transcribing && "animate-spin")} />
                      {transcribing
                        ? t("homework.results.transcribing")
                        : t("homework.results.runTranscription")}
                    </Button>
                  </div>
                ) : null}
              <ul className="mt-4 space-y-3">
                {speakingRecordings.map((m, idx) => {
                  const grade =
                    row.recordingGrades.find((g) => g.questionId === m.questionId) ?? {
                      questionId: m.questionId,
                      feedback: "",
                    }
                  return (
                    <SpeakingRecordingReviewCard
                      key={`${row.studentId}-${m.questionId}`}
                      mistake={m}
                      grade={grade}
                      index={idx}
                      onChange={(patch) =>
                        onRecordingGradeChange(row.studentId, m.questionId, patch)
                      }
                    />
                  )
                })}
              </ul>
              </>
            ) : (
              <p className="mt-2 text-[11px] text-slate-500">{t("homework.detail.noRecordings")}</p>
            )
          ) : isReading ? (
            <ReadingAnswersReview exerciseSlug={homework.exerciseSlug} attempt={attempt} />
          ) : (homework.subject === "grammar" || homework.subject === "vocabulary") &&
            (row.submission?.status === "needs_retry" ||
              (row.submission?.masteryMode &&
                row.submission.status !== "submitted" &&
                row.submission.status !== "graded")) ? (
            <div className="mt-3 space-y-3">
              {(row.submission.attempts?.length
                ? row.submission.attempts
                : attempt
                  ? [attempt]
                  : []
              ).map((hist, hi) => (
                <div key={`hist-${hi}`} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <p className="text-[11px] font-semibold text-slate-700">
                    {t("homework.results.attempt", { n: hi + 1 })}
                    {hist.mode === "mistakes_only" ? ` ${t("homework.results.mistakesOnly")}` : ""}
                    {" · "}
                    {hist.correctCount}/{hist.totalQuestions}
                  </p>
                  <ul className="mt-2 space-y-1">
                    {(hist.items ?? []).map((item) => (
                      <li
                        key={`${hi}-${item.questionId}`}
                        className="flex items-start gap-2 text-xs text-slate-700"
                      >
                        {item.isCorrect ? (
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        ) : (
                          <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                        )}
                        <span>
                          <span className="font-semibold">Q{item.questionId}.</span>{" "}
                          {item.prompt?.trim() || t("homework.results.questionFallback")}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              <p className="text-[11px] text-slate-500">{t("homework.results.masteryHidden")}</p>
            </div>
          ) : attempt.mistakes.length > 0 ? (
            <ul className="mt-3 space-y-1.5">
              {attempt.mistakes.map((m) => (
                <li
                  key={`${row.studentId}-${m.questionId}`}
                  className="rounded-lg border border-rose-100 bg-white px-3 py-2 text-xs"
                >
                  <p className="text-slate-700">
                    <span className="font-semibold text-slate-900">Q{m.questionId}.</span> {m.prompt}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="inline-flex items-center gap-1 text-rose-700">
                      <XCircle className="h-3 w-3" />
                      {t("homework.detail.answer")}{" "}
                      <span className="font-semibold">
                        {m.userAnswer || t("homework.common.emDash")}
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-emerald-700">
                      <CheckCircle2 className="h-3 w-3" />
                      {t("homework.detail.correct")}{" "}
                      <span className="font-semibold">
                        {resolveMistakeCorrectAnswer(exercise, m)}
                      </span>
                    </span>
                  </div>
                  {m.explanation && (
                    <p className="mt-1 text-[11px] italic text-slate-500">{m.explanation}</p>
                  )}
                </li>
              ))}
            </ul>
          ) : attempt.totalQuestions > 0 && attempt.correctCount >= attempt.totalQuestions ? (
            <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
              <CheckCircle2 className="h-3 w-3" />
              {t("homework.detail.allCorrect")}
            </p>
          ) : attempt.totalQuestions > 0 ? (
            <p className="mt-2 text-[11px] text-slate-500">
              {t("homework.results.mistakesNotStored", {
                c: attempt.correctCount,
                t: attempt.totalQuestions,
              })}
            </p>
          ) : null}
        </div>
      ) : hasSubmissionResults(row.submission) ? (
        <SubmittedSummary submission={row.submission!} />
      ) : overdueMissed ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-white px-3 py-3 text-[11px] text-slate-500">
          <p>{t("homework.results.noSubmissionBeforeDeadline")}</p>
        </div>
      ) : row.status === "pending" ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-white px-3 py-3 text-[11px] text-slate-500">
          <p>{t("homework.results.notStartedYet")}</p>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-200 bg-white px-3 py-3 text-[11px] text-slate-500">
          <p>{t("homework.detail.noAttempt")}</p>
        </div>
      )}
    </div>
  )
}

function StudentReviewFooter({
  row,
  homework,
  onUpdate,
  onSave,
  onRequestRetry,
  saving = false,
  retrying = false,
}: {
  row: Row
  homework: HomeworkAssignment
  onUpdate: (studentId: string, patch: Partial<Row>) => void
  onSave: (row: Row) => void
  onRequestRetry?: () => void
  saving?: boolean
  retrying?: boolean
}) {
  const { t } = useI18n()
  const isSpeaking = homework.subject === "speaking"
  const retryCount = retryCountFromEvents(row.submission)
  const canRetry = canAssignRetry(row.submission)

  return (
    <div className="shrink-0 border-t border-slate-200 bg-white px-6 py-4">
      <div className="space-y-3">
        {isSpeaking ? (
          <SpeakingRubricField
            value={row.speakingRubric}
            onChange={(speakingRubric) => onUpdate(row.studentId, { speakingRubric })}
          />
        ) : null}

        {retryCount > 0 && (
          <p className="text-[11px] text-slate-500">
            {t("homework.results.retriesAssigned", { n: retryCount })}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          {canRetry && onRequestRetry ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onRequestRetry}
              loading={retrying}
              disabled={saving}
              className="border-sky-200 text-sky-800 hover:bg-sky-50"
            >
              <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
              {t("homework.results.assignRetry")}
            </Button>
          ) : (
            <span />
          )}
          <Button
            size="sm"
            onClick={() => onSave(row)}
            loading={saving}
            disabled={!row.dirty || retrying}
            className={cn("bg-emerald-600 hover:bg-emerald-700", !row.dirty && "opacity-50")}
          >
            <Save className="h-3.5 w-3.5 mr-1.5" />
            {row.dirty ? t("common.save") : t("homework.toast.saved")}
          </Button>
        </div>
      </div>
    </div>
  )
}

function accuracyOf(sub?: HomeworkSubmission, subject?: HomeworkAssignment["subject"], exerciseSlug?: string): number {
  const a = sub?.attempt
  if (!a || a.totalQuestions === 0) return -1
  if (subject === "speaking") return speakingRecordingsCount(sub) / a.totalQuestions
  if (subject === "listening" && isPodcastHomework(subject, exerciseSlug)) {
    if (a.listeningStats?.completedListening) return 1
    return -1
  }
  return a.correctCount / a.totalQuestions
}

function statusSortRank(row: Row, dueAt: string): number {
  if (isCheatingFailed(row.submission)) return -1
  if (isOverdueRow(row, dueAt)) return STATUS_RANK.pending - 0.5
  return STATUS_RANK[row.status] ?? 99
}

function isOverdueRow(row: Row, dueAt: string): boolean {
  if (row.status === "submitted" || row.status === "graded") return false
  if (isCheatingFailed(row.submission)) return false
  if (!isDuePassed(dueAt)) return false
  return !row.submission?.submittedAt
}

function submissionTimeLabel(
  t: Translate,
  submission: HomeworkSubmission | undefined,
  dueAt: string,
): {
  primary: string
  secondary?: string
  primaryCls?: string
  secondaryCls?: string
} {
  const dueEnd = endOfDueDay(dueAt)
  const overdue = isDuePassed(dueAt)
  const submittedAt = submission?.submittedAt
  const startedAt = submission?.startedAt

  if (submittedAt) {
    const day = 24 * 60 * 60 * 1000
    const lateBy = Math.floor((new Date(submittedAt).getTime() - dueEnd) / day)
    return {
      primary: formatShortDateTime(submittedAt),
      secondary:
        lateBy > 0 ? t("homework.results.daysLate", { n: lateBy }) : t("homework.results.onTime"),
      secondaryCls: lateBy > 0 ? "text-rose-600" : "text-emerald-600",
    }
  }

  if (startedAt) {
    return {
      primary: t("homework.results.started", {
        datetime: formatShortDateTime(startedAt),
      }),
      secondary: overdue
        ? t("homework.results.overdueInProgress")
        : t("homework.status.inProgress"),
      secondaryCls: overdue ? "text-rose-600" : "text-slate-400 italic",
    }
  }

  if (overdue) {
    const daysLate = daysPastDue(dueAt)
    return {
      primary: t("homework.results.primaryOverdue"),
      secondary:
        daysLate > 0
          ? t("homework.results.pastDeadlineNotStarted", { n: daysLate })
          : `${t("homework.results.primaryOverdue")} · ${t("homework.results.notStartedLabel")}`,
      primaryCls: "font-semibold text-rose-700",
      secondaryCls: "text-rose-600",
    }
  }

  return {
    primary: t("homework.results.notStartedLabel"),
    primaryCls: "italic text-slate-400",
  }
}

function integritySortRank(sub?: HomeworkSubmission): number {
  const label = integrityDisplay(sub)
  if (!label) return 99
  return INTEGRITY_RANK[label]
}

function submittedSortTime(sub: HomeworkSubmission | undefined, dueAt: number): number {
  if (sub?.submittedAt) return new Date(sub.submittedAt).getTime()
  if (sub?.startedAt) return new Date(sub.startedAt).getTime()
  return dueAt + 1
}

function SortableTh({
  label,
  active,
  dir,
  onSort,
}: {
  label: string
  active: boolean
  dir: SortDir
  onSort: () => void
}) {
  const Icon = active ? (dir === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown
  return (
    <th className="py-3 px-3 font-semibold">
      <button
        type="button"
        onClick={onSort}
        className={cn(
          "inline-flex items-center gap-1 transition-colors hover:text-slate-800",
          active && "text-slate-800",
        )}
      >
        {label}
        <Icon className={cn("h-3.5 w-3.5", active ? "text-slate-700" : "text-slate-400")} />
      </button>
    </th>
  )
}

function accuracyClass(pct: number): string {
  if (pct >= 80) return "bg-emerald-100 text-emerald-800"
  if (pct >= 60) return "bg-sky-100 text-sky-800"
  if (pct >= 40) return "bg-amber-100 text-amber-800"
  return "bg-rose-100 text-rose-800"
}

function bandClass(score: number): string {
  if (score >= 7) return "bg-emerald-100 text-emerald-800"
  if (score >= 5.5) return "bg-sky-100 text-sky-800"
  if (score >= 4) return "bg-amber-100 text-amber-800"
  return "bg-rose-100 text-rose-800"
}

function formatDuration(t: Translate, totalSeconds: number): string {
  if (totalSeconds < 60) {
    return t("homework.detail.durationSeconds", { n: Math.round(totalSeconds) })
  }
  const m = Math.floor(totalSeconds / 60)
  const s = Math.floor(totalSeconds % 60)
  if (m < 60) {
    return s > 0 && m < 10
      ? t("homework.detail.durationMinutesSeconds", { n: m, s })
      : t("homework.detail.durationMinutes", { n: m })
  }
  const h = Math.floor(m / 60)
  return t("homework.detail.durationHours", { h, m: m % 60 })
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

function OverdueNotice({
  homework,
  submission,
  status,
}: {
  homework: HomeworkAssignment
  submission?: HomeworkSubmission
  status: HomeworkStatus
}) {
  const { t, formatDate } = useI18n()
  const daysLate = daysPastDue(homework.dueAt)
  return (
    <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-3 text-[11px] text-rose-900">
      <p className="inline-flex items-center gap-1.5 font-semibold text-rose-800">
        <AlertTriangle className="h-3.5 w-3.5" />
        {status === "in_progress" || status === "paused"
          ? t("homework.results.overdueInProgress")
          : t("homework.results.missedDeadline")}
      </p>
      <p className="mt-1">
        {t("homework.results.dueOverdue", {
          date: formatDate(homework.dueAt),
          n: daysLate,
        })}
      </p>
      {submission?.assignedAt && (
        <p className="mt-1">
          {t("homework.results.assigned", {
            datetime: formatShortDateTime(submission.assignedAt),
          })}
        </p>
      )}
      {submission?.startedAt && (
        <p className="mt-1">
          {t("homework.results.started", {
            datetime: formatShortDateTime(submission.startedAt),
          })}
        </p>
      )}
      {(submission?.entryCount ?? 0) > 0 && !submission?.submittedAt && (
        <p className="mt-1">
          {t("homework.results.openedNotSubmitted", { n: submission?.entryCount ?? 0 })}
        </p>
      )}
    </div>
  )
}

function SubmittedSummary({ submission }: { submission: HomeworkSubmission }) {
  const { t } = useI18n()
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
        {t("homework.results.submissionSummary")}
      </p>
      {submission.submittedAt && (
        <p className="mt-2 text-slate-700">
          {t("homework.results.submittedAt", {
            datetime: formatShortDateTime(submission.submittedAt),
          })}
        </p>
      )}
      {typeof submission.score === "number" && !Number.isNaN(submission.score) && (
        <p className="mt-1 tabular-nums text-slate-700">
          {t("homework.results.score", { score: submission.score.toFixed(1) })}
        </p>
      )}
      {submission.feedback && (
        <p className="mt-2 text-xs text-slate-600">{submission.feedback}</p>
      )}
      {!submission.attempt && (
        <p className="mt-2 text-[11px] text-slate-500">{t("homework.results.noBreakdown")}</p>
      )}
    </div>
  )
}

function isCheatingFailed(sub?: HomeworkSubmission): boolean {
  return (
    sub?.integrityStatus === "cheating_detected" || sub?.attempt?.failedDueToCheating === true
  )
}

function hasTrackedAppExits(sub?: HomeworkSubmission): boolean {
  return (
    !isCheatingFailed(sub) &&
    sub?.integrityStatus === "cheating_suspicion" &&
    (sub.violationCount ?? 0) > 0
  )
}

function formatViolationReasons(sub?: HomeworkSubmission): string | null {
  const reasons = [
    ...new Set(
      (sub?.events ?? [])
        .filter((e) => e.type === "violation" && e.reason)
        .map((e) => String(e.reason).replace(/_/g, " ")),
    ),
  ]
  return reasons.length > 0 ? reasons.join(", ") : null
}

function displayStatusMeta(
  t: Translate,
  status: HomeworkStatus,
  submission?: HomeworkSubmission,
  dueAt?: string,
): BadgeMeta {
  if (isCheatingFailed(submission)) {
    return {
      label: t("homework.status.failed"),
      ...FAILED_STATUS_STYLE,
    }
  }
  if (
    dueAt &&
    isDuePassed(dueAt) &&
    status !== "submitted" &&
    status !== "graded" &&
    !submission?.submittedAt
  ) {
    return {
      label: t("homework.status.overdue"),
      ...OVERDUE_STATUS_STYLE,
    }
  }
  const style = STATUS_STYLE[status] ?? STATUS_STYLE.pending
  return { label: homeworkStatusLabel(t, status), ...style }
}

function StatusBadge({ meta }: { meta: { label: string; cls: string; dot: string } }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold",
        meta.cls,
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", meta.dot)} />
      {meta.label}
    </span>
  )
}

function canAssignRetry(sub?: HomeworkSubmission): boolean {
  if (!sub) return false
  return (
    sub.status !== "pending" ||
    !!sub.attempt ||
    !!sub.startedAt ||
    (sub.entryCount ?? 0) > 0
  )
}

function retryCountFromEvents(sub?: HomeworkSubmission): number {
  return sub?.events?.filter((e) => e.type === "retry").length ?? 0
}

function integrityDisplay(
  sub?: HomeworkSubmission,
): keyof typeof INTEGRITY_STYLE | null {
  if (!sub) return null
  if (isCheatingFailed(sub)) return "detected"
  if (sub.integrityStatus === "cheating_suspicion") return "suspicion"
  if (sub.integrityStatus === "ok") return "ok"
  return null
}
