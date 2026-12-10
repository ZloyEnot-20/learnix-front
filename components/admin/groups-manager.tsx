"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { useParams, useRouter } from "next/navigation"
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
import {
  Plus,
  Trash2,
  Users,
  UserPlus,
  ArrowLeft,
  CalendarDays,
  Wallet,
  Clock,
  Pencil,
  Phone,
  Search,
  EllipsisVertical,
  ArrowRightLeft,
  UserRound,
  ChevronDown,
} from "lucide-react"
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type {
  Group,
  HomeworkAssignment,
  HomeworkSubmission,
  LessonSession,
  Payment,
  StaffUser,
  Student,
} from "@/lib/admin-storage"
import { groupMemberCount, studentsInGroup } from "@/lib/admin-storage"
import {
  getGroupAttendanceSummaries,
  getGroupSummaries,
  invalidateGroups,
} from "@/lib/admin-cache"
import { useAdminData } from "@/lib/admin-data-context"
import { isEntryTestGroup, selectableGroups } from "@/lib/entry-test-group"
import { getGroupWorkspace, invalidateGroupWorkspace } from "@/lib/group-workspace"
import {
  attendanceRateBadgeCls,
  attendanceRateColor,
  computeLessonAttendanceSeries,
  computeStudentAttendanceRates,
} from "@/lib/attendance-stats"
import {
  computeConductedLessonMonthSeries,
  computeConductedLessonStat,
  conductedLessonStatus,
  conductedLessonStatusColors,
  conductedLessonStatusTone,
  filterLessonsForMonths,
  recentMonthKeys,
  resolveConductedThresholds,
  type RecentMonthSpan,
} from "@/lib/conducted-lessons"
import { MetricRing } from "@/components/admin/metric-ring"
import {
  adminApi,
  groupsApi,
  homeworkApi,
  orgApi,
  roomsApi,
  subjectsApi,
  usersApi,
  type AdminTeacherOverview,
  type GroupAttendanceSummary,
  type Room,
  type ScheduleConflict,
  type Subject,
} from "@/lib/api"
import { ApiError } from "@/lib/api-client"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { normalizeLessonSchedulePayload, groupToLessonSchedule } from "@/lib/lesson-schedule"
import { LessonScheduleDisplay } from "@/components/lesson-schedule-display"
import {
  createEmptyLessonSchedule,
  LessonScheduleFields,
  validateLessonScheduleForm,
  type LessonScheduleFormValues,
} from "./lesson-schedule-fields"
import { CardGridSkeleton, TableSkeleton } from "./skeletons"
import { StudentCombobox } from "./student-combobox"
import { StudentDetailModal } from "./student-detail-modal"
import { TeacherDetailModal } from "./teacher-detail-modal"
import {
  RecordPaymentDialog,
  type RecordPaymentTarget,
} from "./record-payment-dialog"
import { groupMonthlyFee } from "@/lib/finance"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { useToast } from "@/hooks/use-toast"
import { useAuth, isAdminType } from "@/lib/auth-context"
import { can, canViewModule } from "@/lib/rbac"
import { cn, formatThousands, parseDigits } from "@/lib/utils"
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
const EMPTY_ATTENDANCE: GroupAttendanceSummary = {
  rate: null,
  attended: 0,
  total: 0,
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
  canUpdate?: boolean
  canDelete?: boolean
  onChanged?: () => void
}

export default function GroupsManager({
  canCreate = true,
  canUpdate = true,
  canDelete = false,
  onChanged,
}: GroupsManagerProps) {
  const { toast } = useToast()
  const { user } = useAuth()
  const showTeacherPicker = user ? isAdminType(user.type) : false
  const canViewPayments = canViewModule(user?.permissions, "payments")
  const canRecordPayments =
    can(user?.permissions, "payments", "create", "own") ||
    can(user?.permissions, "payments", "create") ||
    can(user?.permissions, "payments", "update", "own") ||
    can(user?.permissions, "payments", "update")
  const router = useRouter()
  const params = useParams<{ section?: string[] }>()
  const { students, groups, ready, patchGroup, patchStudent } = useAdminData()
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
  const [attendanceSummaries, setAttendanceSummaries] = useState<
    Record<string, GroupAttendanceSummary>
  >({})
  const [showCreate, setShowCreate] = useState(false)
  const [showAddStudent, setShowAddStudent] = useState(false)
  const [studentToAdd, setStudentToAdd] = useState("")
  const [studentDetail, setStudentDetail] = useState<Student | null>(null)
  const [paymentTarget, setPaymentTarget] = useState<RecordPaymentTarget | null>(null)
  const [teacherDetail, setTeacherDetail] = useState<AdminTeacherOverview | null>(null)
  const [teacherDetailLoading, setTeacherDetailLoading] = useState(false)
  const [teacherOverviewCache, setTeacherOverviewCache] = useState<AdminTeacherOverview[] | null>(
    null,
  )
  const [creating, setCreating] = useState(false)
  const [addingStudent, setAddingStudent] = useState(false)
  const [removingId, setRemovingId] = useState<string | null>(null)
  const [transferStudent, setTransferStudent] = useState<Student | null>(null)
  const [transferTargetGroupId, setTransferTargetGroupId] = useState("")
  const [transferring, setTransferring] = useState(false)
  const [showEdit, setShowEdit] = useState(false)
  const [updating, setUpdating] = useState(false)
  const [pendingDeleteGroup, setPendingDeleteGroup] = useState<Group | null>(null)
  const [deletingGroup, setDeletingGroup] = useState(false)
  const [studentSearch, setStudentSearch] = useState("")
  const [metricsChartsOpen, setMetricsChartsOpen] = useState(false)
  const [metricsChartRange, setMetricsChartRange] = useState<RecentMonthSpan>(1)
  const [conductedThresholds, setConductedThresholds] = useState(() =>
    resolveConductedThresholds(),
  )
  const metricsChartMonthKeys = useMemo(
    () => recentMonthKeys(metricsChartRange),
    [metricsChartRange],
  )
  const closeGroup = useCallback(() => {
    setStudentSearch("")
    setMetricsChartsOpen(false)
    setMetricsChartRange(1)
    router.push("/admin/groups", { scroll: false })
  }, [router])

  useEffect(() => {
    let cancelled = false
    orgApi
      .settings()
      .then((settings) => {
        if (cancelled) return
        setConductedThresholds(
          resolveConductedThresholds({
            target: settings.conductedLessonsTarget,
            critical: settings.conductedLessonsCritical,
          }),
        )
      })
      .catch(() => {
        if (!cancelled) setConductedThresholds(resolveConductedThresholds())
      })
    return () => {
      cancelled = true
    }
  }, [])
  const [groupPayments, setGroupPayments] = useState<Payment[]>([])
  const [groupLessons, setGroupLessons] = useState<LessonSession[]>([])
  const [groupHomework, setGroupHomework] = useState<HomeworkAssignment[]>([])
  const [groupHomeworkSubs, setGroupHomeworkSubs] = useState<HomeworkSubmission[]>([])
  const [studentMetaLoading, setStudentMetaLoading] = useState(false)
  const [teachers, setTeachers] = useState<StaffUser[]>([])
  const [teachersLoading, setTeachersLoading] = useState(false)
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [rooms, setRooms] = useState<Room[]>([])
  const [formCatalogReady, setFormCatalogReady] = useState(false)
  const [pendingConflicts, setPendingConflicts] = useState<ScheduleConflict[] | null>(null)
  const [pendingConflictAction, setPendingConflictAction] = useState<"create" | "edit" | null>(null)
  const { locale, t, formatMoney, formatDate } = useI18n()
  const metricsChartRangeOptions = useMemo(
    () =>
      [
        { months: 1 as const, label: t("teachers.kpi.range.1m") },
        { months: 3 as const, label: t("teachers.kpi.range.3m") },
        { months: 6 as const, label: t("teachers.kpi.range.6m") },
        { months: 12 as const, label: t("teachers.kpi.range.1y") },
      ] as const,
    [t],
  )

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

  // Subjects / rooms / teachers only needed for create/edit dialogs — not on list mount.
  useEffect(() => {
    if (!showCreate && !showEdit) return
    if (formCatalogReady) return
    let cancelled = false
    void Promise.all([
      subjectsApi.list().then((list) => {
        if (!cancelled) setSubjects(list)
      }),
      roomsApi.list().then((list) => {
        if (!cancelled) setRooms(list)
      }),
      showTeacherPicker ? loadTeachers() : Promise.resolve(),
    ])
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setFormCatalogReady(true)
      })
    return () => {
      cancelled = true
    }
  }, [showCreate, showEdit, formCatalogReady, showTeacherPicker, loadTeachers])

  const teacherLabel = useCallback(
    (group: Group) =>
      group.teacherName?.trim() ||
      (group.teacherId
        ? teachers.find((teacher) => teacher.id === group.teacherId)?.name
        : null) ||
      "—",
    [teachers],
  )

  const openTeacherDetail = useCallback(
    async (teacherId: string) => {
      setTeacherDetailLoading(true)
      setTeacherDetail(null)
      try {
        let rows = teacherOverviewCache
        if (!rows) {
          rows = await adminApi.teachers()
          setTeacherOverviewCache(rows)
        }
        const found = rows.find((row) => row.id === teacherId) ?? null
        if (!found) {
          toast({
            title: t("teachers.loadError"),
            description: t("common.retry"),
            variant: "destructive",
          })
          return
        }
        setTeacherDetail(found)
      } catch (err) {
        toast({
          title: t("teachers.loadError"),
          description: err instanceof Error ? err.message : t("common.retry"),
          variant: "destructive",
        })
      } finally {
        setTeacherDetailLoading(false)
      }
    },
    [teacherOverviewCache, toast, t],
  )

  useEffect(() => {
    if (!canViewPayments || groups.length === 0) {
      setSummaries({})
      return
    }
    let cancelled = false
    const ids = groups.map((g) => g.id)
    void getGroupSummaries(ids, false)
      .then((data) => {
        if (!cancelled) setSummaries(data)
      })
      .catch(() => {
        if (!cancelled) setSummaries({})
      })
    return () => {
      cancelled = true
    }
  }, [groups, canViewPayments])

  useEffect(() => {
    if (groups.length === 0) {
      setAttendanceSummaries({})
      return
    }
    let cancelled = false
    const ids = groups.map((g) => g.id)
    void getGroupAttendanceSummaries(ids, false)
      .then((data) => {
        if (!cancelled) setAttendanceSummaries(data)
      })
      .catch(() => {
        if (!cancelled) setAttendanceSummaries({})
      })
    return () => {
      cancelled = true
    }
  }, [groups])

  const summaryFor = (id: string): GroupSummary => summaries[id] ?? EMPTY_SUMMARY
  const attendanceFor = (id: string): GroupAttendanceSummary =>
    attendanceSummaries[id] ?? EMPTY_ATTENDANCE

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

  const groupNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const g of groups) map.set(g.id, g.name)
    return map
  }, [groups])

  const openAddStudentModal = useCallback(() => {
    setStudentToAdd("")
    setShowAddStudent(true)
  }, [])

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

  const studentMetaGroupId =
    selectedGroup && !isEntryTestGroup(selectedGroup) ? selectedGroup.id : null

  const applyGroupMeta = useCallback(
    (
      payments: Payment[],
      lessons: LessonSession[],
      homework: HomeworkAssignment[],
      submissions: HomeworkSubmission[],
    ) => {
      setGroupPayments(payments)
      setGroupLessons(lessons)
      setGroupHomework(homework)
      setGroupHomeworkSubs(submissions)
    },
    [],
  )

  const loadStudentMeta = useCallback(
    async (groupOverride?: Group) => {
      const group = groupOverride ?? selectedGroup
      if (!group || isEntryTestGroup(group)) return
      setStudentMetaLoading(true)
      try {
        invalidateGroupWorkspace(group.id)
        const [ws, check] = await Promise.all([
          getGroupWorkspace(group.id, true),
          homeworkApi.check().catch(() => ({ assignments: [], records: [] })),
        ])
        applyGroupMeta(
          ws.payments,
          ws.lessons,
          check.assignments.filter((h) => h.groupId === group.id),
          check.records,
        )
      } catch {
        applyGroupMeta([], [], [], [])
      } finally {
        setStudentMetaLoading(false)
      }
    },
    [selectedGroup, applyGroupMeta],
  )

  useEffect(() => {
    if (!studentMetaGroupId) {
      applyGroupMeta([], [], [], [])
      setStudentMetaLoading(false)
      return
    }
    let cancelled = false
    setStudentMetaLoading(true)
    void Promise.all([
      getGroupWorkspace(studentMetaGroupId),
      homeworkApi.check().catch(() => ({ assignments: [], records: [] })),
    ])
      .then(([ws, check]) => {
        if (cancelled) return
        applyGroupMeta(
          ws.payments,
          ws.lessons,
          check.assignments.filter((h) => h.groupId === studentMetaGroupId),
          check.records,
        )
      })
      .catch(() => {
        if (cancelled) return
        applyGroupMeta([], [], [], [])
      })
      .finally(() => {
        if (!cancelled) setStudentMetaLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [studentMetaGroupId, applyGroupMeta])

  const attendanceStudents = useMemo(
    () =>
      groupStudents.map((s) => ({
        id: s.id,
        groupJoinedAt: s.groupJoinedAt ?? s.joinedAt,
      })),
    [groupStudents],
  )

  const attendanceByStudent = useMemo(
    () => computeStudentAttendanceRates(groupLessons, attendanceStudents),
    [groupLessons, attendanceStudents],
  )

  const attendanceChartSeries = useMemo((): MetricChartPoint[] => {
    const periodLessons = filterLessonsForMonths(groupLessons, metricsChartMonthKeys)
    return computeLessonAttendanceSeries(periodLessons, attendanceStudents)
      .filter((point) => point.expected > 0 && point.rate != null)
      .map((point) => ({
        key: point.lessonId,
        label: shortDateLabel(point.date, locale),
        value: point.attended,
        capacity: point.expected,
        detail: point.topic,
      }))
  }, [groupLessons, attendanceStudents, locale, metricsChartMonthKeys])

  const homeworkChartSeries = useMemo((): MetricChartPoint[] => {
    const studentIds = groupStudents.map((s) => s.id)
    const studentCount = studentIds.length
    if (studentCount === 0 || groupHomework.length === 0) return []
    const monthSet = new Set(metricsChartMonthKeys)

    const byDay = new Map<
      string,
      { homeworkCount: number; done: number; titles: string[] }
    >()

    for (const hw of groupHomework) {
      const dateKey = (hw.createdAt || hw.dueAt || "").slice(0, 10)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) continue
      if (!monthSet.has(dateKey.slice(0, 7))) continue

      const entry = byDay.get(dateKey) ?? { homeworkCount: 0, done: 0, titles: [] }
      entry.homeworkCount += 1
      if (hw.title) entry.titles.push(hw.title)

      for (const studentId of studentIds) {
        const sub = groupHomeworkSubs.find(
          (row) => row.homeworkId === hw.id && row.studentId === studentId,
        )
        if (sub && (sub.status === "submitted" || sub.status === "graded")) {
          entry.done += 1
        }
      }
      byDay.set(dateKey, entry)
    }

    return [...byDay.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([dateKey, row]) => ({
        key: dateKey,
        label: shortDateLabel(dateKey, locale),
        value: row.done,
        capacity: row.homeworkCount * studentCount,
        detail:
          row.homeworkCount === 1
            ? row.titles[0]
            : t("groups.metric.homework.dayDetail", { n: row.homeworkCount }),
      }))
  }, [groupHomework, groupHomeworkSubs, groupStudents, locale, t, metricsChartMonthKeys])

  const conductedChartSeries = useMemo((): ConductedChartPoint[] => {
    const periodLessons = filterLessonsForMonths(groupLessons, metricsChartMonthKeys)
    const byMonth = new Map(
      computeConductedLessonMonthSeries(periodLessons).map((row) => [row.monthKey, row]),
    )
    return metricsChartMonthKeys
      .slice()
      .reverse()
      .map((monthKey) => {
        const row = byMonth.get(monthKey)
        const conducted = row?.conducted ?? 0
        const canceled = row?.teacherFaultCancels ?? 0
        const planned = row?.planned ?? 0
        return {
          key: monthKey,
          label: shortMonthLabel(monthKey, locale),
          conducted,
          canceled,
          planned,
          rate: planned === 0 ? 0 : Math.round((conducted / planned) * 100),
        }
      })
  }, [groupLessons, locale, metricsChartMonthKeys])

  const groupPerformance = useMemo(() => {
    const attendanceValues = [...attendanceByStudent.values()]
      .map((row) => row.rate)
      .filter((rate): rate is number => rate != null)
    const attendanceAvg =
      attendanceValues.length > 0
        ? Math.round(attendanceValues.reduce((sum, n) => sum + n, 0) / attendanceValues.length)
        : null

    const studentIds = new Set(groupStudents.map((s) => s.id))
    let homeworkExpected = 0
    let homeworkDone = 0
    for (const hw of groupHomework) {
      for (const studentId of studentIds) {
        homeworkExpected += 1
        const sub = groupHomeworkSubs.find(
          (row) => row.homeworkId === hw.id && row.studentId === studentId,
        )
        if (sub && (sub.status === "submitted" || sub.status === "graded")) {
          homeworkDone += 1
        }
      }
    }
    const homeworkRate =
      homeworkExpected > 0 ? Math.round((homeworkDone / homeworkExpected) * 100) : null

    const conducted = computeConductedLessonStat(groupLessons)
    const conductedStatus = conductedLessonStatus(conducted.rate, conductedThresholds)

    return {
      attendanceAvg,
      homeworkRate,
      conductedRate: conducted.rate,
      conductedStatus,
      conductedPlanned: conducted.planned,
      conductedHeld: conducted.conducted,
      conductedCanceled: conducted.teacherFaultCancels,
    }
  }, [
    attendanceByStudent,
    groupLessons,
    groupStudents,
    groupHomework,
    groupHomeworkSubs,
    conductedThresholds,
  ])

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

  const confirmDeleteGroup = async () => {
    if (!pendingDeleteGroup) return
    const target = pendingDeleteGroup
    setDeletingGroup(true)
    try {
      await groupsApi.remove(target.id)
      invalidateGroups()
      invalidateGroupWorkspace(target.id)
      setPendingDeleteGroup(null)
      toast({ title: t("groups.deleted") })
      onChanged?.()
      if (selectedGroupId === target.id) {
        closeGroup()
      }
    } catch (err) {
      toast({
        title: t("groups.deleteError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setDeletingGroup(false)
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
      setAddStudentQuery("")
      setAddStudentPickerOpen(false)
      setShowAddStudent(false)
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
    const previous = students.find((s) => s.id === studentId)
    setRemovingId(studentId)
    try {
      await groupsApi.removeMember(selectedGroup.id, studentId)
      patchStudent(studentId, {
        groupId: undefined,
        groupJoinedAt: undefined,
        monthlyFee: undefined,
      })
      invalidateGroups()
      onChanged?.()
      toast({ title: t("groups.studentRemoved") })
    } catch (err) {
      if (previous) {
        patchStudent(studentId, {
          groupId: previous.groupId,
          groupJoinedAt: previous.groupJoinedAt,
          monthlyFee: previous.monthlyFee,
        })
      }
      toast({
        title: t("groups.removeStudentError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setRemovingId(null)
    }
  }

  const openTransferStudent = (student: Student) => {
    const firstOther = manageableGroups.find((g) => g.id !== selectedGroup?.id)
    setTransferStudent(student)
    setTransferTargetGroupId(firstOther?.id ?? "")
  }

  const handleTransferStudent = async () => {
    if (!selectedGroup || !transferStudent || !transferTargetGroupId) return
    if (transferTargetGroupId === selectedGroup.id) return
    const target = manageableGroups.find((g) => g.id === transferTargetGroupId)
    if (!target) return
    const previous = students.find((s) => s.id === transferStudent.id)
    setTransferring(true)
    try {
      await groupsApi.addMember(transferTargetGroupId, transferStudent.id)
      patchStudent(transferStudent.id, {
        groupId: transferTargetGroupId,
        groupJoinedAt: new Date().toISOString(),
        ...(typeof target.monthlyFee === "number" ? { monthlyFee: target.monthlyFee } : {}),
      })
      invalidateGroups()
      onChanged?.()
      toast({
        title: t("groups.studentTransferred"),
        description: t("groups.studentTransferredDesc", {
          name: transferStudent.name,
          group: target.name,
        }),
      })
      setTransferStudent(null)
      setTransferTargetGroupId("")
    } catch (err) {
      if (previous) {
        patchStudent(transferStudent.id, {
          groupId: previous.groupId,
          groupJoinedAt: previous.groupJoinedAt,
          monthlyFee: previous.monthlyFee,
        })
      }
      toast({
        title: t("groups.transferStudentError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setTransferring(false)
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
    const canTransferStudents = manageableGroups.some((g) => g.id !== selectedGroup.id)
    return (
      <>
        <div className="space-y-5">
          <Button
            variant="outline"
            size="sm"
            onClick={closeGroup}
            className="border-slate-200 bg-white text-slate-700 shadow-sm hover:bg-slate-50 hover:text-slate-900"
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
                  {selectedGroup.subject ? (
                    <span className="inline-flex items-center rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-800 shadow-sm ring-1 ring-sky-200">
                      {subjectLabel(selectedGroup.subject)}
                    </span>
                  ) : null}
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
                    <button
                      type="button"
                      onClick={() => void openTeacherDetail(selectedGroup.teacherId!)}
                      disabled={teacherDetailLoading}
                      className="font-medium text-slate-800 underline decoration-slate-300 underline-offset-2 transition-colors hover:text-primary hover:decoration-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-1 disabled:opacity-60"
                    >
                      {teacherLabel(selectedGroup)}
                    </button>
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
                {canUpdate ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => openEditDialog(selectedGroup)}
                    className="border-slate-200 bg-white text-slate-700 shadow-sm hover:bg-slate-50 hover:text-slate-900"
                  >
                    <Pencil className="h-4 w-4 mr-1.5" />
                    {t("common.edit")}
                  </Button>
                ) : null}
                {canUpdate ? (
                  <Button
                    size="sm"
                    onClick={openAddStudentModal}
                    disabled={availableStudents.length === 0}
                    className="bg-primary text-primary-foreground shadow-sm hover:bg-primary/90"
                  >
                    <UserPlus className="h-4 w-4 mr-1.5" />
                    {t("groups.addStudent")}
                  </Button>
                ) : null}
                {canDelete ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPendingDeleteGroup(selectedGroup)}
                    className="border-rose-200 bg-white text-rose-700 shadow-sm hover:bg-rose-50"
                  >
                    <Trash2 className="h-4 w-4 mr-1.5" />
                    {t("common.delete")}
                  </Button>
                ) : null}
              </div>
            </div>

            <div
              className={cn(
                "relative mt-4 grid gap-2",
                canViewPayments ? "grid-cols-2 md:grid-cols-4" : "grid-cols-1 sm:grid-cols-2",
              )}
            >
              <StatChip
                icon={Users}
                label={t("common.students")}
                value={String(groupStudents.length)}
                cls="bg-sky-50 text-sky-700"
              />
              {canViewPayments ? (
                <>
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
                    cls={
                      summary.overdueTotal > 0
                        ? "bg-rose-50 text-rose-700"
                        : "bg-slate-100 text-slate-700"
                    }
                  />
                </>
              ) : null}
            </div>

            <div className="relative mt-2 space-y-2">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {studentMetaLoading ? (
                  <>
                    <div className="h-[68px] animate-pulse rounded-lg bg-slate-100" />
                    <div className="h-[68px] animate-pulse rounded-lg bg-slate-100" />
                    <div className="h-[68px] animate-pulse rounded-lg bg-slate-100" />
                  </>
                ) : (
                  <>
                    <MetricRing
                      label={t("groups.metric.attendance")}
                      value={groupPerformance.attendanceAvg}
                      color="#0ea5e9"
                      track="#e0f2fe"
                    />
                    <MetricRing
                      label={t("groups.metric.homework")}
                      value={groupPerformance.homeworkRate}
                      color="#10b981"
                      track="#d1fae5"
                    />
                    <MetricRing
                      label={t("groups.metric.conducted")}
                      value={groupPerformance.conductedRate}
                      {...conductedLessonStatusColors(groupPerformance.conductedStatus)}
                      displayValue={
                        groupPerformance.conductedCanceled > 0 &&
                        groupPerformance.conductedPlanned > 0
                          ? `${groupPerformance.conductedHeld}/${groupPerformance.conductedPlanned}`
                          : undefined
                      }
                      statusLabel={
                        groupPerformance.conductedStatus
                          ? t(`groups.metric.conducted.status.${groupPerformance.conductedStatus}`)
                          : undefined
                      }
                      statusTone={conductedLessonStatusTone(groupPerformance.conductedStatus)}
                    />
                  </>
                )}
              </div>

              {!studentMetaLoading ? (
                <>
                  <div className="flex justify-center pt-0.5">
                    <button
                      type="button"
                      onClick={() => setMetricsChartsOpen((v) => !v)}
                      aria-expanded={metricsChartsOpen}
                      className={cn(
                        "inline-flex h-9 min-w-[11.5rem] cursor-pointer items-center justify-center gap-1.5 rounded-full border px-4 text-xs font-medium transition-all duration-200",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/40",
                        metricsChartsOpen
                          ? "border-slate-300 bg-slate-900 text-white shadow-sm hover:bg-slate-800"
                          : "border-slate-200/90 bg-white text-slate-700 shadow-sm hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900",
                      )}
                    >
                      {metricsChartsOpen
                        ? t("groups.metric.charts.collapse")
                        : t("groups.metric.charts.expand")}
                      <ChevronDown
                        className={cn(
                          "h-3.5 w-3.5 transition-transform duration-300 ease-out",
                          metricsChartsOpen && "rotate-180",
                        )}
                        aria-hidden="true"
                      />
                    </button>
                  </div>

                  <div
                    className={cn(
                      "grid transition-all duration-300 ease-out motion-reduce:transition-none",
                      metricsChartsOpen
                        ? "grid-rows-[1fr] opacity-100"
                        : "grid-rows-[0fr] opacity-0",
                    )}
                  >
                    <div className="overflow-hidden">
                      <div className="mt-1 flex items-center justify-end px-0.5 pb-1.5">
                        <div
                          className="flex shrink-0 items-center gap-0.5 rounded-md bg-slate-100 p-0.5"
                          role="group"
                          aria-label={t("teachers.kpi.rangeLabel")}
                        >
                          {metricsChartRangeOptions.map((option) => {
                            const active = metricsChartRange === option.months
                            return (
                              <button
                                key={option.months}
                                type="button"
                                aria-pressed={active}
                                onClick={() => setMetricsChartRange(option.months)}
                                className={cn(
                                  "cursor-pointer rounded px-1.5 py-0.5 text-[10px] font-semibold tabular-nums transition-colors",
                                  active
                                    ? "bg-white text-slate-900 shadow-sm"
                                    : "text-slate-500 hover:text-slate-800",
                                )}
                              >
                                {option.label}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                      <div className="rounded-xl border border-slate-200/80 bg-gradient-to-b from-slate-50/80 via-white to-white p-3 shadow-sm sm:p-4">
                        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
                          <MetricChartBlock
                            series={attendanceChartSeries}
                            chartTitle={t("groups.metric.attendance.chartTitle")}
                            emptyText={t("groups.metric.attendance.empty")}
                            tooltipKey="groups.metric.attendance.tooltipCount"
                            color="#0ea5e9"
                            gradientId="metric-attendance"
                          />
                          <MetricChartBlock
                            series={homeworkChartSeries}
                            chartTitle={t("groups.metric.homework.chartTitle")}
                            emptyText={t("groups.metric.homework.empty")}
                            tooltipKey="groups.metric.homework.tooltipCount"
                            color="#10b981"
                            gradientId="metric-homework"
                          />
                          <ConductedStackedBarChart
                            series={conductedChartSeries}
                            chartTitle={t("groups.metric.conducted.chartTitle")}
                            emptyText={t("groups.metric.conducted.empty")}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              ) : null}
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-base font-semibold tracking-tight text-slate-900">
                  {t("common.students")}
                </h2>
                <p className="mt-0.5 text-sm text-slate-500">
                  {t("groups.shownOf", {
                    shown: filteredGroupStudents.length,
                    total: groupStudents.length,
                  })}
                </p>
              </div>
              {groupStudents.length > 0 ? (
                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder={t("groups.searchStudents")}
                    className="border-slate-200/80 bg-white pl-9 shadow-sm"
                  />
                </div>
              ) : null}
            </div>

            {groupStudents.length === 0 ? (
              <div className="flex flex-col items-center gap-3 rounded-2xl bg-white/70 px-4 py-12 text-center ring-1 ring-inset ring-slate-200/60">
                <div className="rounded-full bg-slate-50 p-3 shadow-sm ring-1 ring-slate-100">
                  <Users className="h-6 w-6 text-slate-400" />
                </div>
                <div>
                  <p className="font-medium text-slate-900">{t("groups.noStudentsYet")}</p>
                  <p className="mt-1 text-sm text-slate-500">{t("groups.noStudentsHint")}</p>
                </div>
                <Button
                  size="sm"
                  onClick={openAddStudentModal}
                  disabled={availableStudents.length === 0}
                  className="bg-primary text-primary-foreground shadow-sm hover:bg-primary/90"
                >
                  <UserPlus className="h-4 w-4 mr-1.5" />
                  {t("groups.addStudent")}
                </Button>
              </div>
            ) : studentMetaLoading ? (
              <TableSkeleton rows={Math.max(groupStudents.length, 4)} columns={7} />
            ) : filteredGroupStudents.length === 0 ? (
              <div className="rounded-2xl bg-white/70 px-4 py-8 text-center text-sm text-slate-500 ring-1 ring-inset ring-slate-200/60">
                {t("groups.noSearchMatch")}
              </div>
            ) : (
              <div className="max-h-[min(36rem,calc(100dvh-18rem))] overflow-auto rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/70">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 z-10 bg-white">
                    <tr className="border-b border-slate-100 text-left text-[11px] uppercase tracking-wider text-slate-500">
                      <th className="bg-white px-4 py-3 font-semibold">{t("groups.colStudent")}</th>
                      <th className="bg-white px-3 py-3 font-semibold">{t("groups.colPhone")}</th>
                      <th className="bg-white px-3 py-3 font-semibold">{t("groups.colMonthlyFee")}</th>
                      <th className="bg-white px-3 py-3 font-semibold">{t("groups.colPayment")}</th>
                      <th className="bg-white px-3 py-3 font-semibold">{t("groups.colAttendance")}</th>
                      <th className="bg-white px-3 py-3 font-semibold">{t("groups.colJoined")}</th>
                      <th className="bg-white px-4 py-3 text-right font-semibold">
                        {t("groups.colAction")}
                      </th>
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
                            cls: "bg-slate-50 text-slate-400 ring-1 ring-inset ring-slate-200/70",
                          }
                      const attendance = attendanceByStudent.get(s.id)
                      return (
                        <tr
                          key={s.id}
                          onClick={() => setStudentDetail(s)}
                          className="cursor-pointer border-b border-slate-50 transition-colors last:border-0 hover:bg-slate-50/70"
                        >
                          <td className="px-4 py-3">
                            <div className="flex min-w-0 items-center gap-3">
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
                          <td className="px-3 py-3 tabular-nums text-slate-600">
                            {s.phone ? (
                              <span className="inline-flex items-center gap-1">
                                <Phone className="h-3 w-3 text-slate-400" />
                                {s.phone}
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="px-3 py-3 tabular-nums text-slate-700">
                            {formatMoney(s.monthlyFee ?? selectedGroup.monthlyFee ?? 0)}
                          </td>
                          <td className="px-3 py-3">
                            <span
                              className={cn(
                                "inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium",
                                paymentMeta.cls,
                              )}
                            >
                              {paymentMeta.label}
                            </span>
                          </td>
                          <td className="px-3 py-3">
                            {attendance?.rate != null ? (
                              <span
                                className={cn(
                                  "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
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
                          <td className="px-3 py-3 text-slate-600">
                            {formatDate(s.groupJoinedAt ?? s.joinedAt)}
                          </td>
                          <td
                            className="px-4 py-3 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-8 w-8 p-0 text-slate-500 hover:text-slate-900"
                                  aria-label={t("groups.actionsAria", { name: s.name })}
                                  disabled={removingId === s.id}
                                >
                                  <EllipsisVertical className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-56">
                                <DropdownMenuItem onClick={() => setStudentDetail(s)}>
                                  <UserRound className="h-4 w-4" />
                                  {t("groups.viewStudent")}
                                </DropdownMenuItem>
                                {canRecordPayments ? (
                                  <DropdownMenuItem
                                    onClick={() => {
                                      setPaymentTarget({
                                        student: s,
                                        groupId: selectedGroup.id,
                                        expected:
                                          payment?.amount ??
                                          s.monthlyFee ??
                                          groupMonthlyFee(selectedGroup),
                                        periodMonth: paymentPeriod,
                                        payment: payment ?? null,
                                      })
                                    }}
                                  >
                                    <Wallet className="h-4 w-4" />
                                    {t("finance.action.recordPayment")}
                                  </DropdownMenuItem>
                                ) : null}
                                <DropdownMenuItem
                                  disabled={!canTransferStudents}
                                  onClick={() => openTransferStudent(s)}
                                >
                                  <ArrowRightLeft className="h-4 w-4" />
                                  {t("groups.transferStudent")}
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  variant="destructive"
                                  disabled={removingId === s.id}
                                  onClick={() => void handleRemoveStudent(s.id)}
                                >
                                  <Trash2 className="h-4 w-4" />
                                  {t("groups.removeFromGroup")}
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <Dialog
          open={Boolean(transferStudent)}
          onOpenChange={(open) => {
            if (!open) {
              setTransferStudent(null)
              setTransferTargetGroupId("")
            }
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("groups.transferTitle")}</DialogTitle>
              <DialogDescription>
                {t("groups.transferDesc", { name: transferStudent?.name ?? "" })}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label>{t("groups.transferTarget")}</Label>
              <Select
                value={transferTargetGroupId || undefined}
                onValueChange={setTransferTargetGroupId}
              >
                <SelectTrigger>
                  <SelectValue placeholder={t("groups.transferTargetPlaceholder")} />
                </SelectTrigger>
                <SelectContent>
                  {manageableGroups
                    .filter((g) => g.id !== selectedGroup.id)
                    .map((g) => (
                      <SelectItem key={g.id} value={g.id}>
                        {g.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => {
                  setTransferStudent(null)
                  setTransferTargetGroupId("")
                }}
              >
                {t("common.cancel")}
              </Button>
              <Button
                onClick={() => void handleTransferStudent()}
                loading={transferring}
                disabled={!transferTargetGroupId}
              >
                {t("groups.transferConfirm")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog
          open={showAddStudent}
          onOpenChange={(open) => {
            setShowAddStudent(open)
            if (!open) setStudentToAdd("")
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("groups.addStudentTitle")}</DialogTitle>
              <DialogDescription>{t("groups.addStudentDesc")}</DialogDescription>
            </DialogHeader>
            <StudentCombobox
              id="add-group-student"
              label={t("groups.chooseStudent")}
              students={availableStudents}
              groupNameById={groupNameById}
              value={studentToAdd}
              onChange={setStudentToAdd}
            />
            <DialogFooter className="flex-row justify-end gap-2 sm:space-x-0">
              <Button
                onClick={handleAddStudentToGroup}
                loading={addingStudent}
                disabled={!studentToAdd}
                className="bg-primary hover:bg-primary/90"
              >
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

        <RecordPaymentDialog
          target={paymentTarget}
          open={!!paymentTarget}
          onOpenChange={(open) => {
            if (!open) setPaymentTarget(null)
          }}
          onSaved={(saved) => {
            setGroupPayments((prev) => {
              const idx = prev.findIndex((p) => p.id === saved.id)
              if (idx >= 0) {
                const next = [...prev]
                next[idx] = saved
                return next
              }
              return [...prev, saved]
            })
          }}
        />

        <TeacherDetailModal
          teacher={teacherDetail}
          open={!!teacherDetail || teacherDetailLoading}
          loading={teacherDetailLoading}
          onOpenChange={(open) => {
            if (!open) {
              setTeacherDetail(null)
              setTeacherDetailLoading(false)
            }
          }}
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

        <ConfirmDialog
          open={!!pendingDeleteGroup}
          onOpenChange={(open) => !open && setPendingDeleteGroup(null)}
          title={t("groups.deleteTitle")}
          description={t("groups.deleteDesc", { name: pendingDeleteGroup?.name ?? "" })}
          confirmLabel={t("common.delete")}
          onConfirm={confirmDeleteGroup}
          loading={deletingGroup}
          destructive
        />
      </>
    )
  }

  // ----- Groups list -----
  return (
    <>
      <div className="space-y-5">
        {canCreate ? (
          <div className="flex justify-end">
            <Button
              onClick={openCreateDialog}
              className="bg-primary text-primary-foreground shadow-sm hover:bg-primary/90"
            >
              <Plus className="h-4 w-4 mr-1.5" />
              {t("groups.new")}
            </Button>
          </div>
        ) : null}

        {!ready && groups.length === 0 ? (
          <CardGridSkeleton count={6} columns={3} />
        ) : manageableGroups.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-2xl bg-slate-50/80 px-4 py-14 text-center ring-1 ring-inset ring-slate-200/60">
            <div className="rounded-full bg-white p-3 shadow-sm ring-1 ring-slate-100">
              <Users className="h-6 w-6 text-slate-400" />
            </div>
            <p className="font-medium text-slate-900">{t("groups.emptyTitle")}</p>
            <p className="text-sm text-slate-500">{t("groups.emptyHint")}</p>
          </div>
        ) : (
          <div className="relative">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 -mx-1 -my-1 rounded-[1.75rem] bg-gradient-to-b from-slate-50/90 via-slate-50/40 to-transparent"
            />
            <div className="relative grid grid-cols-1 gap-4 md:grid-cols-3">
              {manageableGroups.map((g) => {
                const memberCount = groupMemberCount(students, g.id)
                const summary = summaryFor(g.id)
                const attendance = attendanceFor(g.id)
                const schedule = groupToLessonSchedule(g)
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => openGroup(g.id)}
                    className={cn(
                      "group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white/90 p-5 text-left shadow-sm backdrop-blur-[2px] transition-all duration-200",
                      "hover:-translate-y-0.5 hover:border-slate-200 hover:bg-white hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2",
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
                          {g.subject ? (
                            <p className="mt-0.5 text-xs font-medium text-sky-700">
                              {subjectLabel(g.subject)}
                            </p>
                          ) : null}
                          <p className="mt-0.5 text-xs text-slate-500 line-clamp-2">
                            {g.description || t("groups.noDescription")}
                          </p>
                          {showTeacherPicker && g.teacherId ? (
                            <p className="mt-1 text-xs text-slate-500">
                              {t("groups.teacherLabel")} {teacherLabel(g)}
                            </p>
                          ) : null}
                        </div>
                        <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                          {t("groups.studentCount", { n: memberCount })}
                        </span>
                      </div>
                      <div
                        className={cn(
                          "mt-4 grid gap-2 text-xs",
                          canViewPayments ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-1",
                        )}
                      >
                        {canViewPayments ? (
                          <>
                            <Mini
                              label={t("groups.statExpected")}
                              value={formatMoney(summary.expectedTotal)}
                              cls="text-slate-700"
                            />
                            <Mini
                              label={t("groups.statCollected")}
                              value={formatMoney(summary.paidTotal)}
                              cls="text-emerald-700"
                            />
                            <Mini
                              label={t("groups.statOverdue")}
                              value={formatMoney(summary.overdueTotal)}
                              cls={summary.overdueTotal > 0 ? "text-rose-700" : "text-slate-400"}
                            />
                          </>
                        ) : null}
                        <Mini
                          label={t("groups.statAttendance")}
                          value={attendance.rate != null ? `${attendance.rate}%` : "—"}
                          cls={attendanceRateColor(attendance.rate)}
                          title={
                            attendance.total > 0
                              ? t("groups.attendanceTitle", {
                                  attended: attendance.attended,
                                  total: attendance.total,
                                })
                              : undefined
                          }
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
                              date: formatDate(g.createdAt),
                            })}
                          </>
                        )}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </div>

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

      <ConfirmDialog
        open={!!pendingDeleteGroup}
        onOpenChange={(open) => !open && setPendingDeleteGroup(null)}
        title={t("groups.deleteTitle")}
        description={t("groups.deleteDesc", { name: pendingDeleteGroup?.name ?? "" })}
        confirmLabel={t("common.delete")}
        onConfirm={confirmDeleteGroup}
        loading={deletingGroup}
        destructive
      />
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
    <div className="flex items-center gap-2.5 rounded-lg border border-slate-200/80 bg-white/90 px-2.5 py-2">
      <div className={cn("inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md", cls)}>
        <Icon className="h-3.5 w-3.5" />
      </div>
      <div className="min-w-0">
        <p className="truncate text-sm font-bold tabular-nums leading-tight text-slate-900">{value}</p>
        <p className="truncate text-[10px] uppercase tracking-wider text-slate-500">{label}</p>
      </div>
    </div>
  )
}

type MetricChartPoint = {
  key: string
  label: string
  value: number
  capacity: number
  detail?: string
}

type ConductedChartPoint = {
  key: string
  label: string
  conducted: number
  canceled: number
  planned: number
  rate: number
}

const MONTH_SHORT: Record<"uz" | "ru" | "en", string[]> = {
  uz: ["Yan", "Fev", "Mar", "Apr", "May", "Iyn", "Iyl", "Avg", "Sen", "Okt", "Noy", "Dek"],
  ru: ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"],
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
}

function monthShortName(monthIndex: number, locale: string): string {
  const key = locale === "uz" || locale === "ru" ? locale : "en"
  return MONTH_SHORT[key][monthIndex] ?? String(monthIndex + 1)
}

function shortDateLabel(date: string, locale: string): string {
  const [y, m, d] = date.split("-").map(Number)
  if (!y || !m || !d) return date
  return `${d} ${monthShortName(m - 1, locale)}`
}

function shortMonthLabel(monthKey: string, locale: string): string {
  const [y, m] = monthKey.split("-").map(Number)
  if (!y || !m) return monthKey
  const yy = String(y).slice(-2)
  return `${monthShortName(m - 1, locale)} '${yy}`
}

function MetricChartBlock({
  series,
  chartTitle,
  emptyText,
  tooltipKey,
  color,
  gradientId,
}: {
  series: MetricChartPoint[]
  chartTitle: string
  emptyText: string
  tooltipKey: string
  color: string
  gradientId: string
}) {
  const { t } = useI18n()
  const hasChart = series.length > 0
  const yMax = Math.max(1, ...series.map((p) => Math.max(p.value, p.capacity)))

  return (
    <div className="min-w-0">
      <p className="mb-2 text-xs font-semibold text-slate-700">{chartTitle}</p>
      {!hasChart ? (
        <div className="flex h-44 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-white/80 px-3 text-center text-xs text-slate-500">
          {emptyText}
        </div>
      ) : (
        <div className="h-48 w-full sm:h-52">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={series} margin={{ top: 10, right: 8, left: 4, bottom: 4 }}>
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={color} stopOpacity={0.28} />
                  <stop offset="100%" stopColor={color} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 10, fill: "#64748b" }}
                tickLine={false}
                axisLine={{ stroke: "#e2e8f0" }}
                interval="preserveStartEnd"
                minTickGap={20}
              />
              <YAxis
                domain={[0, yMax]}
                allowDecimals={false}
                tick={{ fontSize: 10, fill: "#64748b" }}
                tickLine={false}
                axisLine={false}
                width={28}
                tickCount={Math.min(yMax + 1, 6)}
              />
              <Tooltip
                cursor={{ stroke: color, strokeOpacity: 0.25, strokeWidth: 1 }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null
                  const point = payload[0]?.payload as MetricChartPoint | undefined
                  if (!point) return null
                  return (
                    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-md shadow-slate-200/50">
                      <p className="text-xs font-semibold text-slate-800">{point.label}</p>
                      {point.detail ? (
                        <p className="mt-0.5 max-w-[180px] truncate text-[11px] text-slate-500">
                          {point.detail}
                        </p>
                      ) : null}
                      <p className="mt-1.5 text-xs font-medium tabular-nums text-slate-700">
                        {t(tooltipKey, {
                          value: point.value,
                          capacity: point.capacity,
                        })}
                      </p>
                    </div>
                  )
                }}
              />
              <Line
                type="monotone"
                dataKey="capacity"
                stroke="#94a3b8"
                strokeDasharray="5 4"
                strokeWidth={1.5}
                dot={false}
                activeDot={false}
                isAnimationActive={false}
                legendType="none"
              />
              <Area
                type="monotone"
                dataKey="value"
                stroke={color}
                strokeWidth={2.25}
                fill={`url(#${gradientId})`}
                dot={{
                  r: series.length <= 10 ? 3.5 : 0,
                  fill: color,
                  stroke: "#fff",
                  strokeWidth: 1.5,
                }}
                activeDot={{ r: 5, fill: color, stroke: "#fff", strokeWidth: 2 }}
                isAnimationActive
                animationDuration={450}
                animationEasing="ease-out"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  )
}

const CONDUCTED_BAR_GREEN = "#10b981"
const CONDUCTED_BAR_RED = "#f43f5e"

/** Rounded rect path for stacked bars (top and/or bottom corners). */
function roundedBarPath(
  x: number,
  y: number,
  width: number,
  height: number,
  topRadius: number,
  bottomRadius: number,
): string {
  const tr = Math.min(topRadius, width / 2, height)
  const br = Math.min(bottomRadius, width / 2, Math.max(0, height - tr))
  const right = x + width
  const bottom = y + height
  return [
    `M${x},${y + tr}`,
    tr > 0 ? `Q${x},${y} ${x + tr},${y}` : `L${x},${y}`,
    `L${right - tr},${y}`,
    tr > 0 ? `Q${right},${y} ${right},${y + tr}` : `L${right},${y}`,
    `L${right},${bottom - br}`,
    br > 0 ? `Q${right},${bottom} ${right - br},${bottom}` : `L${right},${bottom}`,
    `L${x + br},${bottom}`,
    br > 0 ? `Q${x},${bottom} ${x},${bottom - br}` : `L${x},${bottom}`,
    "Z",
  ].join(" ")
}

function ConductedStackedBarChart({
  series,
  chartTitle,
  emptyText,
}: {
  series: ConductedChartPoint[]
  chartTitle: string
  emptyText: string
}) {
  const { t } = useI18n()
  const hasChart = series.length > 0
  const yMax = Math.max(1, ...series.map((p) => p.planned))
  const barSize = series.length <= 4 ? 36 : series.length <= 8 ? 28 : 20

  return (
    <div className="min-w-0">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="text-xs font-semibold text-slate-700">{chartTitle}</p>
        {hasChart ? (
          <div className="flex items-center gap-3 text-[10px] text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2 w-2 rounded-[2px]"
                style={{ backgroundColor: CONDUCTED_BAR_GREEN }}
                aria-hidden
              />
              {t("groups.metric.conducted.legend.held")}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2 w-2 rounded-[2px]"
                style={{ backgroundColor: CONDUCTED_BAR_RED }}
                aria-hidden
              />
              {t("groups.metric.conducted.legend.canceled")}
            </span>
          </div>
        ) : null}
      </div>
      {!hasChart ? (
        <div className="flex h-44 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-white/80 px-3 text-center text-xs text-slate-500">
          {emptyText}
        </div>
      ) : (
        <div className="h-48 w-full sm:h-52">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={series}
              margin={{ top: 10, right: 8, left: 4, bottom: 4 }}
              barCategoryGap="28%"
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 10, fill: "#64748b" }}
                tickLine={false}
                axisLine={{ stroke: "#e2e8f0" }}
                interval="preserveStartEnd"
                minTickGap={16}
              />
              <YAxis
                domain={[0, yMax]}
                allowDecimals={false}
                tick={{ fontSize: 10, fill: "#64748b" }}
                tickLine={false}
                axisLine={false}
                width={28}
                tickCount={Math.min(yMax + 1, 6)}
              />
              <Tooltip
                cursor={{ fill: "rgba(148, 163, 184, 0.08)" }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null
                  const point = payload[0]?.payload as ConductedChartPoint | undefined
                  if (!point) return null
                  return (
                    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-md shadow-slate-200/50">
                      <p className="text-xs font-semibold text-slate-800">{point.label}</p>
                      <p className="mt-1.5 text-xs font-medium tabular-nums text-slate-700">
                        {point.canceled > 0
                          ? t("groups.metric.conducted.tooltipStackedCounts", {
                              conducted: point.conducted,
                              canceled: point.canceled,
                            })
                          : t("groups.metric.conducted.tooltipStacked", {
                              conducted: point.conducted,
                              canceled: point.canceled,
                              rate: point.rate,
                            })}
                      </p>
                    </div>
                  )
                }}
              />
              <Bar
                dataKey="conducted"
                name="conducted"
                stackId="lessons"
                fill={CONDUCTED_BAR_GREEN}
                barSize={barSize}
                isAnimationActive
                animationDuration={450}
                animationEasing="ease-out"
                shape={(props) => {
                  const { x, y, width, height, fill, payload } = props as {
                    x: number
                    y: number
                    width: number
                    height: number
                    fill: string
                    payload: ConductedChartPoint
                  }
                  if (height <= 0) return <g />
                  const topRadius = payload.canceled > 0 ? 0 : 4
                  return (
                    <path
                      d={roundedBarPath(x, y, width, height, topRadius, 0)}
                      fill={fill}
                    />
                  )
                }}
              >
                <LabelList
                  dataKey="rate"
                  content={({ x, y, width, height, value, index }) => {
                    const point = typeof index === "number" ? series[index] : undefined
                    const barHeight = typeof height === "number" ? height : 0
                    const barWidth = typeof width === "number" ? width : 0
                    if (
                      !point ||
                      point.conducted <= 0 ||
                      barHeight < 14 ||
                      barWidth < 16 ||
                      typeof x !== "number" ||
                      typeof y !== "number"
                    ) {
                      return null
                    }
                    const label =
                      point.canceled > 0 ? String(point.conducted) : `${value}%`
                    return (
                      <text
                        x={x + barWidth / 2}
                        y={y + barHeight / 2}
                        fill="#ffffff"
                        textAnchor="middle"
                        dominantBaseline="central"
                        className="tabular-nums"
                        style={{ fontSize: 10, fontWeight: 600 }}
                      >
                        {label}
                      </text>
                    )
                  }}
                />
              </Bar>
              <Bar
                dataKey="canceled"
                name="canceled"
                stackId="lessons"
                fill={CONDUCTED_BAR_RED}
                barSize={barSize}
                isAnimationActive
                animationDuration={450}
                animationEasing="ease-out"
                shape={(props) => {
                  const { x, y, width, height, fill } = props as {
                    x: number
                    y: number
                    width: number
                    height: number
                    fill: string
                  }
                  if (height <= 0) return <g />
                  return (
                    <path d={roundedBarPath(x, y, width, height, 4, 0)} fill={fill} />
                  )
                }}
              >
                <LabelList
                  dataKey="canceled"
                  content={({ x, y, width, height, value, index }) => {
                    const point = typeof index === "number" ? series[index] : undefined
                    const barHeight = typeof height === "number" ? height : 0
                    const barWidth = typeof width === "number" ? width : 0
                    const canceled =
                      typeof value === "number" ? value : Number(value ?? 0)
                    if (
                      !point ||
                      canceled <= 0 ||
                      barHeight < 12 ||
                      barWidth < 12 ||
                      typeof x !== "number" ||
                      typeof y !== "number"
                    ) {
                      return null
                    }
                    return (
                      <text
                        x={x + barWidth / 2}
                        y={y + barHeight / 2}
                        fill="#ffffff"
                        textAnchor="middle"
                        dominantBaseline="central"
                        className="tabular-nums"
                        style={{ fontSize: 9, fontWeight: 600 }}
                      >
                        {canceled}
                      </text>
                    )
                  }}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  )
}

function Mini({
  label,
  value,
  cls,
  title,
}: {
  label: string
  value: string
  cls: string
  title?: string
}) {
  return (
    <div title={title}>
      <p className="text-[10px] uppercase tracking-wider text-slate-400">{label}</p>
      <p className={cn("font-semibold tabular-nums", cls)}>{value}</p>
    </div>
  )
}
