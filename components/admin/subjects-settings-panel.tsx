"use client"

import { useCallback, useEffect, useState } from "react"
import { BookOpen, Eye, EyeOff, Pencil, Plus } from "lucide-react"
import { subjectsApi, type Subject } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Badge } from "@/components/ui/badge"
import { useToast } from "@/hooks/use-toast"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { cn } from "@/lib/utils"

function SubjectsSkeleton() {
  return (
    <Card className="gap-0 py-0 shadow-none">
      <CardContent className="space-y-3 px-4 py-3">
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-4 w-72" />
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-3 py-2">
            <Skeleton className="h-8 w-8 rounded-lg" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-28" />
            </div>
            <Skeleton className="h-8 w-16" />
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

type NameDraft = { nameUz: string; nameRu: string; nameEn: string }

const emptyNames = (): NameDraft => ({ nameUz: "", nameRu: "", nameEn: "" })

export default function SubjectsSettingsPanel() {
  const { t, locale } = useI18n()
  const { toast } = useToast()
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [loading, setLoading] = useState(true)
  const [createNames, setCreateNames] = useState<NameDraft>(emptyNames)
  const [createEnglish, setCreateEnglish] = useState(false)
  const [creating, setCreating] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editNames, setEditNames] = useState<NameDraft>(emptyNames)
  const [editEnglish, setEditEnglish] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)

  const labelFor = useCallback(
    (s: Pick<Subject, "nameUz" | "nameRu" | "nameEn">) =>
      locale === "ru" ? s.nameRu : locale === "en" ? s.nameEn : s.nameUz,
    [locale],
  )

  const loadSubjects = useCallback(async () => {
    setLoading(true)
    try {
      const data = await subjectsApi.list(true)
      setSubjects(data)
    } catch (err) {
      toast({
        title: t("settings.subjects.errorLoad"),
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }, [t, toast])

  useEffect(() => {
    void loadSubjects()
  }, [loadSubjects])

  const validateNames = (names: NameDraft) => {
    if (!names.nameUz.trim() || !names.nameRu.trim() || !names.nameEn.trim()) {
      toast({ title: t("settings.subjects.nameRequired"), variant: "destructive" })
      return false
    }
    return true
  }

  const handleCreate = async () => {
    if (!validateNames(createNames)) return
    setCreating(true)
    try {
      const created = await subjectsApi.create({
        nameUz: createNames.nameUz.trim(),
        nameRu: createNames.nameRu.trim(),
        nameEn: createNames.nameEn.trim(),
        isEnglish: createEnglish,
      })
      setSubjects((prev) =>
        [...prev, created].sort((a, b) => a.sortOrder - b.sortOrder || labelFor(a).localeCompare(labelFor(b))),
      )
      setCreateNames(emptyNames())
      setCreateEnglish(false)
      toast({ title: t("settings.subjects.toastCreated") })
    } catch (err) {
      toast({
        title: t("settings.subjects.errorSave"),
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      })
    } finally {
      setCreating(false)
    }
  }

  const startEdit = (subject: Subject) => {
    setEditingId(subject.id)
    setEditNames({
      nameUz: subject.nameUz,
      nameRu: subject.nameRu,
      nameEn: subject.nameEn,
    })
    setEditEnglish(subject.isEnglish === true)
  }

  const handleSaveEdit = async (subjectId: string) => {
    if (!validateNames(editNames)) return
    setBusyId(subjectId)
    try {
      const updated = await subjectsApi.update(subjectId, {
        nameUz: editNames.nameUz.trim(),
        nameRu: editNames.nameRu.trim(),
        nameEn: editNames.nameEn.trim(),
        isEnglish: editEnglish,
      })
      setSubjects((prev) => prev.map((s) => (s.id === subjectId ? updated : s)))
      setEditingId(null)
      toast({ title: t("settings.subjects.toastUpdated") })
    } catch (err) {
      toast({
        title: t("settings.subjects.errorSave"),
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      })
    } finally {
      setBusyId(null)
    }
  }

  const handleToggleHidden = async (subject: Subject) => {
    setBusyId(subject.id)
    try {
      const updated = await subjectsApi.update(subject.id, { isHidden: !subject.isHidden })
      setSubjects((prev) => prev.map((s) => (s.id === subject.id ? updated : s)))
      toast({
        title: updated.isHidden
          ? t("settings.subjects.toastHidden")
          : t("settings.subjects.toastShown"),
      })
    } catch (err) {
      toast({
        title: t("settings.subjects.errorSave"),
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      })
    } finally {
      setBusyId(null)
    }
  }

  if (loading) return <SubjectsSkeleton />

  return (
    <Card className="gap-0 py-0 shadow-none">
      <CardContent className="px-4 py-3">
        <p className="px-1 pb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
          {t("settings.subjects.title")}
        </p>
        <p className="mb-3 px-1 text-xs leading-relaxed text-slate-500">
          {t("settings.subjects.description")}
        </p>

        <div className="space-y-2 rounded-lg border border-slate-100 bg-slate-50/70 p-3">
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="space-y-1">
              <Label className="text-xs">{t("settings.subjects.nameUz")}</Label>
              <Input
                value={createNames.nameUz}
                onChange={(e) => setCreateNames((p) => ({ ...p, nameUz: e.target.value }))}
                placeholder="Ingliz tili"
                className="h-9 bg-white"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{t("settings.subjects.nameRu")}</Label>
              <Input
                value={createNames.nameRu}
                onChange={(e) => setCreateNames((p) => ({ ...p, nameRu: e.target.value }))}
                placeholder="Английский"
                className="h-9 bg-white"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{t("settings.subjects.nameEn")}</Label>
              <Input
                value={createNames.nameEn}
                onChange={(e) => setCreateNames((p) => ({ ...p, nameEn: e.target.value }))}
                placeholder="English"
                className="h-9 bg-white"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <Checkbox
                checked={createEnglish}
                onCheckedChange={(v) => setCreateEnglish(v === true)}
              />
              {t("settings.subjects.isEnglish")}
            </label>
            <Button size="sm" className="h-9" loading={creating} onClick={() => void handleCreate()}>
              <Plus className="mr-1 h-3.5 w-3.5" />
              {t("settings.subjects.add")}
            </Button>
          </div>
        </div>

        <div className="mt-3 divide-y divide-slate-100">
          {subjects.length === 0 ? (
            <p className="px-1 py-6 text-center text-sm text-slate-500">
              {t("settings.subjects.empty")}
            </p>
          ) : (
            subjects.map((subject) => {
              const busy = busyId === subject.id
              const editing = editingId === subject.id
              return (
                <div
                  key={subject.id}
                  className={cn(
                    "flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center",
                    subject.isHidden && "opacity-60",
                  )}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                      <BookOpen className="h-4 w-4" />
                    </span>
                    {editing ? (
                      <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-3">
                        <Input
                          value={editNames.nameUz}
                          onChange={(e) => setEditNames((p) => ({ ...p, nameUz: e.target.value }))}
                          className="h-8"
                          aria-label={t("settings.subjects.nameUz")}
                        />
                        <Input
                          value={editNames.nameRu}
                          onChange={(e) => setEditNames((p) => ({ ...p, nameRu: e.target.value }))}
                          className="h-8"
                          aria-label={t("settings.subjects.nameRu")}
                        />
                        <Input
                          value={editNames.nameEn}
                          onChange={(e) => setEditNames((p) => ({ ...p, nameEn: e.target.value }))}
                          className="h-8"
                          aria-label={t("settings.subjects.nameEn")}
                        />
                        <label className="flex items-center gap-2 text-xs text-slate-700 sm:col-span-3">
                          <Checkbox
                            checked={editEnglish}
                            onCheckedChange={(v) => setEditEnglish(v === true)}
                          />
                          {t("settings.subjects.isEnglish")}
                        </label>
                      </div>
                    ) : (
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate text-sm font-medium text-slate-900">
                            {labelFor(subject)}
                          </p>
                          {subject.isEnglish ? (
                            <Badge
                              variant="outline"
                              className="border-sky-200 bg-sky-50 text-[10px] text-sky-800"
                            >
                              EN
                            </Badge>
                          ) : null}
                          {subject.isHidden ? (
                            <Badge
                              variant="outline"
                              className="border-slate-200 bg-slate-50 text-[10px] text-slate-500"
                            >
                              {t("settings.subjects.hidden")}
                            </Badge>
                          ) : null}
                        </div>
                        <p className="truncate text-[11px] text-slate-400">
                          {subject.nameUz} · {subject.nameRu} · {subject.nameEn}
                        </p>
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center justify-end gap-1.5">
                    {editing ? (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8"
                          onClick={() => setEditingId(null)}
                          disabled={busy}
                        >
                          {t("common.cancel")}
                        </Button>
                        <Button
                          size="sm"
                          className="h-8"
                          loading={busy}
                          onClick={() => void handleSaveEdit(subject.id)}
                        >
                          {t("common.save")}
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 w-8 p-0"
                          onClick={() => startEdit(subject)}
                          disabled={busy}
                          aria-label={t("common.edit")}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 w-8 p-0"
                          loading={busy}
                          onClick={() => void handleToggleHidden(subject)}
                          aria-label={
                            subject.isHidden
                              ? t("settings.subjects.show")
                              : t("settings.subjects.hide")
                          }
                        >
                          {subject.isHidden ? (
                            <Eye className="h-3.5 w-3.5" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5" />
                          )}
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>
      </CardContent>
    </Card>
  )
}
