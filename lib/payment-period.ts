import type { Payment } from "./admin-storage"
import { orgCurrentPeriodMonth, orgPeriodMonthFromInstant } from "./org-time"

export function currentPeriodMonth(): string {
  return orgCurrentPeriodMonth()
}

export function periodMonthOf(payment: Payment): string {
  if (payment.periodMonth && /^\d{4}-\d{2}$/.test(payment.periodMonth)) {
    return payment.periodMonth
  }
  return orgPeriodMonthFromInstant(payment.dueDate)
}

export const PAYMENT_STATUS_META: Record<
  Payment["status"],
  { label: string; cls: string }
> = {
  paid: { label: "Paid", cls: "bg-emerald-100 text-emerald-800" },
  partial: { label: "Partial", cls: "bg-sky-100 text-sky-800" },
  pending: { label: "Pending", cls: "bg-slate-100 text-slate-700" },
  overdue: { label: "Overdue", cls: "bg-rose-100 text-rose-700" },
}
