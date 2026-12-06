"use client"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { AlertCircle } from "lucide-react"
import { Spinner } from "@/components/ui/spinner"
import { useI18n } from "@/lib/i18n/i18n-provider"

interface TestConfirmationDialogProps {
  isOpen: boolean
  onClose: () => void
  onConfirm: () => void
  unansweredCount: number
  totalQuestions: number
  confirming?: boolean
}

export function TestConfirmationDialog({
  isOpen,
  onClose,
  onConfirm,
  unansweredCount,
  totalQuestions,
  confirming = false,
}: TestConfirmationDialogProps) {
  const { t } = useI18n()

  return (
    <AlertDialog open={isOpen} onOpenChange={onClose}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <AlertCircle className="w-5 h-5 text-amber-500" />
            {t("ieltsTest.incompleteTitle")}
          </AlertDialogTitle>
          <AlertDialogDescription className="space-y-2">
            <div>
              {t(
                unansweredCount === 1
                  ? "ieltsTest.unansweredOne"
                  : "ieltsTest.unansweredMany",
                { count: unansweredCount, total: totalQuestions },
              )}
            </div>
            <div>{t("ieltsTest.submitConfirm")}</div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="flex-row justify-end gap-2 sm:space-x-0">
          <AlertDialogAction
            onClick={(e) => {
              // Keep the dialog open while the request is in flight.
              e.preventDefault()
              onConfirm()
            }}
            disabled={confirming}
            className="bg-primary hover:bg-primary/90"
          >
            {confirming ? <Spinner aria-label={t("common.loading")} /> : t("ieltsTest.submitAnyway")}
          </AlertDialogAction>
          <AlertDialogCancel disabled={confirming}>{t("common.back")}</AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
