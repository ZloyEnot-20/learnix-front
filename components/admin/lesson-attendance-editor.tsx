"use client"

import { useEffect, useMemo, useState } from "react"
import { Check, Circle, Clock, FileCheck, Save, type LucideIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { lessonsApi } from "@/lib/api"
import type {
  AttendanceRecord,
  AttendanceStatus,
  LessonSession,
  Student,
} from "@/lib/admin-storage"
import { useToast } from "@/hooks/use-toast"
import { cn } from "@/lib/utils"
import { useI18n } from "@/lib/i18n/i18n-provider"

const STATUS_STYLE: Record<
  AttendanceStatus,
  { Icon: LucideIcon; labelKey: string; cls: string; activeCls: string; iconCls?: string }
> = {
  present: {
    Icon: Check,
    labelKey: "attendance.status.present",
    cls: "text-emerald-700 border-emerald-200 hover:bg-emerald-50",
    activeCls: "bg-emerald-600 text-white border-emerald-600",
  },
  late: {
    Icon: Clock,
    labelKey: "attendance.status.late",
    cls: "text-amber-700 border-amber-200 hover:bg-amber-50",
    activeCls: "bg-amber-500 text-white border-amber-500",
  },
  excused: {
    Icon: FileCheck,
    labelKey: "attendance.status.excused",
    cls: "text-sky-700 border-sky-200 hover:bg-sky-50",
    activeCls: "bg-sky-600 text-white border-sky-600",
  },
  absent: {
    Icon: Circle,
    labelKey: "attendance.status.absent",
    cls: "text-rose-700 border-rose-200 hover:bg-rose-50",
    activeCls: "bg-rose-600 text-white border-rose-600",
    iconCls: "fill-current",
  },
}

const STATUS_ORDER: AttendanceStatus[] = ["present", "late", "excused", "absent"]

function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase()
}

interface Props {
  groupId: string
  date: string
  month: string
  lesson: LessonSession | undefined
  students: Student[]
  onLessonUpdated: (lesson: LessonSession) => void
}

export function LessonAttendanceEditor({
  groupId,
  date,
  month,
  lesson,
  students,
  onLessonUpdated,
}: Props) {
  const { t } = useI18n()
  const { toast } = useToast()
  const groupStudents = useMemo(
    () => students.filter((s) => s.groupId === groupId),
    [students, groupId],
  )

  const [resolving, setResolving] = useState(false)
  const [activeLesson, setActiveLesson] = useState<LessonSession | null>(lesson ?? null)
  const [draftAttendance, setDraftAttendance] = useState<AttendanceRecord[]>([])
  const [draftTopic, setDraftTopic] = useState("")
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (lesson) {
      setActiveLesson(lesson)
      return
    }

    let cancelled = false
    setResolving(true)
    void lessonsApi
      .list({ groupId, month })
      .then((data) => {
        if (cancelled) return
        setActiveLesson(data.find((l) => l.date === date) ?? null)
      })
      .catch(() => {
        if (!cancelled) setActiveLesson(null)
      })
      .finally(() => {
        if (!cancelled) setResolving(false)
      })

    return () => {
      cancelled = true
    }
  }, [groupId, date, month, lesson])

  useEffect(() => {
    if (!activeLesson) {
      setDraftAttendance([])
      setDraftTopic("")
      return
    }
    const byStudent = new Map(activeLesson.attendance.map((a) => [a.studentId, a]))
    const marked = activeLesson.attendanceMarked === true
    setDraftAttendance(
      groupStudents.map((s) => {
        const prev = byStudent.get(s.id)
        return {
          studentId: s.id,
          status: marked ? prev?.status : undefined,
          notes: marked ? prev?.notes : undefined,
        }
      }),
    )
    setDraftTopic(activeLesson.topic?.trim() ? activeLesson.topic : t("attendance.defaultTopic"))
  }, [activeLesson, groupStudents, t])

  const attendanceLocked = activeLesson?.canceled === true
  const allStatusesSelected = draftAttendance.every((row) => row.status)
  const attendanceAlreadySaved = activeLesson?.attendanceMarked === true
  const resolvedTopic = draftTopic.trim() || t("attendance.defaultTopic")

  const setStudentStatus = (studentId: string, status: AttendanceStatus) => {
    setDraftAttendance((prev) =>
      prev.map((row) => (row.studentId === studentId ? { ...row, status } : row)),
    )
  }

  const markAllPresent = () => {
    if (attendanceLocked) return
    setDraftAttendance((prev) =>
      prev.map((row) => ({ ...row, status: "present" as AttendanceStatus })),
    )
  }

  const handleSave = async () => {
    if (!activeLesson || attendanceLocked) return
    if (!draftAttendance.every((row) => row.status)) {
      toast({ title: t("attendance.toast.selectAll"), variant: "destructive" })
      return
    }

    setSaving(true)
    try {
      const updated = await lessonsApi.update(activeLesson.id, {
        canceled: false,
        topic: resolvedTopic,
        attendance: draftAttendance as Array<AttendanceRecord & { status: AttendanceStatus }>,
      })
      setActiveLesson(updated)
      setDraftTopic(updated.topic?.trim() ? updated.topic : t("attendance.defaultTopic"))
      onLessonUpdated(updated)
      toast({
        title: attendanceAlreadySaved
          ? t("attendance.toast.updated")
          : t("attendance.toast.saved"),
      })
    } catch (err) {
      toast({
        title: t("attendance.toast.saveFailed"),
        description: err instanceof Error ? err.message : t("homework.common.pleaseTryAgain"),
        variant: "destructive",
      })
    } finally {
      setSaving(false)
    }
  }

  if (resolving && !activeLesson) {
    return (
      <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/80 p-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-10 animate-pulse rounded-lg bg-slate-200" />
        ))}
      </div>
    )
  }

  if (!activeLesson) {
    return (
      <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-4 text-center text-sm text-slate-500">
        {t("attendance.editor.loadFailed")}
      </p>
    )
  }

  if (groupStudents.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-4 text-center text-sm text-slate-500">
        {t("attendance.editor.noStudents")}
      </p>
    )
  }

  if (attendanceLocked) {
    return (
      <p className="rounded-xl border border-rose-100 bg-rose-50 px-4 py-4 text-center text-sm text-rose-700">
        {t("attendance.editor.canceledLocked")}
      </p>
    )
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <div className="min-w-0 flex-1 space-y-1">
          <Label htmlFor={`topic-${activeLesson.id}`} className="text-xs">
            {t("attendance.topicLabel")}
          </Label>
          <Input
            id={`topic-${activeLesson.id}`}
            value={draftTopic}
            onChange={(e) => setDraftTopic(e.target.value)}
            placeholder={t("attendance.topicPlaceholder")}
            className="h-8 text-sm"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={markAllPresent}
            className="border-emerald-200 text-emerald-700 hover:bg-emerald-50"
          >
            <Check className="mr-1 h-3.5 w-3.5" />
            {t("attendance.allPresent")}
          </Button>
          <Button
            size="sm"
            onClick={handleSave}
            loading={saving}
            disabled={!allStatusesSelected}
            className="bg-violet-600 hover:bg-violet-700"
          >
            <Save className="mr-1 h-3.5 w-3.5" />
            {attendanceAlreadySaved ? t("attendance.update") : t("attendance.save")}
          </Button>
        </div>
      </div>

      <ul className="divide-y divide-slate-100">
        {draftAttendance.map((row) => {
          const student = groupStudents.find((s) => s.id === row.studentId)
          return (
            <li key={row.studentId} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
              <div className="flex min-w-[140px] flex-1 items-center gap-2">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-violet-700 text-[10px] font-bold text-white">
                  {initials(student?.name ?? "?")}
                </div>
                <p className="truncate text-sm font-medium text-slate-900">
                  {student?.name ?? t("homework.common.emDash")}
                </p>
              </div>
              <div className="flex flex-wrap gap-1">
                {STATUS_ORDER.map((value) => {
                  const opt = STATUS_STYLE[value]
                  const StatusIcon = opt.Icon
                  return (
                    <button
                      key={value}
                      type="button"
                      title={t(opt.labelKey)}
                      aria-label={t(opt.labelKey)}
                      onClick={() => setStudentStatus(row.studentId, value)}
                      className={cn(
                        "inline-flex h-7 w-7 items-center justify-center rounded-md border transition-colors",
                        row.status === value ? opt.activeCls : opt.cls,
                      )}
                    >
                      <StatusIcon className={cn("h-3.5 w-3.5", opt.iconCls)} />
                    </button>
                  )
                })}
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
