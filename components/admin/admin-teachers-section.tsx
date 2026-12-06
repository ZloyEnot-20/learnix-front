"use client"

import { useEffect, useMemo, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  BookOpen,
  ChevronRight,
  Clock,
  GraduationCap,
  RefreshCw,
  Search,
  Users,
} from "lucide-react"
import { adminApi, type AdminTeacherOverview } from "@/lib/api"
import { studentsInGroup, type Student } from "@/lib/admin-storage"
import { useAdminData } from "@/lib/admin-data-context"
import { TableSkeleton } from "./skeletons"
import { cn } from "@/lib/utils"
import { useToast } from "@/hooks/use-toast"
import { useI18n } from "@/lib/i18n/i18n-provider"

interface Props {
  onSelectStudentsForTeacher?: (teacherId: string) => void
  onSelectTab?: (id: string) => void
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

function studentInitials(name: string): string {
  return initials(name) || "?"
}

export default function AdminTeachersSection({ onSelectTab }: Props) {
  const { toast } = useToast()
  const { t, formatRelativeTime } = useI18n()
  const { students, groups } = useAdminData()
  const [teachers, setTeachers] = useState<AdminTeacherOverview[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [search, setSearch] = useState("")
  const [selected, setSelected] = useState<AdminTeacherOverview | null>(null)
  const [groupFilter, setGroupFilter] = useState<string>("all")
  const [studentQuery, setStudentQuery] = useState("")

  const load = async () => {
    try {
      const rows = await adminApi.teachers()
      setTeachers(rows)
    } catch (err) {
      toast({
        title: t("teachers.loadError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const rows = !q
      ? teachers
      : teachers.filter(
          (t) =>
            t.name.toLowerCase().includes(q) ||
            t.groupNames.some((g) => g.toLowerCase().includes(q)),
        )
    return [...rows].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))
  }, [teachers, search])

  const totals = useMemo(() => {
    return {
      teachers: teachers.length,
      students: teachers.reduce((sum, t) => sum + (t.studentCount || 0), 0),
      toReview: teachers.reduce((sum, t) => sum + (t.pendingReview || 0), 0),
      online: teachers.filter((t) => t.isOnline).length,
    }
  }, [teachers])

  const teacherGroups = useMemo(() => {
    if (!selected) return []
    const byId = new Map(groups.map((g) => [g.id, g]))
    return selected.groupIds
      .map((id, idx) => {
        const g = byId.get(id)
        const name = g?.name ?? selected.groupNames[idx] ?? id
        const members = studentsInGroup(students, id)
        return {
          id,
          name,
          studentCount: members.length,
          subjectName:
            g?.subject?.nameEn || g?.subject?.nameRu || g?.subject?.nameUz || null,
          schedule:
            g?.lessonWeekdays?.length && g.lessonStartTime
              ? `${g.lessonStartTime}${g.lessonEndTime ? `–${g.lessonEndTime}` : ""}`
              : null,
        }
      })
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))
  }, [selected, groups, students])

  const teacherStudents = useMemo(() => {
    if (!selected) return [] as Array<Student & { groupName: string }>
    const groupIds = new Set(selected.groupIds)
    const nameById = new Map(teacherGroups.map((g) => [g.id, g.name]))
    const rows = students
      .filter((s) => s.groupId && groupIds.has(s.groupId) && s.isActive !== false && !s.deletedAt)
      .map((s) => ({
        ...s,
        groupName: (s.groupId && nameById.get(s.groupId)) || t("common.noGroups"),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))
    return rows
  }, [selected, students, teacherGroups, t])

  const visibleStudents = useMemo(() => {
    let rows = teacherStudents
    if (groupFilter !== "all") {
      rows = rows.filter((s) => s.groupId === groupFilter)
    }
    const q = studentQuery.trim().toLowerCase()
    if (q) {
      rows = rows.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.login.toLowerCase().includes(q) ||
          s.groupName.toLowerCase().includes(q),
      )
    }
    return rows
  }, [teacherStudents, groupFilter, studentQuery])

  const openTeacher = (teacher: AdminTeacherOverview) => {
    setSelected(teacher)
    setGroupFilter("all")
    setStudentQuery("")
  }

  if (loading) return <TableSkeleton rows={8} columns={6} />

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">{t("common.teachers")}</p>
            <p className="text-2xl font-bold tabular-nums text-slate-900">{totals.teachers}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">{t("common.online")}</p>
            <p className="text-2xl font-bold tabular-nums text-emerald-700">{totals.online}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">{t("common.students")}</p>
            <p className="text-2xl font-bold tabular-nums text-slate-900">{totals.students}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">{t("common.toReview")}</p>
            <p
              className={cn(
                "text-2xl font-bold tabular-nums",
                totals.toReview > 0 ? "text-rose-700" : "text-slate-900",
              )}
            >
              {totals.toReview}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-lg">{t("section.teachers.title")}</CardTitle>
            <CardDescription>{t("teachers.subtitle")}</CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setRefreshing(true)
              void load()
            }}
            disabled={refreshing}
          >
            <RefreshCw className={cn("mr-2 h-4 w-4", refreshing && "animate-spin")} />
            {t("common.refresh")}
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("teachers.searchPlaceholder")}
              className="pl-9"
            />
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="min-w-[200px]">{t("teachers.columnTeacher")}</TableHead>
                  <TableHead className="w-[120px]">{t("common.status")}</TableHead>
                  <TableHead className="w-[100px] text-right">{t("common.students")}</TableHead>
                  <TableHead className="w-[110px] text-right">{t("common.toReview")}</TableHead>
                  <TableHead className="min-w-[220px]">{t("teachers.columnGroups")}</TableHead>
                  <TableHead className="w-[90px]" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((teacher) => {
                  const isSelected = selected?.id === teacher.id
                  return (
                    <TableRow
                      key={teacher.id}
                      className={cn(
                        "cursor-pointer",
                        isSelected && "bg-slate-50",
                      )}
                      onClick={() => openTeacher(teacher)}
                    >
                      <TableCell>
                        <div className="flex items-center gap-3">
                          {teacher.avatarUrl ? (
                            <img
                              src={teacher.avatarUrl}
                              alt=""
                              className="h-9 w-9 shrink-0 rounded-full object-cover"
                            />
                          ) : (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">
                              {initials(teacher.name)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="truncate font-medium text-slate-900">{teacher.name}</p>
                            <p className="truncate text-xs text-slate-500">
                              {t("teachers.lastActive", {
                                time: formatRelativeTime(teacher.lastActivityAt),
                              })}
                            </p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <span className="inline-flex items-center gap-1.5 text-sm text-slate-700">
                          <span
                            className={cn(
                              "h-2 w-2 rounded-full",
                              teacher.isOnline ? "bg-emerald-500" : "bg-slate-300",
                            )}
                          />
                          {teacher.isOnline ? t("common.online") : t("common.offline")}
                        </span>
                      </TableCell>
                      <TableCell className="text-right tabular-nums font-medium text-slate-900">
                        {teacher.studentCount}
                      </TableCell>
                      <TableCell
                        className={cn(
                          "text-right tabular-nums font-medium",
                          teacher.pendingReview > 0 ? "text-rose-700" : "text-slate-500",
                        )}
                      >
                        {teacher.pendingReview}
                      </TableCell>
                      <TableCell>
                        {teacher.groupNames.length === 0 ? (
                          <span className="text-sm text-slate-400">{t("common.noGroups")}</span>
                        ) : (
                          <div className="flex max-w-[320px] flex-wrap gap-1">
                            {teacher.groupNames.slice(0, 3).map((name, idx) => (
                              <Badge
                                key={`${teacher.id}-g-${idx}`}
                                variant="secondary"
                                className="max-w-[140px] truncate font-normal"
                                title={name}
                              >
                                {name}
                              </Badge>
                            ))}
                            {teacher.groupNames.length > 3 ? (
                              <Badge variant="outline" className="font-normal">
                                +{teacher.groupNames.length - 3}
                              </Badge>
                            ) : null}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 px-2 text-slate-500"
                          onClick={(e) => {
                            e.stopPropagation()
                            openTeacher(teacher)
                          }}
                        >
                          {t("common.open")}
                          <ChevronRight className="ml-1 h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>

          {filtered.length === 0 && (
            <p className="py-8 text-center text-sm text-slate-500">{t("teachers.empty")}</p>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={!!selected}
        onOpenChange={(open) => {
          if (!open) {
            setSelected(null)
            setGroupFilter("all")
            setStudentQuery("")
          }
        }}
      >
        <DialogContent className="flex max-h-[90vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
          {selected ? (
            <>
              <DialogHeader className="shrink-0 space-y-0 border-b border-slate-100 px-5 py-4 pr-12 text-left sm:px-6">
                <div className="flex items-start gap-3">
                  {selected.avatarUrl ? (
                    <img
                      src={selected.avatarUrl}
                      alt=""
                      className="h-12 w-12 shrink-0 rounded-2xl object-cover"
                    />
                  ) : (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-sm font-semibold text-white">
                      {initials(selected.name)}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <DialogTitle className="truncate text-left text-lg">
                      {selected.name}
                    </DialogTitle>
                    <DialogDescription className="mt-1 text-left">
                      {t("teachers.detailStats", {
                        students: selected.studentCount,
                        reviews: selected.pendingReview,
                      })}
                    </DialogDescription>
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                          selected.isOnline
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                            : "border-slate-200 bg-slate-50 text-slate-600",
                        )}
                      >
                        <span
                          className={cn(
                            "h-1.5 w-1.5 rounded-full",
                            selected.isOnline ? "bg-emerald-500" : "bg-slate-300",
                          )}
                          aria-hidden="true"
                        />
                        {selected.isOnline ? t("common.online") : t("common.offline")}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {t("teachers.lastActiveLabel", {
                          time: formatRelativeTime(selected.lastActivityAt),
                        })}
                      </span>
                    </div>
                  </div>
                </div>
              </DialogHeader>

              <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4 sm:px-6">
                {/* Groups */}
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">
                      {t("teachers.modalGroups")}
                      <span className="ml-1.5 font-normal text-slate-400">
                        ({teacherGroups.length})
                      </span>
                    </h3>
                    {groupFilter !== "all" ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 cursor-pointer px-2 text-xs"
                        onClick={() => setGroupFilter("all")}
                      >
                        {t("teachers.clearGroupFilter")}
                      </Button>
                    ) : null}
                  </div>

                  {teacherGroups.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center">
                      <Users className="mx-auto h-5 w-5 text-slate-300" aria-hidden="true" />
                      <p className="mt-2 text-sm font-medium text-slate-700">
                        {t("common.noGroups")}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {t("teachers.noGroupsHint")}
                      </p>
                    </div>
                  ) : (
                    <div
                      className="grid gap-2 sm:grid-cols-2"
                      role="group"
                      aria-label={t("teachers.modalGroups")}
                    >
                      {teacherGroups.map((g) => {
                        const pressed = groupFilter === g.id
                        return (
                          <button
                            key={g.id}
                            type="button"
                            aria-pressed={pressed}
                            onClick={() =>
                              setGroupFilter((prev) => (prev === g.id ? "all" : g.id))
                            }
                            className={cn(
                              "cursor-pointer rounded-xl border p-3 text-left transition-all duration-150",
                              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-1",
                              pressed
                                ? "border-slate-900 bg-slate-900 text-white shadow-sm"
                                : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50",
                            )}
                          >
                            <div className="flex items-start gap-2.5">
                              <span
                                className={cn(
                                  "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                                  pressed
                                    ? "bg-white/15 text-white"
                                    : "bg-sky-50 text-sky-700",
                                )}
                              >
                                <BookOpen className="h-4 w-4" aria-hidden="true" />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-semibold">
                                  {g.name}
                                </span>
                                <span
                                  className={cn(
                                    "mt-0.5 block text-[11px]",
                                    pressed ? "text-white/70" : "text-slate-500",
                                  )}
                                >
                                  {t("teachers.groupStudentCount", { n: g.studentCount })}
                                  {g.subjectName ? ` · ${g.subjectName}` : ""}
                                </span>
                                {g.schedule ? (
                                  <span
                                    className={cn(
                                      "mt-1 inline-flex items-center gap-1 text-[10px]",
                                      pressed ? "text-white/60" : "text-slate-400",
                                    )}
                                  >
                                    <Clock className="h-3 w-3" aria-hidden="true" />
                                    {g.schedule}
                                  </span>
                                ) : null}
                              </span>
                            </div>
                          </button>
                        )
                      })}
                    </div>
                  )}
                  {teacherGroups.length > 0 ? (
                    <p className="text-[11px] text-slate-500">{t("teachers.groupFilterHint")}</p>
                  ) : null}
                </section>

                {/* Students */}
                <section className="space-y-2.5">
                  <div className="flex flex-wrap items-end justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">
                      {t("teachers.modalStudents")}
                      <span className="ml-1.5 font-normal text-slate-400">
                        ({visibleStudents.length}
                        {visibleStudents.length !== teacherStudents.length
                          ? ` / ${teacherStudents.length}`
                          : ""}
                        )
                      </span>
                    </h3>
                  </div>

                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <Input
                      value={studentQuery}
                      onChange={(e) => setStudentQuery(e.target.value)}
                      placeholder={t("teachers.studentSearchPlaceholder")}
                      className="h-10 pl-9"
                      aria-label={t("teachers.studentSearchPlaceholder")}
                    />
                  </div>

                  {visibleStudents.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center">
                      <GraduationCap
                        className="mx-auto h-5 w-5 text-slate-300"
                        aria-hidden="true"
                      />
                      <p className="mt-2 text-sm font-medium text-slate-700">
                        {t("teachers.studentsEmptyTitle")}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {studentQuery || groupFilter !== "all"
                          ? t("teachers.studentsEmptyFiltered")
                          : t("teachers.studentsEmptyHint")}
                      </p>
                      {(studentQuery || groupFilter !== "all") && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="mt-3 cursor-pointer"
                          onClick={() => {
                            setStudentQuery("")
                            setGroupFilter("all")
                          }}
                        >
                          {t("teachers.clearStudentFilters")}
                        </Button>
                      )}
                    </div>
                  ) : (
                    <ul
                      className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200"
                      aria-label={t("teachers.modalStudents")}
                    >
                      {visibleStudents.map((student, index) => (
                        <li
                          key={student.id}
                          className="animate-in fade-in-0 slide-in-from-bottom-1 duration-300 motion-reduce:animate-none"
                          style={{
                            animationDelay: `${Math.min(index, 10) * 30}ms`,
                            animationFillMode: "both",
                          }}
                        >
                          <div className="flex items-center gap-3 px-3 py-2.5 sm:px-3.5">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-semibold text-slate-700">
                              {studentInitials(student.name)}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium text-slate-900">
                                {student.name}
                              </p>
                              <p className="truncate text-[11px] text-slate-500">
                                {student.login}
                                <span className="mx-1 text-slate-300">·</span>
                                {student.groupName}
                              </p>
                            </div>
                            {groupFilter === "all" && teacherGroups.length > 1 ? (
                              <Badge
                                variant="secondary"
                                className="hidden max-w-[120px] truncate font-normal sm:inline-flex"
                                title={student.groupName}
                              >
                                {student.groupName}
                              </Badge>
                            ) : null}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>

              <DialogFooter className="shrink-0 border-t border-slate-100 px-5 py-3 sm:px-6">
                <Button
                  type="button"
                  variant="outline"
                  className="cursor-pointer"
                  onClick={() => setSelected(null)}
                >
                  {t("common.close")}
                </Button>
                <Button
                  type="button"
                  className="cursor-pointer"
                  onClick={() => {
                    onSelectTab?.("students")
                    setSelected(null)
                  }}
                >
                  <Users className="mr-2 h-4 w-4" aria-hidden="true" />
                  {t("teachers.openStudentsSection")}
                  <ChevronRight className="ml-1 h-4 w-4" aria-hidden="true" />
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}
