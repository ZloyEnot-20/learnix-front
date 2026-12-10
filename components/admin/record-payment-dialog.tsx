"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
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
import type { Payment, Student } from "@/lib/admin-storage"
import {
  dueDateForPeriodMonth,
  formatPeriodLabel,
  paymentPaidAmount,
} from "@/lib/finance"
import { paymentsApi, type PaymentMethod } from "@/lib/api"
import { useToast } from "@/hooks/use-toast"
import { formatThousands, parseDigits } from "@/lib/utils"
import { useI18n } from "@/lib/i18n/i18n-provider"

const METHODS: PaymentMethod[] = ["cash", "card", "transfer"]

export interface RecordPaymentTarget {
  student: Student
  groupId: string
  expected: number
  periodMonth: string
  payment?: Payment | null
}

interface Props {
  target: RecordPaymentTarget | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved?: (payment: Payment) => void
}

export function RecordPaymentDialog({ target, open, onOpenChange, onSaved }: Props) {
  const { t, locale, formatMoney } = useI18n()
  const { toast } = useToast()
  const [amount, setAmount] = useState(0)
  const [method, setMethod] = useState<PaymentMethod>("cash")
  const [recording, setRecording] = useState(false)

  const paidAmount = paymentPaidAmount(target?.payment)
  const expected = target?.expected ?? 0
  const remaining = Math.max(0, expected - paidAmount)
  const periodLabel = target ? formatPeriodLabel(target.periodMonth, locale) : ""

  useEffect(() => {
    if (!open || !target) return
    setAmount(remaining > 0 ? remaining : expected)
    setMethod("cash")
  }, [open, target, remaining, expected])

  const save = async () => {
    if (!target?.groupId) return
    const payAmount = Math.max(0, amount)
    if (payAmount <= 0) {
      toast({ title: t("finance.toast.enterAmount"), variant: "destructive" })
      return
    }
    if (payAmount > remaining && remaining > 0) {
      toast({
        title: t("finance.toast.exceedsBalance"),
        description: t("finance.toast.remainingDesc", {
          amount: formatMoney(remaining),
        }),
        variant: "destructive",
      })
      return
    }

    setRecording(true)
    try {
      let saved: Payment
      if (target.payment) {
        saved = await paymentsApi.markPaid(target.payment.id, payAmount, method)
      } else {
        saved = await paymentsApi.create({
          studentId: target.student.id,
          groupId: target.groupId,
          amount: expected,
          paidAmount: payAmount,
          periodMonth: target.periodMonth,
          periodLabel,
          dueDate: dueDateForPeriodMonth(target.periodMonth),
          method,
        })
      }
      onSaved?.(saved)
      onOpenChange(false)
      toast({ title: t("finance.toast.recorded") })
    } catch (err) {
      toast({
        title: t("finance.toast.recordFailed"),
        description:
          err instanceof Error ? err.message : t("homework.common.pleaseTryAgain"),
        variant: "destructive",
      })
    } finally {
      setRecording(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("finance.dialog.title")}</DialogTitle>
          <DialogDescription>
            {target &&
              (paidAmount > 0
                ? t("finance.dialog.descPaid", {
                    name: target.student.name,
                    period: periodLabel,
                    amount: formatMoney(expected),
                    paid: formatMoney(paidAmount),
                  })
                : t("finance.dialog.desc", {
                    name: target.student.name,
                    period: periodLabel,
                    amount: formatMoney(expected),
                  }))}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div className="space-y-2">
            <Label htmlFor="pay-amount">{t("finance.dialog.amountLabel")}</Label>
            <Input
              id="pay-amount"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={formatThousands(amount)}
              onChange={(e) => setAmount(parseDigits(e.target.value))}
              className="tabular-nums"
            />
            {remaining > 0 ? (
              <p className="text-xs text-slate-500">
                {t("finance.dialog.remaining", { amount: formatMoney(remaining) })}
              </p>
            ) : null}
          </div>
          <div className="space-y-2">
            <Label>{t("expenses.methodLabel")}</Label>
            <Select value={method} onValueChange={(v) => setMethod(v as PaymentMethod)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {METHODS.map((m) => (
                  <SelectItem key={m} value={m}>
                    {t(`expenses.method.${m}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            onClick={() => void save()}
            loading={recording}
            className="bg-emerald-600 hover:bg-emerald-700"
          >
            {t("finance.dialog.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
