"use client"

import { useEffect, useMemo, useState } from "react"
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
import {
  Copy,
  Layers,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserMinus,
  Users,
  Wallet,
  X,
} from "lucide-react"
import type { Group, Student } from "@/lib/admin-storage"
import { studentMonthlyFee } from "@/lib/admin-storage"
import {
  studentsApi,
  type StudentIeltsSummary,
  type StudentLanguageProfileSummary,
} from "@/lib/api"
import { invalidateStudents } from "@/lib/admin-cache"
import { useAdminData } from "@/lib/admin-data-context"
import { StatCardsSkeleton, TableSkeleton } from "./skeletons"
import { StudentDetailModal } from "./student-detail-modal"
import { ReadinessBadge } from "./student-ielts-profile-section"
import { useToast } from "@/hooks/use-toast"
import { cn, formatMoney, formatLastLogin } from "@/lib/utils"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { useI18n } from "@/lib/i18n/i18n-provider"
import {
  ENTRY_TEST_GROUP_NAME,
  findEntryTestGroupId,
  selectableGroups,
} from "@/lib/entry-test-group"

function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase()
}

function buildFullName(firstName: string, lastName: string) {
  return [firstName.trim(), lastName.trim()].filter(Boolean).join(" ")
}

interface StudentsManagerProps {
  onChanged?: () => void
}

export default function StudentsManager({ onChanged }: StudentsManagerProps) {
  const { toast } = useToast()
  const { t } = useI18n()
  const { students, groups, ready, refreshAll, refreshStudents } = useAdminData()
  const [search, setSearch] = useState("")
  const [groupFilter, setGroupFilter] = useState<string>("all")
  const [showCreate, setShowCreate] = useState(false)
  const [selected, setSelected] = useState<Student | null>(null)
  const [showDetail, setShowDetail] = useState(false)
  const [creating, setCreating] = useState(false)
  const [removingId, setRemovingId] = useState<string | null>(null)
  const [pendingRemove, setPendingRemove] = useState<{ id: string; name: string } | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [ieltsSummaries, setIeltsSummaries] = useState<StudentIeltsSummary[]>([])
  const [languageSummaries, setLanguageSummaries] = useState<StudentLanguageProfileSummary[]>(
    [],
  )

  useEffect(() => {
    if (!ready) return
    Promise.all([studentsApi.ieltsSummaries(), studentsApi.languageProfileSummaries()])
      .then(([ielts, lang]) => {
        setIeltsSummaries(ielts)
        setLanguageSummaries(lang)
      })
      .catch(() => {
        setIeltsSummaries([])
        setLanguageSummaries([])
      })
  }, [ready, students.length])

  const ieltsByStudent = useMemo(() => {
    const map = new Map<string, StudentIeltsSummary>()
    for (const row of ieltsSummaries) map.set(row.studentId, row)
    return map
  }, [ieltsSummaries])

  const languageByStudent = useMemo(() => {
    const map = new Map<string, StudentLanguageProfileSummary>()
    for (const row of languageSummaries) map.set(row.studentId, row)
    return map
  }, [languageSummaries])

  const handleRefresh = async () => {
    setRefreshing(true)
    try {
      invalidateStudents()
      await refreshAll(true)
      const [ielts, lang] = await Promise.all([
        studentsApi.ieltsSummaries(),
        studentsApi.languageProfileSummaries(),
      ])
      setIeltsSummaries(ielts)
      setLanguageSummaries(lang)
      onChanged?.()
    } catch (err) {
      toast({
        title: t("students.refreshError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setRefreshing(false)
    }
  }

  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    login: "",
    email: "",
    phone: "",
    groupId: "",
    notes: "",
  })
  const [loginSuggestions, setLoginSuggestions] = useState<string[]>([])
  const [loadingSuggestions, setLoadingSuggestions] = useState(false)
  const [confirmation, setConfirmation] = useState<{ login: string; code: string } | null>(null)

  useEffect(() => {
    const name = buildFullName(form.firstName, form.lastName)
    if (name.length < 2) {
      setLoginSuggestions([])
      return
    }
    const timer = setTimeout(async () => {
      setLoadingSuggestions(true)
      try {
        const suggestions = await studentsApi.loginSuggestions(name)
        setLoginSuggestions(suggestions)
      } catch {
        setLoginSuggestions([])
      } finally {
        setLoadingSuggestions(false)
      }
    }, 400)
    return () => clearTimeout(timer)
  }, [form.firstName, form.lastName])

  const resetCreateForm = () => {
    setForm({ firstName: "", lastName: "", login: "", email: "", phone: "", groupId: "", notes: "" })
    setLoginSuggestions([])
    setConfirmation(null)
  }

  const selectedGroup = useMemo(
    () => (form.groupId ? groups.find((g) => g.id === form.groupId) : undefined),
    [form.groupId, groups],
  )
  const selectedGroupFee =
    typeof selectedGroup?.monthlyFee === "number" ? selectedGroup.monthlyFee : null

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast({ title: t("common.copied", { label }) })
    } catch {
      toast({ title: t("common.copyError"), variant: "destructive" })
    }
  }
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return students.filter((s) => {
      if (groupFilter !== "all" && String(s.groupId ?? "none") !== groupFilter) return false
      if (!q) return true
      return (
        s.name.toLowerCase().includes(q) ||
        s.login.toLowerCase().includes(q) ||
        (s.email?.toLowerCase().includes(q) ?? false) ||
        (s.phone?.toLowerCase().includes(q) ?? false)
      )
    })
  }, [students, search, groupFilter])

  const entryTestGroupId = useMemo(() => findEntryTestGroupId(groups), [groups])
  const filterGroups = useMemo(() => selectableGroups(groups), [groups])

  const entryTestStudents = useMemo(() => {
    if (!entryTestGroupId) return []
    if (groupFilter !== "all" && groupFilter !== entryTestGroupId) return []
    return filtered
      .filter((s) => s.groupId != null && String(s.groupId) === entryTestGroupId)
      .sort((a, b) => {
        const aTime = a.lastLoginAt ? new Date(a.lastLoginAt).getTime() : 0
        const bTime = b.lastLoginAt ? new Date(b.lastLoginAt).getTime() : 0
        return bTime - aTime
      })
  }, [filtered, entryTestGroupId, groupFilter])

  const regularStudents = useMemo(() => {
    const sortByLastLogin = (list: Student[]) =>
      [...list].sort((a, b) => {
        const aTime = a.lastLoginAt ? new Date(a.lastLoginAt).getTime() : 0
        const bTime = b.lastLoginAt ? new Date(b.lastLoginAt).getTime() : 0
        return bTime - aTime
      })

    if (groupFilter === entryTestGroupId && entryTestGroupId) return []
    if (!entryTestGroupId) return sortByLastLogin(filtered)
    if (groupFilter === "all") {
      return sortByLastLogin(
        filtered.filter((s) => String(s.groupId ?? "") !== entryTestGroupId),
      )
    }
    return sortByLastLogin(filtered)
  }, [filtered, entryTestGroupId, groupFilter])

  const submit = async () => {
    const fullName = buildFullName(form.firstName, form.lastName)
    if (!form.firstName.trim() || !form.lastName.trim() || !form.login.trim()) {
      toast({
        title: t("students.missingFields"),
        description: t("students.missingFieldsHint"),
        variant: "destructive",
      })
      return
    }
    const trimmedEmail = form.email.trim()
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      toast({
        title: t("students.invalidEmail"),
        description: t("students.invalidEmailHint"),
        variant: "destructive",
      })
      return
    }
    setCreating(true)
    try {
      const res = await studentsApi.create({
        name: fullName,
        login: form.login.trim().toLowerCase(),
        ...(trimmedEmail ? { email: trimmedEmail.toLowerCase() } : {}),
        ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
        groupId: form.groupId || undefined,
        notes: form.notes.trim() || undefined,
      })
      setConfirmation(res.confirmation)
      toast({ title: t("students.added"), description: fullName })
      invalidateStudents()
      await refreshAll(true)
      onChanged?.()
    } catch (err) {
      toast({
        title: t("students.addError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setCreating(false)
    }
  }

  const requestRemove = (id: string, name: string) => {
    setPendingRemove({ id, name })
  }

  const confirmRemove = async () => {
    if (!pendingRemove) return
    setRemovingId(pendingRemove.id)
    try {
      await studentsApi.remove(pendingRemove.id)
      invalidateStudents()
      setPendingRemove(null)
      await refreshAll(true)
      onChanged?.()
      toast({ title: t("students.removed") })
    } catch (err) {
      toast({
        title: t("students.removeError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setRemovingId(null)
    }
  }

  const openDetail = (s: Student) => {
    setSelected(s)
    setShowDetail(true)
  }

  const totals = useMemo(() => {
    const inGroup = students.filter((s) => Boolean(s.groupId)).length
    const fees = students
      .map((s) => {
        const group = s.groupId ? groups.find((g) => g.id === s.groupId) : undefined
        return studentMonthlyFee(s, group)
      })
      .filter((f) => f > 0)
    const avgFee = fees.length
      ? Math.round(fees.reduce((a, b) => a + b, 0) / fees.length)
      : 0
    return {
      total: students.length,
      inGroup,
      unassigned: students.length - inGroup,
      avgFee,
    }
  }, [students, groups])

  const groupCounts = useMemo(() => {
    const map = new Map<string, number>()
    for (const s of students) {
      if (!s.groupId) continue
      map.set(s.groupId, (map.get(s.groupId) ?? 0) + 1)
    }
    return map
  }, [students])

  const loading = !ready && students.length === 0

  return (
    <>
      <div className="space-y-6">
        {loading ? (
          <StatCardsSkeleton count={4} />
        ) : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Stat
            icon={Users}
            label={t("students.statTotal")}
            value={totals.total.toString()}
            accent="bg-slate-100 text-slate-700"
          />
          <Stat
            icon={Layers}
            label={t("students.statInGroups")}
            value={totals.inGroup.toString()}
            accent="bg-emerald-50 text-emerald-700"
          />
          <Stat
            icon={UserMinus}
            label={t("students.statNoGroup")}
            value={totals.unassigned.toString()}
            accent={
              totals.unassigned > 0
                ? "bg-amber-50 text-amber-700"
                : "bg-slate-100 text-slate-700"
            }
          />
          <Stat
            icon={Wallet}
            label={t("students.statAvgFee")}
            value={totals.avgFee > 0 ? formatMoney(totals.avgFee) : "—"}
            accent="bg-blue-50 text-blue-700"
          />
        </div>
        )}

        {groups.length > 0 && (
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <CardTitle>{t("students.byGroup")}</CardTitle>
                  <CardDescription>{t("students.byGroupHint")}</CardDescription>
                </div>
                {groupFilter !== "all" && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setGroupFilter("all")}
                    className="gap-1.5 text-xs"
                  >
                    <X className="h-3.5 w-3.5" />
                    {t("students.showAll")}
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                {filterGroups.map((g) => {
                  const count = groupCounts.get(g.id) ?? 0
                  const isSelected = groupFilter === g.id
                  const isDimmed = groupFilter !== "all" && !isSelected
                  return (
                    <button
                      key={g.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setGroupFilter(isSelected ? "all" : g.id)}
                      className={cn(
                        "relative overflow-hidden rounded-2xl border p-3 text-left transition-all",
                        isSelected
                          ? "border-slate-900 bg-gradient-to-br from-slate-900/[0.04] to-slate-100/40 ring-2 ring-slate-900 ring-offset-2 shadow-md"
                          : "border-slate-200 bg-white hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-sm",
                        isDimmed && "opacity-60",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {g.name}
                        </p>
                        <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700 tabular-nums">
                          {count}
                        </span>
                      </div>
                      {typeof g.monthlyFee === "number" && g.monthlyFee > 0 && (
                        <p className="mt-1 text-[11px] text-slate-500">
                          {t("students.feePerStudent", { fee: formatMoney(g.monthlyFee) })}
                        </p>
                      )}
                    </button>
                  )
                })}
                <button
                  type="button"
                  aria-pressed={groupFilter === "none"}
                  onClick={() =>
                    setGroupFilter(groupFilter === "none" ? "all" : "none")
                  }
                  className={cn(
                    "relative overflow-hidden rounded-2xl border border-dashed p-3 text-left transition-all",
                    groupFilter === "none"
                      ? "border-slate-900 bg-gradient-to-br from-slate-900/[0.04] to-slate-100/40 ring-2 ring-slate-900 ring-offset-2 shadow-md"
                      : "border-slate-300 bg-white hover:-translate-y-0.5 hover:border-slate-400 hover:shadow-sm",
                    groupFilter !== "all" &&
                      groupFilter !== "none" &&
                      "opacity-60",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-semibold text-slate-700">
                      {t("students.noGroup")}
                    </p>
                    <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700 tabular-nums">
                      {totals.unassigned}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {t("students.unassignedHint")}
                  </p>
                </button>
              </div>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle>{t("students.allTitle")}</CardTitle>
                <CardDescription>
                  {t("students.shownOf", {
                    shown: regularStudents.length,
                    total: students.length,
                  })}
                  {entryTestStudents.length > 0 && groupFilter === "all"
                    ? t("students.entryTestCount", { n: entryTestStudents.length })
                    : ""}
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t("students.searchPlaceholder")}
                    className="pl-9"
                  />
                </div>
                <Select value={groupFilter} onValueChange={setGroupFilter}>
                  <SelectTrigger className="w-full sm:w-48">
                    <SelectValue placeholder={t("students.filterByGroup")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("students.allGroups")}</SelectItem>
                    <SelectItem value="none">{t("students.noGroup")}</SelectItem>
                    {filterGroups.map((g) => (
                      <SelectItem key={g.id} value={g.id}>
                        {g.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  variant="outline"
                  onClick={handleRefresh}
                  loading={refreshing}
                  aria-label={t("students.refreshAria")}
                >
                  <RefreshCw className={cn("h-4 w-4", !refreshing && "mr-1.5")} />
                  {!refreshing && t("common.refresh")}
                </Button>
                <Button
                  onClick={() => setShowCreate(true)}
                  className="bg-primary hover:bg-primary/90"
                >
                  <Plus className="h-4 w-4 mr-1.5" />
                  {t("students.add")}
                </Button>
              </div>
            </div>
          </CardHeader>

          <CardContent>
            {loading ? (
              <TableSkeleton rows={6} columns={6} />
            ) : regularStudents.length === 0 && entryTestStudents.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-12 text-center">
                <div className="rounded-full bg-white p-3 shadow-sm">
                  <Users className="h-6 w-6 text-slate-400" />
                </div>
                <p className="font-medium text-slate-900">{t("students.emptyTitle")}</p>
                <p className="text-sm text-slate-500">
                  {students.length === 0
                    ? t("students.emptyHint")
                    : t("students.emptyFiltered")}
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                {entryTestStudents.length > 0 && (
                  <div className="overflow-x-auto rounded-xl border border-sky-200 bg-sky-50/30">
                    <div className="border-b border-sky-200 px-4 py-3">
                      <p className="text-sm font-semibold text-sky-900">{t("students.entryTestTitle")}</p>
                      <p className="text-xs text-sky-700/80">
                        {t("students.entryTestHint", { name: ENTRY_TEST_GROUP_NAME })}
                      </p>
                    </div>
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-sky-100 text-left text-[11px] uppercase tracking-wider text-slate-500">
                          <th className="py-3 px-3 font-semibold">{t("students.colStudent")}</th>
                          <th className="py-3 px-3 font-semibold">{t("students.colPhone")}</th>
                          <th className="py-3 px-3 font-semibold">{t("students.colLastLogin")}</th>
                          <th className="py-3 px-3 font-semibold">{t("students.colJoined")}</th>
                          <th className="py-3 px-3 font-semibold text-right">{t("students.colAction")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {entryTestStudents.map((s) => (
                          <tr
                            key={s.id}
                            onClick={() => openDetail(s)}
                            className="cursor-pointer border-b border-sky-100/80 transition-colors hover:bg-sky-50/80"
                          >
                            <td className="py-3 px-3">
                              <div className="flex items-center gap-2 min-w-0">
                                <p className="font-medium text-slate-900">{s.name}</p>
                                {s.isActive === false ? (
                                  <span className="shrink-0 rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-rose-700">
                                    {t("students.inactive")}
                                  </span>
                                ) : null}
                              </div>
                              <p className="text-xs text-slate-500">{s.login}</p>
                            </td>
                            <td className="py-3 px-3 text-slate-700">{s.phone || "—"}</td>
                            <td className="py-3 px-3 text-slate-600">
                              <span
                                title={
                                  s.lastLoginAt
                                    ? new Date(s.lastLoginAt).toLocaleString()
                                    : t("students.neverLoggedIn")
                                }
                              >
                                {formatLastLogin(s.lastLoginAt)}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-slate-600">
                              {new Date(s.joinedAt).toLocaleDateString()}
                            </td>
                            <td className="py-3 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => requestRemove(s.id, s.name)}
                                className="text-slate-400 hover:text-rose-600"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {regularStudents.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-[11px] uppercase tracking-wider text-slate-500">
                      <th className="py-3 px-3 font-semibold">{t("students.colStudent")}</th>
                      <th className="py-3 px-3 font-semibold">{t("students.colGroup")}</th>
                      <th className="py-3 px-3 font-semibold">{t("students.colPhone")}</th>
                      <th className="py-3 px-3 font-semibold">{t("students.colMonthlyFee")}</th>
                      <th className="py-3 px-3 font-semibold">{t("students.colEstBand")}</th>
                      <th className="py-3 px-3 font-semibold">{t("students.colReadiness")}</th>
                      <th className="py-3 px-3 font-semibold">{t("students.colLastLogin")}</th>
                      <th className="py-3 px-3 font-semibold">{t("students.colJoined")}</th>
                      <th className="py-3 px-3 font-semibold text-right">{t("students.colAction")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {regularStudents.map((s) => {
                      const group = groups.find((g) => g.id === s.groupId)
                      const ielts = ieltsByStudent.get(s.id)
                      const language = languageByStudent.get(s.id)
                      return (
                        <tr
                          key={s.id}
                          onClick={() => openDetail(s)}
                          className={cn(
                            "border-b border-slate-100 cursor-pointer transition-colors hover:bg-slate-50/70 focus-within:bg-slate-50",
                            s.isActive === false && "opacity-70",
                          )}
                        >
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-blue-600 text-xs font-bold text-white">
                                {initials(s.name)}
                              </div>
                              <div className="min-w-0">
                                <div className="flex min-w-0 items-center gap-2">
                                  <p className="truncate font-medium text-slate-900">
                                    {s.name}
                                  </p>
                                  {s.isActive === false ? (
                                    <span className="shrink-0 rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-rose-700">
                                      {t("students.inactive")}
                                    </span>
                                  ) : null}
                                </div>
                                <p className="truncate text-xs text-slate-500">
                                  {s.login}
                                  {s.email ? ` · ${s.email}` : ""}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            {group ? (
                              <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                                {group.name}
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-[11px] text-slate-400">
                                {t("students.noGroup")}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-slate-600 tabular-nums">
                            {s.phone || "—"}
                          </td>
                          <td className="py-3 px-3 font-semibold tabular-nums text-slate-900">
                            {(() => {
                              const fee = studentMonthlyFee(s, group)
                              return fee > 0 ? formatMoney(fee) : "—"
                            })()}
                          </td>
                          <td className="py-3 px-3 font-semibold tabular-nums text-slate-900">
                            {language?.learnixLevel != null ? language.learnixLevel : "—"}
                          </td>
                          <td className="py-3 px-3">
                            {ielts ? (
                              <ReadinessBadge status={ielts.readinessStatus} />
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-slate-600 tabular-nums">
                            <span
                              title={
                                s.lastLoginAt
                                  ? new Date(s.lastLoginAt).toLocaleString()
                                  : t("students.neverLoggedIn")
                              }
                            >
                              {formatLastLogin(s.lastLoginAt)}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-slate-600 tabular-nums">
                            {new Date(s.joinedAt).toLocaleDateString()}
                          </td>
                          <td
                            className="py-3 px-3 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => requestRemove(s.id, s.name)}
                              loading={removingId === s.id}
                              className="text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                              aria-label={t("students.deleteAria", { name: s.name })}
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
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog
        open={showCreate}
        onOpenChange={(open) => {
          setShowCreate(open)
          if (!open) resetCreateForm()
        }}
      >
        <DialogContent>
          {confirmation ? (
            <>
              <DialogHeader>
                <DialogTitle>{t("students.createdTitle")}</DialogTitle>
                <DialogDescription>{t("students.createdHint")}</DialogDescription>
              </DialogHeader>
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                      {t("students.loginLabel")}
                    </p>
                    <p className="truncate font-mono text-sm font-semibold text-slate-900">
                      {confirmation.login}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => copyText(confirmation.login, t("students.loginLabel"))}
                  >
                    <Copy className="h-4 w-4" />
                  </Button>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                      {t("students.codeLabel")}
                    </p>
                    <p className="font-mono text-2xl font-bold tracking-[0.3em] text-slate-900">
                      {confirmation.code}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => copyText(confirmation.code, t("students.codeShort"))}
                  >
                    <Copy className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <p className="px-1 text-xs text-slate-500">{t("students.createdBotHint")}</p>
              <DialogFooter className="flex-row justify-end gap-2 sm:space-x-0">
                <Button
                  onClick={() => {
                    setShowCreate(false)
                    resetCreateForm()
                  }}
                  className="bg-primary hover:bg-primary/90"
                >
                  {t("common.done")}
                </Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>{t("students.addTitle")}</DialogTitle>
                <DialogDescription>{t("students.addDesc")}</DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="s-first-name">{t("students.firstName")}</Label>
                    <Input
                      id="s-first-name"
                      value={form.firstName}
                      onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                      placeholder={t("students.firstNamePh")}
                      autoComplete="given-name"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="s-last-name">{t("students.lastName")}</Label>
                    <Input
                      id="s-last-name"
                      value={form.lastName}
                      onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                      placeholder={t("students.lastNamePh")}
                      autoComplete="family-name"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="s-login">{t("students.loginRequired")}</Label>
                  <Input
                    id="s-login"
                    value={form.login}
                    onChange={(e) =>
                      setForm({ ...form, login: e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, "") })
                    }
                    placeholder={t("students.loginPh")}
                    className="font-mono"
                  />
                  {loginSuggestions.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {loginSuggestions.map((suggestion) => (
                        <button
                          key={suggestion}
                          type="button"
                          onClick={() => setForm({ ...form, login: suggestion })}
                          className={cn(
                            "rounded-full border px-2.5 py-1 font-mono text-xs transition-colors",
                            form.login === suggestion
                              ? "border-slate-900 bg-slate-900 text-white"
                              : "border-slate-200 bg-white text-slate-700 hover:border-slate-300",
                          )}
                        >
                          {suggestion}
                        </button>
                      ))}
                      {loadingSuggestions && (
                        <span className="text-xs text-slate-400 self-center">…</span>
                      )}
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="s-email">{t("students.emailOptional")}</Label>
                    <Input
                      id="s-email"
                      type="text"
                      inputMode="email"
                      autoComplete="off"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      placeholder={t("students.optional")}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="s-phone">{t("students.phoneUz")}</Label>
                    <Input
                      id="s-phone"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      placeholder="+998 90 123 45 67"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>{t("students.group")}</Label>
                    <Select
                      value={form.groupId || "none"}
                      onValueChange={(v) => setForm({ ...form, groupId: v === "none" ? "" : v })}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder={t("students.noGroup")} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">{t("students.noGroup")}</SelectItem>
                        {filterGroups.map((g) => (
                          <SelectItem key={g.id} value={g.id}>
                            {g.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>{t("students.monthlyFee")}</Label>
                    <div
                      className={cn(
                        "flex h-10 items-center rounded-md border border-input bg-muted/40 px-3 text-sm tabular-nums",
                        !form.groupId && "text-muted-foreground",
                      )}
                    >
                      {form.groupId
                        ? selectedGroupFee != null && selectedGroupFee > 0
                          ? t("students.feeFromGroup", { fee: formatMoney(selectedGroupFee) })
                          : t("students.feeSetInGroup")
                        : t("students.selectGroup")}
                    </div>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="s-notes">{t("students.notes")}</Label>
                  <Textarea
                    id="s-notes"
                    rows={2}
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    placeholder={t("students.notesPh")}
                  />
                </div>
              </div>
              <DialogFooter className="flex-row justify-end gap-2 sm:space-x-0">
                <Button onClick={submit} loading={creating} className="bg-primary hover:bg-primary/90">
                  {t("students.add")}
                </Button>
                <Button variant="outline" onClick={() => setShowCreate(false)}>
                  {t("common.cancel")}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!pendingRemove}
        onOpenChange={(open) => !open && setPendingRemove(null)}
        title={t("students.deleteTitle")}
        description={
          pendingRemove
            ? t("students.deleteBody", { name: pendingRemove.name })
            : null
        }
        onConfirm={confirmRemove}
        loading={!!pendingRemove && removingId === pendingRemove.id}
      />

      <StudentDetailModal student={selected} open={showDetail} onOpenChange={setShowDetail} />
    </>
  )
}

function Stat({
  icon: Icon,
  label,
  value,
  accent,
}: {
  icon: typeof Users
  label: string
  value: string
  accent: string
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
            {label}
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
            {value}
          </p>
        </div>
        <span
          className={cn(
            "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
            accent,
          )}
        >
          <Icon className="h-4 w-4" />
        </span>
      </div>
    </div>
  )
}
