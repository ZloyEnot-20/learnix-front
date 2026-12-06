"use client"

import { useEffect, useMemo, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  BookOpen,
  GraduationCap,
  Mic,
  PenTool,
  RefreshCw,
  Search,
} from "lucide-react"
import { adminApi, homeworkApi, type HomeworkReviewItem } from "@/lib/api"
import type { HomeworkAssignment, Subject } from "@/lib/admin-storage"
import { useAdminData } from "@/lib/admin-data-context"
import { TableSkeleton } from "./skeletons"
import { HomeworkDetailModal } from "./homework-detail-modal"
import { cn } from "@/lib/utils"
import { useToast } from "@/hooks/use-toast"
import { useI18n } from "@/lib/i18n/i18n-provider"

const SUBJECT_ICONS: Record<Subject, typeof Mic> = {
  speaking: Mic,
  writing: PenTool,
  grammar: GraduationCap,
  reading: BookOpen,
  listening: BookOpen,
  vocabulary: BookOpen,
}

const SUBJECT_COLORS: Record<Subject, string> = {
  speaking: "#9fcffb",
  writing: "#a7e237",
  grammar: "#fcd5a4",
  reading: "#c1bffd",
  listening: "#ffcc3e",
  vocabulary: "#d8b4fe",
}

interface Props {
  onChanged?: () => void
}

export default function AdminHomeworkReviewSection({ onChanged }: Props) {
  const { t } = useI18n()
  const { toast } = useToast()
  const { groups, ensureExercisesCatalog } = useAdminData()
  const [items, setItems] = useState<HomeworkReviewItem[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [search, setSearch] = useState("")
  const [subjectFilter, setSubjectFilter] = useState<"all" | Subject>("all")
  const [selectedHomework, setSelectedHomework] = useState<HomeworkAssignment | null>(null)
  const [showDetail, setShowDetail] = useState(false)

  const subjectLabel = (subject: Subject) => t(`homework.subject.${subject}`)

  const load = async () => {
    try {
      const rows = await adminApi.homeworkReviewQueue()
      setItems(rows)
    } catch (err) {
      toast({
        title: t("homework.toast.loadQueueFailed"),
        description: err instanceof Error ? err.message : t("homework.common.pleaseTryAgain"),
        variant: "destructive",
      })
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    void ensureExercisesCatalog()
    void load()
  }, [ensureExercisesCatalog])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return items.filter((item) => {
      if (subjectFilter !== "all" && item.subject !== subjectFilter) return false
      if (!q) return true
      return (
        item.studentName.toLowerCase().includes(q) ||
        item.homeworkTitle.toLowerCase().includes(q)
      )
    })
  }, [items, search, subjectFilter])

  const openHomework = async (homeworkId: string) => {
    try {
      const hw = await homeworkApi.get(homeworkId)
      setSelectedHomework(hw)
      setShowDetail(true)
    } catch (err) {
      toast({
        title: t("homework.toast.openFailed"),
        description: err instanceof Error ? err.message : t("homework.common.pleaseTryAgain"),
        variant: "destructive",
      })
    }
  }

  if (loading) return <TableSkeleton rows={8} />

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-lg">{t("homework.review.title")}</CardTitle>
            <CardDescription>{t("homework.review.description")}</CardDescription>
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
          <div className="grid gap-3 md:grid-cols-3">
            <div className="relative md:col-span-2">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("homework.review.searchPlaceholder")}
                className="pl-9"
              />
            </div>
            <Select
              value={subjectFilter}
              onValueChange={(v) => setSubjectFilter(v as typeof subjectFilter)}
            >
              <SelectTrigger>
                <SelectValue placeholder={t("homework.review.typePlaceholder")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("homework.subject.allTypes")}</SelectItem>
                <SelectItem value="speaking">{t("homework.subject.speaking")}</SelectItem>
                <SelectItem value="writing">{t("homework.subject.writing")}</SelectItem>
                <SelectItem value="grammar">{t("homework.subject.grammar")}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="px-3 py-3 font-semibold">{t("homework.review.colStudent")}</th>
                  <th className="px-3 py-3 font-semibold">{t("homework.review.colCourse")}</th>
                  <th className="px-3 py-3 font-semibold">{t("homework.review.colType")}</th>
                  <th className="px-3 py-3 font-semibold">{t("homework.review.colAssignment")}</th>
                  <th className="px-3 py-3 font-semibold">{t("homework.review.colSubmitted")}</th>
                  <th className="px-3 py-3 font-semibold">{t("homework.review.colStatus")}</th>
                  <th className="px-3 py-3 font-semibold text-right">{t("homework.review.colAction")}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item) => {
                  const Icon = SUBJECT_ICONS[item.subject] ?? GraduationCap
                  const color = SUBJECT_COLORS[item.subject] ?? SUBJECT_COLORS.grammar
                  const group = groups.find((g) => g.id === item.groupId)
                  const statusKey = `homework.status.${item.status === "in_progress" ? "inProgress" : item.status === "needs_retry" ? "needsRetry" : item.status}`
                  const statusLabel = t(statusKey)
                  return (
                    <tr key={item.id} className="border-b border-slate-100 hover:bg-slate-50/70">
                      <td className="px-3 py-3 font-medium text-slate-900">{item.studentName}</td>
                      <td className="px-3 py-3 text-slate-600">
                        {group?.name ?? t("homework.common.emDash")}
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium"
                          style={{ backgroundColor: `${color}55` }}
                        >
                          <Icon className="h-3 w-3" />
                          {subjectLabel(item.subject)}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-slate-700">{item.homeworkTitle}</td>
                      <td className="px-3 py-3 text-slate-600">
                        {new Date(item.submittedAt).toLocaleString()}
                      </td>
                      <td className="px-3 py-3">
                        <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">
                          {statusLabel === statusKey ? item.status : statusLabel}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <Button size="sm" onClick={() => openHomework(item.homeworkId)}>
                          {t("homework.review.review")}
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {filtered.length === 0 && (
              <p className="px-4 py-8 text-center text-sm text-slate-500">
                {t("homework.review.empty")}
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      <HomeworkDetailModal
        homework={selectedHomework}
        open={showDetail}
        onOpenChange={setShowDetail}
        onChanged={() => {
          void load()
          onChanged?.()
        }}
      />
    </div>
  )
}
