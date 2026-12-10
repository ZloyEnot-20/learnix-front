"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { ChevronRight, RefreshCw, Search } from "lucide-react"
import { adminApi, type AdminTeacherOverview } from "@/lib/api"
import { useAdminData } from "@/lib/admin-data-context"
import { subjectBadgeClass } from "@/lib/subject-visual"
import { TableSkeleton } from "./skeletons"
import { TeacherDetailModal } from "./teacher-detail-modal"
import { cn } from "@/lib/utils"
import { useToast } from "@/hooks/use-toast"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { stripLocaleFromPath } from "@/lib/i18n/path-locale"
import { buildTeachersHref, parseTeacherIdFromLocation } from "@/lib/teachers-url"

function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase()
}

export default function AdminTeachersSection() {
  const { toast } = useToast()
  const { t, formatRelativeTime, locale } = useI18n()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const appPath = stripLocaleFromPath(pathname)
  const { groups, ensureLists } = useAdminData()
  const [teachers, setTeachers] = useState<AdminTeacherOverview[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [search, setSearch] = useState("")
  const [selected, setSelected] = useState<AdminTeacherOverview | null>(null)
  const openedTeacherFromUrlRef = useRef<string | null>(null)

  const groupsById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups])

  const syncTeachersUrl = useCallback(
    (teacherId: string | null) => {
      const next = buildTeachersHref(teacherId, locale)
      const currentTeacher = parseTeacherIdFromLocation(pathname, searchParams)
      const currentPath = stripLocaleFromPath(pathname).replace(/\/$/, "")
      const nextPath = stripLocaleFromPath(next).replace(/\/$/, "")
      if (currentPath === nextPath && currentTeacher === teacherId && !searchParams.toString()) return
      router.replace(next, { scroll: false })
    },
    [locale, pathname, router, searchParams],
  )

  const load = async () => {
    try {
      const [rows] = await Promise.all([adminApi.teachers(), ensureLists(["groups"])])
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

  useEffect(() => {
    if (loading) return
    if (!appPath.startsWith("/admin/teachers")) return
    const teacherId = parseTeacherIdFromLocation(pathname, searchParams)
    if (!teacherId) {
      if (selected) {
        openedTeacherFromUrlRef.current = null
        setSelected(null)
      } else if (openedTeacherFromUrlRef.current) {
        openedTeacherFromUrlRef.current = null
      }
      return
    }
    if (selected?.id === teacherId) {
      openedTeacherFromUrlRef.current = teacherId
      return
    }

    const found = teachers.find((row) => row.id === teacherId) ?? null
    if (found) {
      openedTeacherFromUrlRef.current = teacherId
      setSelected(found)
      // Normalize legacy `?teacherId=` links to `/{locale}/admin/teachers/:id`.
      syncTeachersUrl(found.id)
      return
    }

    // List still empty / not matching — wait for next teachers update; don't toast yet.
    if (teachers.length === 0) return

    if (openedTeacherFromUrlRef.current === teacherId) return
    openedTeacherFromUrlRef.current = teacherId
    toast({
      title: t("teachers.loadError"),
      description: t("common.retry"),
      variant: "destructive",
    })
    syncTeachersUrl(null)
  }, [
    appPath,
    loading,
    teachers,
    pathname,
    searchParams,
    selected?.id,
    syncTeachersUrl,
    t,
    toast,
  ])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const rows = !q
      ? teachers
      : teachers.filter(
          (row) =>
            row.name.toLowerCase().includes(q) ||
            row.groupNames.some((g) => g.toLowerCase().includes(q)),
        )
    return [...rows].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))
  }, [teachers, search])

  const openTeacher = (teacher: AdminTeacherOverview) => {
    openedTeacherFromUrlRef.current = teacher.id
    setSelected(teacher)
    syncTeachersUrl(teacher.id)
  }

  const closeTeacher = () => {
    openedTeacherFromUrlRef.current = null
    setSelected(null)
    syncTeachersUrl(null)
  }

  if (loading) return <TableSkeleton rows={8} columns={6} />

  return (
    <div className="space-y-4">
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
                      className={cn("cursor-pointer", isSelected && "bg-slate-50")}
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
                      <TableCell className="text-right font-medium tabular-nums text-slate-900">
                        {teacher.studentCount}
                      </TableCell>
                      <TableCell
                        className={cn(
                          "text-right font-medium tabular-nums",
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
                            {teacher.groupIds.slice(0, 3).map((groupId, idx) => {
                              const group = groupsById.get(groupId)
                              const name = group?.name ?? teacher.groupNames[idx] ?? groupId
                              return (
                                <Badge
                                  key={`${teacher.id}-g-${groupId}`}
                                  variant="outline"
                                  className={cn(
                                    "max-w-[140px] truncate font-normal",
                                    subjectBadgeClass(group?.subject),
                                  )}
                                  title={name}
                                >
                                  {name}
                                </Badge>
                              )
                            })}
                            {teacher.groupIds.length > 3 ? (
                              <Badge variant="outline" className="font-normal">
                                +{teacher.groupIds.length - 3}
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

      <TeacherDetailModal
        teacher={selected}
        open={!!selected}
        onOpenChange={(open) => {
          if (!open) closeTeacher()
        }}
      />
    </div>
  )
}
