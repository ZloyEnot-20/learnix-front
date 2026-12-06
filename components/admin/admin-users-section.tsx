"use client"

import { useEffect, useMemo, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Ban,
  ChevronRight,
  GraduationCap,
  KeyRound,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCog,
} from "lucide-react"
import { useAdminData } from "@/lib/admin-data-context"
import { studentsApi, usersApi } from "@/lib/api"
import type { Group, Student } from "@/lib/admin-storage"
import { TableSkeleton } from "./skeletons"
import { StudentDetailModal } from "./student-detail-modal"
import { useToast } from "@/hooks/use-toast"
import { cn, formatLastLogin } from "@/lib/utils"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { selectableGroups } from "@/lib/entry-test-group"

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
  onChanged?: () => void
}

export default function AdminUsersSection({ onChanged }: Props) {
  const { toast } = useToast()
  const { t } = useI18n()
  const { students, groups, ready, refreshAll } = useAdminData()
  const [teachers, setTeachers] = useState<{ id: string; name: string }[]>([])
  const [search, setSearch] = useState("")
  const [groupFilter, setGroupFilter] = useState("all")
  const [courseFilter, setCourseFilter] = useState("all")
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "blocked">("all")
  const [selected, setSelected] = useState<Student | null>(null)
  const [showDetail, setShowDetail] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [actionStudent, setActionStudent] = useState<Student | null>(null)
  const [showGroupDialog, setShowGroupDialog] = useState(false)
  const [showTeacherDialog, setShowTeacherDialog] = useState(false)
  const [newGroupId, setNewGroupId] = useState("")
  const [newTeacherId, setNewTeacherId] = useState("")
  const [saving, setSaving] = useState(false)
  const [pendingBlock, setPendingBlock] = useState<Student | null>(null)
  const [credentials, setCredentials] = useState<{
    login: string
    password: string
    code: string
  } | null>(null)

  useEffect(() => {
    usersApi
      .list()
      .then((list) =>
        setTeachers(list.filter((u) => u.type === "teacher").map((u) => ({ id: u.id, name: u.name }))),
      )
      .catch(() => setTeachers([]))
  }, [])

  const filterGroups = useMemo(() => selectableGroups(groups), [groups])
  const courseOptions = useMemo(() => {
    const names = new Set<string>()
    for (const g of filterGroups) {
      if (g.name.trim()) names.add(g.name.trim())
    }
    return [...names].sort((a, b) => a.localeCompare(b))
  }, [filterGroups])

  const groupByTeacher = useMemo(() => {
    const map = new Map<string, Group[]>()
    for (const g of filterGroups) {
      if (!g.teacherId) continue
      const list = map.get(g.teacherId) ?? []
      list.push(g)
      map.set(g.teacherId, list)
    }
    return map
  }, [filterGroups])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return students.filter((s) => {
      if (groupFilter !== "all" && String(s.groupId ?? "none") !== groupFilter) return false
      if (statusFilter === "active" && s.isActive === false) return false
      if (statusFilter === "blocked" && s.isActive !== false) return false
      if (courseFilter !== "all") {
        const group = groups.find((g) => g.id === s.groupId)
        if (!group || group.name !== courseFilter) return false
      }
      if (!q) return true
      return (
        s.name.toLowerCase().includes(q) ||
        s.login.toLowerCase().includes(q) ||
        (s.email?.toLowerCase().includes(q) ?? false) ||
        (s.phone?.toLowerCase().includes(q) ?? false)
      )
    })
  }, [students, search, groupFilter, courseFilter, statusFilter, groups])

  const handleRefresh = async () => {
    setRefreshing(true)
    try {
      await refreshAll(true)
      onChanged?.()
      toast({ title: t("users.refreshed") })
    } catch (err) {
      toast({
        title: t("users.refreshError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setRefreshing(false)
    }
  }

  const openDetail = (student: Student) => {
    setSelected(student)
    setShowDetail(true)
  }

  const changeGroup = async () => {
    if (!actionStudent) return
    setSaving(true)
    try {
      await studentsApi.update(actionStudent.id, {
        groupId: newGroupId || undefined,
      })
      await refreshAll(true)
      onChanged?.()
      toast({ title: t("users.groupUpdated") })
      setShowGroupDialog(false)
      setActionStudent(null)
    } catch (err) {
      toast({
        title: t("users.groupUpdateError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setSaving(false)
    }
  }

  const assignTeacher = async () => {
    if (!actionStudent || !newTeacherId) return
    const teacherGroups = groupByTeacher.get(newTeacherId) ?? []
    if (teacherGroups.length === 0) {
      toast({
        title: t("users.noGroupsForTeacher"),
        description: t("users.noGroupsForTeacherHint"),
        variant: "destructive",
      })
      return
    }
    setSaving(true)
    try {
      const targetGroup = teacherGroups[0]
      await studentsApi.update(actionStudent.id, { groupId: targetGroup.id })
      await refreshAll(true)
      onChanged?.()
      toast({
        title: t("users.teacherAssigned"),
        description: t("users.movedToGroup", { name: targetGroup.name }),
      })
      setShowTeacherDialog(false)
      setActionStudent(null)
    } catch (err) {
      toast({
        title: t("users.assignTeacherError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setSaving(false)
    }
  }

  const toggleBlock = async (student: Student) => {
    try {
      if (student.isActive === false) {
        await studentsApi.unblock(student.id)
        toast({ title: t("users.unblocked"), description: student.name })
      } else {
        await studentsApi.block(student.id)
        toast({ title: t("users.blocked"), description: student.name })
      }
      await refreshAll(true)
      onChanged?.()
    } catch (err) {
      toast({
        title: t("users.actionFailed"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setPendingBlock(null)
    }
  }

  const resetPassword = async (student: Student) => {
    try {
      const res = await studentsApi.resetPassword(student.id)
      setCredentials({
        login: res.login,
        password: res.password,
        code: res.confirmation.code,
      })
      toast({ title: t("users.passwordReset") })
    } catch (err) {
      toast({
        title: t("users.passwordResetError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    }
  }

  if (!ready) return <TableSkeleton rows={8} />

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">{t("users.statTotal")}</p>
            <p className="text-2xl font-bold text-slate-900">{students.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">{t("users.statActive")}</p>
            <p className="text-2xl font-bold text-emerald-700">
              {students.filter((s) => s.isActive !== false).length}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">{t("users.statBlocked")}</p>
            <p className="text-2xl font-bold text-rose-700">
              {students.filter((s) => s.isActive === false).length}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">{t("users.statInGroups")}</p>
            <p className="text-2xl font-bold text-slate-900">
              {students.filter((s) => s.groupId).length}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-lg">{t("users.title")}</CardTitle>
            <CardDescription>{t("users.subtitle")}</CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={handleRefresh} disabled={refreshing}>
            <RefreshCw className={cn("mr-2 h-4 w-4", refreshing && "animate-spin")} />
            {t("common.refresh")}
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-5">
            <div className="relative lg:col-span-2">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("users.searchPlaceholder")}
                className="pl-9"
              />
            </div>
            <Select value={groupFilter} onValueChange={setGroupFilter}>
              <SelectTrigger>
                <SelectValue placeholder={t("users.filterGroup")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("users.allGroups")}</SelectItem>
                <SelectItem value="none">{t("users.noGroup")}</SelectItem>
                {filterGroups.map((g) => (
                  <SelectItem key={g.id} value={g.id}>
                    {g.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={courseFilter} onValueChange={setCourseFilter}>
              <SelectTrigger>
                <SelectValue placeholder={t("users.filterCourse")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("users.allCourses")}</SelectItem>
                {courseOptions.map((name) => (
                  <SelectItem key={name} value={name}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={statusFilter}
              onValueChange={(v) => setStatusFilter(v as typeof statusFilter)}
            >
              <SelectTrigger>
                <SelectValue placeholder={t("common.status")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("users.allStatuses")}</SelectItem>
                <SelectItem value="active">{t("users.statusActive")}</SelectItem>
                <SelectItem value="blocked">{t("users.statusBlocked")}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="px-3 py-3 font-semibold">{t("users.colStudent")}</th>
                  <th className="px-3 py-3 font-semibold">{t("users.colGroup")}</th>
                  <th className="px-3 py-3 font-semibold">{t("users.colTeacher")}</th>
                  <th className="px-3 py-3 font-semibold">{t("users.colStatus")}</th>
                  <th className="px-3 py-3 font-semibold">{t("users.colLastActivity")}</th>
                  <th className="px-3 py-3 font-semibold text-right">{t("users.colActions")}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((s) => {
                  const group = groups.find((g) => g.id === s.groupId)
                  const teacher = group?.teacherId
                    ? teachers.find((t) => t.id === group.teacherId)
                    : null
                  return (
                    <tr
                      key={s.id}
                      className="border-b border-slate-100 transition-colors hover:bg-slate-50/70"
                    >
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          onClick={() => openDetail(s)}
                          className="flex items-center gap-3 text-left"
                        >
                          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-primary to-blue-600 text-xs font-bold text-white">
                            {initials(s.name)}
                          </div>
                          <div>
                            <p className="font-medium text-slate-900">{s.name}</p>
                            <p className="text-xs text-slate-500">{s.email || s.login}</p>
                          </div>
                        </button>
                      </td>
                      <td className="px-3 py-3 text-slate-700">{group?.name ?? "—"}</td>
                      <td className="px-3 py-3 text-slate-700">{teacher?.name ?? "—"}</td>
                      <td className="px-3 py-3">
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                            s.isActive === false
                              ? "bg-rose-50 text-rose-700"
                              : "bg-emerald-50 text-emerald-700",
                          )}
                        >
                          {s.isActive === false ? t("users.statusBlocked") : t("users.statusActive")}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-slate-600">{formatLastLogin(s.lastLoginAt)}</td>
                      <td className="px-3 py-3">
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            title={t("users.changeGroup")}
                            onClick={() => {
                              setActionStudent(s)
                              setNewGroupId(s.groupId ?? "")
                              setShowGroupDialog(true)
                            }}
                          >
                            <UserCog className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            title={t("users.assignTeacher")}
                            onClick={() => {
                              setActionStudent(s)
                              setNewTeacherId(group?.teacherId ?? "")
                              setShowTeacherDialog(true)
                            }}
                          >
                            <GraduationCap className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            title={t("users.resetPassword")}
                            onClick={() => resetPassword(s)}
                          >
                            <KeyRound className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            title={s.isActive === false ? t("users.unblock") : t("users.block")}
                            onClick={() => setPendingBlock(s)}
                          >
                            {s.isActive === false ? (
                              <ShieldCheck className="h-4 w-4 text-emerald-600" />
                            ) : (
                              <Ban className="h-4 w-4 text-rose-600" />
                            )}
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => openDetail(s)}>
                            <ChevronRight className="h-4 w-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {filtered.length === 0 && (
              <p className="px-4 py-8 text-center text-sm text-slate-500">
                {t("users.emptyFiltered")}
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      <StudentDetailModal student={selected} open={showDetail} onOpenChange={setShowDetail} />

      <Dialog open={showGroupDialog} onOpenChange={setShowGroupDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("users.changeGroupTitle")}</DialogTitle>
            <DialogDescription>
              {t("users.changeGroupDesc", { name: actionStudent?.name ?? "" })}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>{t("users.filterGroup")}</Label>
            <Select value={newGroupId || "none"} onValueChange={(v) => setNewGroupId(v === "none" ? "" : v)}>
              <SelectTrigger>
                <SelectValue placeholder={t("users.selectGroup")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t("users.noGroup")}</SelectItem>
                {filterGroups.map((g) => (
                  <SelectItem key={g.id} value={g.id}>
                    {g.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowGroupDialog(false)}>
              {t("common.cancel")}
            </Button>
            <Button onClick={changeGroup} loading={saving}>
              {t("common.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showTeacherDialog} onOpenChange={setShowTeacherDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("users.assignTeacherTitle")}</DialogTitle>
            <DialogDescription>
              {t("users.assignTeacherDesc", { name: actionStudent?.name ?? "" })}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>{t("users.colTeacher")}</Label>
            <Select value={newTeacherId} onValueChange={setNewTeacherId}>
              <SelectTrigger>
                <SelectValue placeholder={t("users.selectTeacher")} />
              </SelectTrigger>
              <SelectContent>
                {teachers.map((teacher) => (
                  <SelectItem key={teacher.id} value={teacher.id}>
                    {teacher.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowTeacherDialog(false)}>
              {t("common.cancel")}
            </Button>
            <Button onClick={assignTeacher} loading={saving} disabled={!newTeacherId}>
              {t("users.assign")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!credentials} onOpenChange={(open) => !open && setCredentials(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("users.credentialsTitle")}</DialogTitle>
            <DialogDescription>{t("users.credentialsHint")}</DialogDescription>
          </DialogHeader>
          {credentials && (
            <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
              <p>
                <span className="text-slate-500">{t("users.loginLabel")}</span> {credentials.login}
              </p>
              <p>
                <span className="text-slate-500">{t("users.passwordLabel")}</span>{" "}
                {credentials.password}
              </p>
              <p>
                <span className="text-slate-500">{t("users.claimCodeLabel")}</span> {credentials.code}
              </p>
            </div>
          )}
          <DialogFooter>
            <Button onClick={() => setCredentials(null)}>{t("common.done")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!pendingBlock}
        onOpenChange={(open) => !open && setPendingBlock(null)}
        title={
          pendingBlock?.isActive === false ? t("users.unblockTitle") : t("users.blockTitle")
        }
        description={
          pendingBlock?.isActive === false
            ? t("users.unblockBody", { name: pendingBlock.name })
            : t("users.blockBody", { name: pendingBlock?.name ?? "" })
        }
        confirmLabel={pendingBlock?.isActive === false ? t("users.unblock") : t("users.block")}
        destructive={pendingBlock?.isActive !== false}
        onConfirm={() => pendingBlock && toggleBlock(pendingBlock)}
      />
    </div>
  )
}
