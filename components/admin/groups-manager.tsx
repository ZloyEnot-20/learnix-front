"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { useParams, useRouter } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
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
import { Plus, Trash2, Users, UserPlus, ArrowLeft, CalendarDays, Wallet, Clock, Pencil, Phone, Search } from "lucide-react"
import type { Group, LessonSession, Payment, StaffUser, Student } from "@/lib/admin-storage"
import { groupMemberCount, studentsInGroup } from "@/lib/admin-storage"
import { getGroupSummaries, invalidateGroups } from "@/lib/admin-cache"
import { useAdminData } from "@/lib/admin-data-context"
import { isEntryTestGroup, selectableGroups } from "@/lib/entry-test-group"
import {
  groupsApi,
  lessonsApi,
  paymentsApi,
  roomsApi,
  subjectsApi,
  usersApi,
  type Room,
  type ScheduleConflict,
  type Subject,
} from "@/lib/api"
import { ApiError } from "@/lib/api-client"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { normalizeLessonSchedulePayload, filterLessonsForSchedule, groupToLessonSchedule } from "@/lib/lesson-schedule"
import { LessonScheduleDisplay } from "@/components/lesson-schedule-display"
import {
  createEmptyLessonSchedule,
  LessonScheduleFields,
  validateLessonScheduleForm,
  type LessonScheduleFormValues,
} from "./lesson-schedule-fields"
import { CardGridSkeleton, TableSkeleton } from "./skeletons"
import { StudentDetailModal } from "./student-detail-modal"
import { GroupAttendancePanel } from "./group-attendance-panel"
import { useToast } from "@/hooks/use-toast"
import { useAuth, isAdminType } from "@/lib/auth-context"
import { cn, formatMoney, formatThousands, parseDigits } from "@/lib/utils"
import {
  attendanceRateBadgeCls,
  computeStudentAttendanceRates,
} from "@/lib/attendance-stats"
import {
  currentPeriodMonth,
  PAYMENT_STATUS_META,
  periodMonthOf,
} from "@/lib/payment-period"

interface GroupSummary {
  expectedTotal: number
  paidTotal: number
  overdueTotal: number
  pendingTotal: number
}
const EMPTY_SUMMARY: GroupSummary = {
  expectedTotal: 0,
  paidTotal: 0,
  overdueTotal: 0,
  pendingTotal: 0,
}

function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase()
}

interface GroupsManagerProps {
  canCreate?: boolean
  onChanged?: () => void
}

export default function GroupsManager({ canCreate = true, onChanged }: GroupsManagerProps) {
  const { toast } = useToast()
  const { user } = useAuth()
  const showTeacherPicker = user ? isAdminType(user.type) : false
  const router = useRouter()
  const params = useParams<{ section?: string[] }>()
  const { students, groups, ready, refreshAll, refreshGroups, refreshStudents, patchGroup, patchStudent } =
    useAdminData()
  const manageableGroups = useMemo(() => selectableGroups(groups), [groups])
  const selectedGroupId = useMemo(() => {
    const parts = Array.isArray(params.section) ? params.section : []
    if (parts[0] !== "groups" || !parts[1]) return null
    return parts[1]
  }, [params.section])
  const openGroup = useCallback(
    (id: string) => {
      router.push(`/admin/groups/${id}`, { scroll: false })
    },
    [router],
  )
  const [summaries, setSummaries] = useState<Record<string, GroupSummary>>({})
  const [showCreate, setShowCreate] = useState(false)
  const [showAddStudent, setShowAddStudent] = useState(false)
  const [studentToAdd, setStudentToAdd] = useState("")
  const [studentDetail, setStudentDetail] = useState<Student | null>(null)
  const [creating, setCreating] = useState(false)
  const [addingStudent, setAddingStudent] = useState(false)
  const [removingId, setRemovingId] = useState<string | null>(null)
  const [showEdit, setShowEdit] = useState(false)
  const [updating, setUpdating] = useState(false)
  const [studentSearch, setStudentSearch] = useState("")
  const [attendanceScheduleRevision, setAttendanceScheduleRevision] = useState(0)
  const closeGroup = useCallback(() => {
    setStudentSearch("")
    router.push("/admin/groups", { scroll: false })
  }, [router])
  const [groupLessons, setGroupLessons] = useState<LessonSession[]>([])
  const [groupPayments, setGroupPayments] = useState<Payment[]>([])
  const [studentMetaLoading, setStudentMetaLoading] = useState(false)
  const [teachers, setTeachers] = useState<StaffUser[]>([])
  const [teachersLoading, setTeachersLoading] = useState(false)
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [rooms, setRooms] = useState<Room[]>([])
  const [pendingConflicts, setPendingConflicts] = useState<ScheduleConflict[] | null>(null)
  const [pendingConflictAction, setPendingConflictAction] = useState<"create" | "edit" | null>(null)
  const { locale, t } = useI18n()

  type GroupFormState = {
    name: string
    description: string
    monthlyFee: number
    teacherId: string
    subjectId: string
    roomId: string
  } & LessonScheduleFormValues

  const createEmptyGroupForm = useCallback(
    (): GroupFormState => ({
      name: "",
      description: "",
      monthlyFee: 1_000_000,
      teacherId: "",
      subjectId: "",
      roomId: "",
      ...createEmptyLessonSchedule(),
    }),
    [],
  )

  const subjectLabel = useCallback(
    (s: { nameUz: string; nameRu: string; nameEn: string }) =>
      locale === "ru" ? s.nameRu : locale === "en" ? s.nameEn : s.nameUz,
    [locale],
  )

  const [form, setForm] = useState<GroupFormState>(() => createEmptyGroupForm())

  const [editForm, setEditForm] = useState<GroupFormState>(() => createEmptyGroupForm())

  function groupToScheduleForm(group: Group): LessonScheduleFormValues {
    return normalizeLessonSchedulePayload({
      lessonWeekdays: group.lessonWeekdays ?? [],
      lessonStartTime: group.lessonStartTime ?? "10:00",
      lessonEndTime: group.lessonEndTime ?? "12:00",
    })
  }

  function openEditDialog(group: Group) {
    const fromList = groups.find((item) => item.id === group.id) ?? group
    setEditForm({
      name: fromList.name,
      description: fromList.description ?? "",
      monthlyFee: fromList.monthlyFee ?? 0,
      teacherId: fromList.teacherId ?? "",
      subjectId: fromList.subjectId ?? fromList.subject?.id ?? "",
      roomId: fromList.roomId ?? fromList.room?.id ?? "",
      ...groupToScheduleForm(fromList),
    })
    setShowEdit(true)
  }

  useEffect(() => {
    let cancelled = false
    subjectsApi
      .list()
      .then((list) => {
        if (!cancelled) setSubjects(list)
      })
      .catch(() => {})
    roomsApi
      .list()
      .then((list) => {
        if (!cancelled) setRooms(list)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  function openCreateDialog() {
    setForm(createEmptyGroupForm())
    setShowCreate(true)
  }

  function closeCreateDialog() {
    setShowCreate(false)
    setForm(createEmptyGroupForm())
  }

  const loadTeachers = useCallback(async () => {
    if (!showTeacherPicker) return
    setTeachersLoading(true)
    try {
      const users = await usersApi.list()
      setTeachers(users.filter((u) => u.type === "teacher"))
    } catch {
      setTeachers([])
    } finally {
      setTeachersLoading(false)
    }
  }, [showTeacherPicker])

  useEffect(() => {
    void loadTeachers()
  }, [loadTeachers])

  useEffect(() => {
    if (showCreate || showEdit) void loadTeachers()
  }, [showCreate, showEdit, loadTeachers])

  const teacherNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const teacher of teachers) map.set(teacher.id, teacher.name)
    return map
  }, [teachers])

  const loadSummaries = async (groupList: Group[], force = false) => {
    const data = await getGroupSummaries(
      groupList.map((g) => g.id),
      force,
    )
    setSummaries(data)
  }

  useEffect(() => {
    void refreshGroups(true)
  }, [refreshGroups])

  useEffect(() => {
    if (groups.length === 0) {
      setSummaries({})
      return
    }
    void loadSummaries(groups, true)
  }, [groups])

  const summaryFor = (id: string): GroupSummary => summaries[id] ?? EMPTY_SUMMARY

  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) ?? null,
    [groups, selectedGroupId],
  )

  useEffect(() => {
    if (!selectedGroupId || !ready) return
    const group = groups.find((g) => g.id === selectedGroupId)
    if (!group || isEntryTestGroup(group)) {
      router.replace("/admin/groups")
    }
  }, [selectedGroupId, groups, ready, router])

  const groupStudents = useMemo(() => {
    if (!selectedGroup) return []
    return studentsInGroup(students, selectedGroup.id)
  }, [selectedGroup, students])

  const availableStudents = useMemo(() => {
    if (!selectedGroup) return []
    const groupId = String(selectedGroup.id)
    return students.filter((s) => String(s.groupId ?? "") !== groupId)
  }, [selectedGroup, students])

  const filteredGroupStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase()
    if (!q) return groupStudents
    return groupStudents.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.login.toLowerCase().includes(q) ||
        (s.email?.toLowerCase().includes(q) ?? false) ||
        (s.phone?.toLowerCase().includes(q) ?? false),
    )
  }, [groupStudents, studentSearch])

  const loadStudentMeta = useCallback(async (groupOverride?: Group) => {
    const group = groupOverride ?? selectedGroup
    if (!group || isEntryTestGroup(group)) return
    setStudentMetaLoading(true)
    try {
      const weekdays = group.lessonWeekdays ?? []
      const [lessons, payments] = await Promise.all([
        lessonsApi.list({ groupId: group.id }),
        paymentsApi.list({ groupId: group.id }),
      ])
      setGroupLessons(filterLessonsForSchedule(lessons, weekdays))
      setGroupPayments(payments)
    } catch {
      setGroupLessons([])
      setGroupPayments([])
    } finally {
      setStudentMetaLoading(false)
    }
  }, [selectedGroup])

  useEffect(() => {
    void loadStudentMeta()
  }, [loadStudentMeta])

  const attendanceByStudent = useMemo(
    () => computeStudentAttendanceRates(
      groupLessons,
      groupStudents.map((s) => ({
        id: s.id,
        groupJoinedAt: s.groupJoinedAt ?? s.joinedAt,
      })),
    ),
    [groupLessons, groupStudents],
  )

  const paymentPeriod = currentPeriodMonth()

  const extractConflicts = (err: unknown): ScheduleConflict[] | null => {
    if (!(err instanceof ApiError) || err.status !== 409) return null
    const details = err.details as { conflicts?: ScheduleConflict[] } | undefined
    return Array.isArray(details?.conflicts) && details.conflicts.length > 0
      ? details.conflicts
      : null
  }

  const submitGroup = async (confirmConflicts = false) => {
    if (!form.name.trim()) {
      toast({ title: t("groups.nameRequired"), variant: "destructive" })
      return
    }
    const scheduleError = validateLessonScheduleForm(form)
    if (scheduleError) {
      toast({ title: t(scheduleError), variant: "destructive" })
      return
    }
    if (showTeacherPicker && !form.teacherId) {
      toast({ title: t("groups.selectTeacher"), variant: "destructive" })
      return
    }
    if (!form.subjectId) {
      toast({ title: t("groups.subjectRequired"), variant: "destructive" })
      return
    }
    setCreating(true)
    try {
      const schedule = normalizeLessonSchedulePayload(form)
      await groupsApi.create({
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        monthlyFee: Number(form.monthlyFee) || 0,
        subjectId: form.subjectId,
        roomId: form.roomId || null,
        ...(showTeacherPicker ? { teacherId: form.teacherId } : {}),
        ...schedule,
        ...(confirmConflicts ? { confirmConflicts: true } : {}),
      })
      setPendingConflicts(null)
      setPendingConflictAction(null)
      invalidateGroups()
      toast({ title: t("groups.created") })
      closeCreateDialog()
      const { groups: nextGroups } = await refreshAll(true)
      await loadSummaries(nextGroups, true)
      onChanged?.()
    } catch (err) {
      const conflicts = extractConflicts(err)
      if (conflicts) {
        setPendingConflicts(conflicts)
        setPendingConflictAction("create")
        return
      }
      toast({
        title: t("groups.createError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setCreating(false)
    }
  }

  const submitEditGroup = async (confirmConflicts = false) => {
    if (!selectedGroup) return
    if (!editForm.name.trim()) {
      toast({ title: t("groups.nameRequired"), variant: "destructive" })
      return
    }
    const scheduleError = validateLessonScheduleForm(editForm)
    if (scheduleError) {
      toast({ title: t(scheduleError), variant: "destructive" })
      return
    }
    if (showTeacherPicker && !editForm.teacherId) {
      toast({ title: t("groups.selectTeacher"), variant: "destructive" })
      return
    }
    setUpdating(true)
    try {
      const schedule = normalizeLessonSchedulePayload(editForm)
      const updated = await groupsApi.update(selectedGroup.id, {
        name: editForm.name.trim(),
        description: editForm.description.trim() || undefined,
        monthlyFee: Number(editForm.monthlyFee) || 0,
        subjectId: editForm.subjectId || undefined,
        roomId: editForm.roomId || null,
        ...(showTeacherPicker ? { teacherId: editForm.teacherId } : {}),
        ...schedule,
        ...(confirmConflicts ? { confirmConflicts: true } : {}),
      })
      setPendingConflicts(null)
      setPendingConflictAction(null)
      patchGroup(updated)
      invalidateGroups()
      toast({ title: t("groups.updated") })
      setShowEdit(false)
      setAttendanceScheduleRevision((n) => n + 1)
      await refreshGroups(true)
      await loadStudentMeta(updated)
      onChanged?.()
    } catch (err) {
      const conflicts = extractConflicts(err)
      if (conflicts) {
        setPendingConflicts(conflicts)
        setPendingConflictAction("edit")
        return
      }
      toast({
        title: t("groups.updateError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setUpdating(false)
    }
  }

  const handleAddStudentToGroup = async () => {
    if (!selectedGroup || !studentToAdd) return
    const previousStudent = students.find((s) => s.id === studentToAdd)
    setAddingStudent(true)
    try {
      await groupsApi.addMember(selectedGroup.id, studentToAdd)
      patchStudent(studentToAdd, {
        groupId: selectedGroup.id,
        groupJoinedAt: new Date().toISOString(),
        ...(typeof selectedGroup.monthlyFee === "number"
          ? { monthlyFee: selectedGroup.monthlyFee }
          : {}),
      })
      invalidateGroups()
      setStudentToAdd("")
      setShowAddStudent(false)
      const { groups: nextGroups } = await refreshAll(true)
      await loadSummaries(nextGroups, true)
      onChanged?.()
      toast({ title: t("groups.studentAdded") })
    } catch (err) {
      if (previousStudent) {
        patchStudent(studentToAdd, {
          groupId: previousStudent.groupId,
          groupJoinedAt: previousStudent.groupJoinedAt,
          monthlyFee: previousStudent.monthlyFee,
        })
      }
      toast({
        title: t("groups.addStudentError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setAddingStudent(false)
    }
  }

  const handleRemoveStudent = async (studentId: string) => {
    if (!selectedGroup) return
    setRemovingId(studentId)
    try {
      await groupsApi.removeMember(selectedGroup.id, studentId)
      invalidateGroups()
      const { groups: nextGroups } = await refreshAll(true)
      await loadSummaries(nextGroups, true)
      onChanged?.()
    } catch (err) {
      toast({
        title: t("groups.removeStudentError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setRemovingId(null)
    }
  }

  // ----- Detail view -----
  if (selectedGroupId && !selectedGroup) {
    if (!ready) {
      return (
        <div className="space-y-5">
          <div className="h-8 w-36 rounded-md bg-slate-100 animate-pulse" />
          <div className="h-44 rounded-2xl bg-slate-100 animate-pulse" />
          <TableSkeleton rows={6} columns={4} />
        </div>
      )
    }
    return null
  }

  if (selectedGroup && !isEntryTestGroup(selectedGroup)) {
    const summary = summaryFor(selectedGroup.id)
    const schedule = groupToLessonSchedule(selectedGroup)
    return (
      <>
        <div className="space-y-5">
          <Button
            variant="ghost"
            size="sm"
            onClick={closeGroup}
            className="-ml-2 text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4 mr-1.5" />
            {t("groups.back")}
          </Button>

          <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-gradient-to-br from-violet-50/80 via-white to-sky-50/60 p-6 shadow-sm">
            <span
              aria-hidden
              className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-violet-300/20 blur-3xl"
            />
            <span
              aria-hidden
              className="pointer-events-none absolute -bottom-8 -left-8 h-32 w-32 rounded-full bg-sky-300/20 blur-2xl"
            />
            <div className="relative flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                    {selectedGroup.name}
                  </h1>
                  <span className="inline-flex items-center rounded-full bg-white/80 px-2.5 py-0.5 text-xs font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200">
                    <Users className="mr-1 h-3 w-3" />
                    {t("groups.studentCount", { n: groupStudents.length })}
                  </span>
                </div>
                {selectedGroup.description ? (
                  <p className="mt-1.5 max-w-2xl text-sm text-slate-600">
                    {selectedGroup.description}
                  </p>
                ) : null}
                {showTeacherPicker && selectedGroup.teacherId ? (
                  <p className="mt-1.5 text-sm text-slate-600">
                    {t("groups.teacherLabel")}{" "}
                    <span className="font-medium text-slate-800">
                      {teacherNameById.get(selectedGroup.teacherId) ?? "—"}
                    </span>
                  </p>
                ) : null}
                {selectedGroup.room ? (
                  <p className="mt-1.5 text-sm text-slate-600">
                    {t("groups.roomLabel")}{" "}
                    <span className="font-medium text-slate-800">
                      {selectedGroup.room.name}
                      {selectedGroup.room.archived ? ` (${t("groups.roomArchived")})` : ""}
                    </span>
                  </p>
                ) : null}
                {schedule ? (
                  <div className="mt-3 inline-flex items-center gap-2 rounded-lg border border-violet-200/80 bg-white/70 px-3 py-1.5 shadow-sm">
                    <Clock className="h-4 w-4 shrink-0 text-violet-500" />
                    <LessonScheduleDisplay schedule={schedule} />
                  </div>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => openEditDialog(selectedGroup)}>
                  <Pencil className="h-4 w-4 mr-1.5" />
                  {t("common.edit")}
                </Button>
                <Button
                  size="sm"
                  onClick={() => setShowAddStudent(true)}
                  disabled={availableStudents.length === 0}
                  className="bg-primary hover:bg-primary/90"
                >
                  <UserPlus className="h-4 w-4 mr-1.5" />
                  {t("groups.addStudent")}
                </Button>
              </div>
            </div>

            <div className="relative mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
              <StatChip
                icon={Users}
                label={t("common.students")}
                value={String(groupStudents.length)}
                cls="bg-sky-50 text-sky-700"
              />
              <StatChip
                icon={Wallet}
                label={t("groups.statExpected")}
                value={formatMoney(summary.expectedTotal)}
                cls="bg-slate-100 text-slate-700"
              />
              <StatChip
                icon={Wallet}
                label={t("groups.statCollected")}
                value={formatMoney(summary.paidTotal)}
                cls="bg-emerald-50 text-emerald-700"
              />
              <StatChip
                icon={Wallet}
                label={t("groups.statOverdue")}
                value={formatMoney(summary.overdueTotal)}
                cls={summary.overdueTotal > 0 ? "bg-rose-50 text-rose-700" : "bg-slate-100 text-slate-700"}
              />
            </div>
          </div>

          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <CardTitle>{t("common.students")}</CardTitle>
                  <CardDescription>
                    {t("groups.shownOf", {
                      shown: filteredGroupStudents.length,
                      total: groupStudents.length,
                    })}
                  </CardDescription>
                </div>
                {groupStudents.length > 0 && (
                  <div className="relative w-full sm:w-64">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <Input
                      value={studentSearch}
                      onChange={(e) => setStudentSearch(e.target.value)}
                      placeholder={t("groups.searchStudents")}
                      className="pl-9"
                    />
                  </div>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {groupStudents.length === 0 ? (
                <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-12 text-center">
                  <div className="rounded-full bg-white p-3 shadow-sm">
                    <Users className="h-6 w-6 text-slate-400" />
                  </div>
                  <div>
                    <p className="font-medium text-slate-900">{t("groups.noStudentsYet")}</p>
                    <p className="mt-1 text-sm text-slate-500">{t("groups.noStudentsHint")}</p>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => setShowAddStudent(true)}
                    disabled={availableStudents.length === 0}
                    className="bg-primary hover:bg-primary/90"
                  >
                    <UserPlus className="h-4 w-4 mr-1.5" />
                    {t("groups.addStudent")}
                  </Button>
                </div>
              ) : studentMetaLoading ? (
                <TableSkeleton rows={Math.max(groupStudents.length, 4)} columns={7} />
              ) : filteredGroupStudents.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
                  {t("groups.noSearchMatch")}
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/80 text-left text-[11px] uppercase tracking-wider text-slate-500">
                        <th className="py-3 px-3 font-semibold">{t("groups.colStudent")}</th>
                        <th className="py-3 px-3 font-semibold">{t("groups.colPhone")}</th>
                        <th className="py-3 px-3 font-semibold">{t("groups.colMonthlyFee")}</th>
                        <th className="py-3 px-3 font-semibold">{t("groups.colPayment")}</th>
                        <th className="py-3 px-3 font-semibold">{t("groups.colAttendance")}</th>
                        <th className="py-3 px-3 font-semibold">{t("groups.colJoined")}</th>
                        <th className="py-3 px-3 font-semibold text-right">{t("groups.colAction")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredGroupStudents.map((s) => {
                        const payment = groupPayments.find(
                          (p) =>
                            p.studentId === s.id && periodMonthOf(p) === paymentPeriod,
                        )
                        const paymentMeta = payment
                          ? {
                              label: t(`groups.payment.${payment.status}`),
                              cls: PAYMENT_STATUS_META[payment.status].cls,
                            }
                          : {
                              label: t("groups.noInvoice"),
                              cls: "bg-slate-50 text-slate-400 border border-dashed border-slate-200",
                            }
                        const attendance = attendanceByStudent.get(s.id)
                        return (
                        <tr
                          key={s.id}
                          onClick={() => setStudentDetail(s)}
                          className="cursor-pointer border-b border-slate-100 transition-colors hover:bg-slate-50/80"
                        >
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-blue-600 text-xs font-bold text-white">
                                {initials(s.name)}
                              </div>
                              <div className="min-w-0">
                                <p className="truncate font-medium text-slate-900">{s.name}</p>
                                <p className="truncate text-xs text-slate-500">
                                  {s.login}
                                  {s.email ? ` · ${s.email}` : ""}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-slate-600 tabular-nums">
                            {s.phone ? (
                              <span className="inline-flex items-center gap-1">
                                <Phone className="h-3 w-3 text-slate-400" />
                                {s.phone}
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="py-3 px-3 tabular-nums text-slate-700">
                            {formatMoney(s.monthlyFee ?? selectedGroup.monthlyFee ?? 0)}
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={cn(
                                "inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium",
                                paymentMeta.cls,
                              )}
                            >
                              {paymentMeta.label}
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            {attendance?.rate != null ? (
                              <span
                                className={cn(
                                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
                                  attendanceRateBadgeCls(attendance.rate),
                                )}
                                title={t("groups.attendanceTitle", {
                                  attended: attendance.attended,
                                  total: attendance.total,
                                })}
                              >
                                {attendance.rate}%
                              </span>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-slate-600">
                            {new Date(s.groupJoinedAt ?? s.joinedAt).toLocaleDateString()}
                          </td>
                          <td
                            className="py-3 px-3 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleRemoveStudent(s.id)}
                              loading={removingId === s.id}
                              className="text-slate-400 hover:text-rose-600"
                              aria-label={t("groups.removeAria", { name: s.name })}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </td>
                        </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          <GroupAttendancePanel
            group={selectedGroup}
            lessonWeekdays={selectedGroup.lessonWeekdays ?? []}
            students={groupStudents}
            scheduleRevision={attendanceScheduleRevision}
            onLessonsChanged={loadStudentMeta}
            onGroupScheduleChanged={async (updated) => {
              if (updated) patchGroup(updated)
              setAttendanceScheduleRevision((n) => n + 1)
              await refreshGroups(true)
              await loadStudentMeta(updated ?? selectedGroup)
            }}
          />
        </div>

        <Dialog open={showAddStudent} onOpenChange={setShowAddStudent}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("groups.addStudentTitle")}</DialogTitle>
              <DialogDescription>{t("groups.addStudentDesc")}</DialogDescription>
            </DialogHeader>
            <Select value={studentToAdd} onValueChange={setStudentToAdd}>
              <SelectTrigger>
                <SelectValue placeholder={t("groups.chooseStudent")} />
              </SelectTrigger>
              <SelectContent>
                {availableStudents.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name} — {s.email}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <DialogFooter className="flex-row justify-end gap-2 sm:space-x-0">
              <Button onClick={handleAddStudentToGroup} loading={addingStudent} disabled={!studentToAdd} className="bg-primary hover:bg-primary/90">
                {t("common.add")}
              </Button>
              <Button variant="outline" onClick={() => setShowAddStudent(false)}>
                {t("common.cancel")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <StudentDetailModal
          student={studentDetail}
          open={!!studentDetail}
          onOpenChange={(open) => !open && setStudentDetail(null)}
        />

        <Dialog open={showEdit} onOpenChange={setShowEdit}>
          <DialogContent className="max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{t("groups.editTitle")}</DialogTitle>
              <DialogDescription>{t("groups.editDesc")}</DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="eg-name">{t("groups.nameLabel")}</Label>
                <Input
                  id="eg-name"
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="eg-desc">{t("groups.descLabel")}</Label>
                <Textarea
                  id="eg-desc"
                  rows={2}
                  value={editForm.description}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>{t("groups.subject")}</Label>
                <Select
                  value={editForm.subjectId || undefined}
                  onValueChange={(subjectId) => setEditForm({ ...editForm, subjectId })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t("groups.subjectRequired")} />
                  </SelectTrigger>
                  <SelectContent>
                    {subjects.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {subjectLabel(s)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="eg-fee">{t("groups.feeLabel")}</Label>
                <Input
                  id="eg-fee"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={formatThousands(editForm.monthlyFee)}
                  onChange={(e) =>
                    setEditForm({ ...editForm, monthlyFee: parseDigits(e.target.value) })
                  }
                  className="tabular-nums"
                />
              </div>
              {showTeacherPicker ? (
                <TeacherSelectField
                  id="eg-teacher"
                  value={editForm.teacherId}
                  teachers={teachers}
                  loading={teachersLoading}
                  onChange={(teacherId) => setEditForm({ ...editForm, teacherId })}
                />
              ) : null}
              {rooms.length > 0 ? (
                <RoomSelectField
                  id="eg-room"
                  value={editForm.roomId}
                  rooms={rooms}
                  currentRoom={selectedGroup?.room ?? null}
                  onChange={(roomId) => setEditForm({ ...editForm, roomId })}
                />
              ) : null}
              <LessonScheduleFields
                idPrefix="edit-schedule"
                value={editForm}
                onChange={(schedule) => setEditForm((prev) => ({ ...prev, ...schedule }))}
              />
            </div>
            <DialogFooter className="flex-row justify-end gap-2 sm:space-x-0">
              <Button
                onClick={() => void submitEditGroup()}
                loading={updating}
                className="bg-primary hover:bg-primary/90"
              >
                {t("common.save")}
              </Button>
              <Button variant="outline" onClick={() => setShowEdit(false)}>
                {t("common.cancel")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog
          open={!!pendingConflicts && pendingConflictAction === "edit"}
          onOpenChange={(open) => {
            if (!open) {
              setPendingConflicts(null)
              setPendingConflictAction(null)
            }
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("groups.conflictTitle")}</DialogTitle>
              <DialogDescription>{t("groups.conflictDesc")}</DialogDescription>
            </DialogHeader>
            <ul className="space-y-2 rounded-lg border border-amber-100 bg-amber-50/70 p-3 text-sm text-amber-900">
              {(pendingConflicts ?? []).map((conflict) => (
                <li key={`${conflict.type}-${conflict.groupId}`}>
                  {conflict.type === "room"
                    ? t("groups.conflictRoom", { name: conflict.groupName })
                    : t("groups.conflictTeacher", { name: conflict.groupName })}
                </li>
              ))}
            </ul>
            <DialogFooter className="flex-row justify-end gap-2 sm:space-x-0">
              <Button loading={updating} onClick={() => void submitEditGroup(true)}>
                {t("groups.conflictConfirm")}
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setPendingConflicts(null)
                  setPendingConflictAction(null)
                }}
              >
                {t("common.cancel")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </>
    )
  }

  // ----- Groups list -----
  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>{t("common.groups")}</CardTitle>
              <CardDescription>{t("groups.count", { n: manageableGroups.length })}</CardDescription>
            </div>
            {canCreate && (
              <Button onClick={openCreateDialog} className="bg-primary hover:bg-primary/90">
                <Plus className="h-4 w-4 mr-1.5" />
                {t("groups.new")}
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {!ready && groups.length === 0 ? (
            <CardGridSkeleton count={4} columns={2} />
          ) : manageableGroups.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-12 text-center">
              <div className="rounded-full bg-white p-3 shadow-sm">
                <Users className="h-6 w-6 text-slate-400" />
              </div>
              <p className="font-medium text-slate-900">{t("groups.emptyTitle")}</p>
              <p className="text-sm text-slate-500">{t("groups.emptyHint")}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {manageableGroups.map((g) => {
                const memberCount = groupMemberCount(students, g.id)
                const summary = summaryFor(g.id)
                const schedule = groupToLessonSchedule(g)
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => openGroup(g.id)}
                    className={cn(
                      "group relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 text-left transition-all",
                      "hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2",
                    )}
                  >
                    <span
                      aria-hidden
                      className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-violet-200/40 blur-2xl"
                    />
                    <div className="relative">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="truncate text-base font-semibold text-slate-900">{g.name}</h3>
                          <p className="mt-0.5 text-xs text-slate-500 line-clamp-2">
                            {g.description || t("groups.noDescription")}
                          </p>
                          {showTeacherPicker && g.teacherId ? (
                            <p className="mt-1 text-xs text-slate-500">
                              {t("groups.teacherLabel")} {teacherNameById.get(g.teacherId) ?? "—"}
                            </p>
                          ) : null}
                        </div>
                        <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                          {t("groups.studentCount", { n: memberCount })}
                        </span>
                      </div>
                      <div className="mt-4 grid grid-cols-3 gap-2 text-xs">
                        <Mini label={t("groups.statExpected")} value={formatMoney(summary.expectedTotal)} cls="text-slate-700" />
                        <Mini label={t("groups.statCollected")} value={formatMoney(summary.paidTotal)} cls="text-emerald-700" />
                        <Mini
                          label={t("groups.statOverdue")}
                          value={formatMoney(summary.overdueTotal)}
                          cls={summary.overdueTotal > 0 ? "text-rose-700" : "text-slate-400"}
                        />
                      </div>
                      <div className="mt-4 flex items-center gap-2 text-[11px] text-slate-400">
                        {schedule ? (
                          <>
                            <Clock className="h-3 w-3 shrink-0" />
                            <LessonScheduleDisplay schedule={schedule} size="xs" timeClassName="text-slate-500" />
                          </>
                        ) : (
                          <>
                            <CalendarDays className="h-3 w-3" />
                            {t("groups.createdAt", {
                              date: new Date(g.createdAt).toLocaleDateString(),
                            })}
                          </>
                        )}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={showCreate}
        onOpenChange={(open) => {
          if (open) openCreateDialog()
          else closeCreateDialog()
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("groups.createTitle")}</DialogTitle>
            <DialogDescription>{t("groups.createDesc")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="g-name">{t("groups.nameLabel")}</Label>
              <Input
                id="g-name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder={t("groups.namePh")}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="g-desc">{t("groups.descLabel")}</Label>
              <Textarea
                id="g-desc"
                rows={2}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder={t("groups.descPh")}
              />
            </div>
            <div className="space-y-1.5">
              <Label>{t("groups.subject")} *</Label>
              <Select
                value={form.subjectId || undefined}
                onValueChange={(subjectId) => setForm({ ...form, subjectId })}
              >
                <SelectTrigger>
                  <SelectValue placeholder={t("groups.subjectRequired")} />
                </SelectTrigger>
                <SelectContent>
                  {subjects.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {subjectLabel(s)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="g-fee">{t("groups.feeLabel")}</Label>
              <Input
                id="g-fee"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={formatThousands(form.monthlyFee)}
                onChange={(e) =>
                  setForm({ ...form, monthlyFee: parseDigits(e.target.value) })
                }
                placeholder="1 000 000"
                className="tabular-nums"
              />
            </div>
            {showTeacherPicker ? (
              <TeacherSelectField
                id="g-teacher"
                value={form.teacherId}
                teachers={teachers}
                loading={teachersLoading}
                onChange={(teacherId) => setForm({ ...form, teacherId })}
              />
            ) : null}
            {rooms.length > 0 ? (
              <RoomSelectField
                id="g-room"
                value={form.roomId}
                rooms={rooms}
                onChange={(roomId) => setForm({ ...form, roomId })}
              />
            ) : null}
            <LessonScheduleFields
              idPrefix="create-schedule"
              value={form}
              onChange={(schedule) => setForm((prev) => ({ ...prev, ...schedule }))}
            />
          </div>
          <DialogFooter className="flex-row justify-end gap-2 sm:space-x-0">
            <Button
              onClick={() => void submitGroup()}
              loading={creating}
              className="bg-primary hover:bg-primary/90"
            >
              {t("common.create")}
            </Button>
            <Button variant="outline" onClick={closeCreateDialog}>
              {t("common.cancel")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!pendingConflicts}
        onOpenChange={(open) => {
          if (!open) {
            setPendingConflicts(null)
            setPendingConflictAction(null)
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("groups.conflictTitle")}</DialogTitle>
            <DialogDescription>{t("groups.conflictDesc")}</DialogDescription>
          </DialogHeader>
          <ul className="space-y-2 rounded-lg border border-amber-100 bg-amber-50/70 p-3 text-sm text-amber-900">
            {(pendingConflicts ?? []).map((conflict) => (
              <li key={`${conflict.type}-${conflict.groupId}`}>
                {conflict.type === "room"
                  ? t("groups.conflictRoom", { name: conflict.groupName })
                  : t("groups.conflictTeacher", { name: conflict.groupName })}
              </li>
            ))}
          </ul>
          <DialogFooter className="flex-row justify-end gap-2 sm:space-x-0">
            <Button
              loading={creating || updating}
              onClick={() => {
                if (pendingConflictAction === "create") void submitGroup(true)
                else if (pendingConflictAction === "edit") void submitEditGroup(true)
              }}
            >
              {t("groups.conflictConfirm")}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setPendingConflicts(null)
                setPendingConflictAction(null)
              }}
            >
              {t("common.cancel")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

function RoomSelectField({
  id,
  value,
  rooms,
  currentRoom,
  onChange,
}: {
  id: string
  value: string
  rooms: Room[]
  currentRoom?: { id: string; name: string; archived?: boolean } | null
  onChange: (roomId: string) => void
}) {
  const { t } = useI18n()
  const options = [...rooms]
  if (currentRoom?.archived && !options.some((room) => room.id === currentRoom.id)) {
    options.unshift({
      id: currentRoom.id,
      name: currentRoom.name,
      capacity: null,
      archived: true,
    })
  }

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{t("groups.roomLabel")}</Label>
      <Select
        value={value || "__none__"}
        onValueChange={(next) => onChange(next === "__none__" ? "" : next)}
      >
        <SelectTrigger id={id}>
          <SelectValue placeholder={t("groups.roomOptional")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__none__">{t("groups.roomNone")}</SelectItem>
          {options.map((room) => (
            <SelectItem key={room.id} value={room.id} disabled={room.archived && room.id !== value}>
              {room.name}
              {room.archived ? ` (${t("groups.roomArchived")})` : ""}
              {room.capacity != null ? ` · ${room.capacity}` : ""}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

function TeacherSelectField({
  id,
  value,
  teachers,
  loading,
  onChange,
}: {
  id: string
  value: string
  teachers: StaffUser[]
  loading: boolean
  onChange: (teacherId: string) => void
}) {
  const { t } = useI18n()
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{t("groups.assignedTeacher")}</Label>
      {loading ? (
        <div className="h-10 animate-pulse rounded-md bg-slate-100" aria-hidden />
      ) : teachers.length === 0 ? (
        <p className="text-sm text-amber-700">{t("groups.noTeachers")}</p>
      ) : (
        <Select value={value || undefined} onValueChange={onChange}>
          <SelectTrigger id={id}>
            <SelectValue placeholder={t("groups.selectTeacher")} />
          </SelectTrigger>
          <SelectContent>
            {teachers.map((teacher) => (
              <SelectItem key={teacher.id} value={teacher.id}>
                {teacher.name}
                {teacher.login ? ` (@${teacher.login})` : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  )
}

function StatChip({
  icon: Icon,
  label,
  value,
  cls,
}: {
  icon: typeof Users
  label: string
  value: string
  cls: string
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <div className={cn("inline-flex h-7 w-7 items-center justify-center rounded-lg", cls)}>
        <Icon className="h-3.5 w-3.5" />
      </div>
      <p className="mt-2 text-lg font-bold tabular-nums text-slate-900">{value}</p>
      <p className="text-[11px] uppercase tracking-wider text-slate-500">{label}</p>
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
