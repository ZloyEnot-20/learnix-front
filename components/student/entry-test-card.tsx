"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { CheckCircle2, ClipboardList } from "lucide-react"
import type { EntryTestSubmission } from "@/lib/entry-test-storage"
import { entryTestApi } from "@/lib/api"
import { cn } from "@/lib/utils"
import { useI18n } from "@/lib/i18n/i18n-provider"

/** Dashboard banner shown when the student has an assigned placement test. */
export function EntryTestCard({ studentId }: { studentId: string }) {
  const { t } = useI18n()
  const [test, setTest] = useState<EntryTestSubmission | null>(null)

  useEffect(() => {
    let cancelled = false
    entryTestApi
      .mine()
      .then((t) => {
        if (!cancelled) setTest(t)
      })
      .catch(() => {
        if (!cancelled) setTest(null)
      })
    return () => {
      cancelled = true
    }
  }, [studentId])

  if (!test) return null

  const sectionsDone =
    (test.mcCompleted ? 1 : 0) +
    (test.readingCompleted ? 1 : 0) +
    (test.writingSubmitted ? 1 : 0)
  const allDone = sectionsDone === 3
  const graded = test.overallLevel != null

  return (
    <Card
      className={cn(
        "mb-8 overflow-hidden",
        graded
          ? "border-emerald-300 bg-gradient-to-r from-emerald-50 to-emerald-100/60"
          : "border-primary/30 bg-gradient-to-r from-primary/5 to-primary/10",
      )}
    >
      <CardContent className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div
            className={cn(
              "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white",
              graded ? "bg-emerald-600" : "bg-primary",
            )}
          >
            {allDone ? <CheckCircle2 className="h-5 w-5" /> : <ClipboardList className="h-5 w-5" />}
          </div>
          <div>
            <h3 className="font-semibold text-slate-900">{t("student.entry.title")}</h3>
            <p className="text-sm text-slate-600">
              {graded
                ? t("student.entry.gradedHint")
                : allDone
                  ? t("student.entry.reviewingHint")
                  : t("student.entry.progressHint", { done: sectionsDone })}
            </p>
          </div>
        </div>
        <Link href="/entry-test" className="shrink-0">
          <Button
            className={cn(
              graded
                ? "bg-emerald-600 hover:bg-emerald-700"
                : "bg-primary hover:bg-primary/90",
            )}
          >
            {graded
              ? t("student.entry.viewResults")
              : allDone
                ? t("common.view")
                : sectionsDone > 0
                  ? t("common.continue")
                  : t("student.entry.startTest")}
          </Button>
        </Link>
      </CardContent>
    </Card>
  )
}
