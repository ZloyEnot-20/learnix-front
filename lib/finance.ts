import type { Group, Payment, Student } from "./admin-storage"
import type { Locale } from "./i18n/locales"
import { periodMonthOf } from "./payment-period"
import {
  getOrgNowMs,
  orgCurrentPeriodMonth,
  orgLocalToUtcMs,
  orgPeriodMonthFromInstant,
  orgWallParts,
  shiftPeriodMonth,
} from "./org-time"

function localeTag(locale: Locale): string {
  return locale === "uz" ? "uz-UZ" : locale === "ru" ? "ru-RU" : "en-US"
}

/** Chromium often lacks ICU data for `uz-UZ` and falls back to "2026 M12". */
const UZ_MONTHS_LONG = [
  "Yanvar",
  "Fevral",
  "Mart",
  "Aprel",
  "May",
  "Iyun",
  "Iyul",
  "Avgust",
  "Sentabr",
  "Oktabr",
  "Noyabr",
  "Dekabr",
] as const

export function periodMonthFromDate(iso: string): string {
  return orgPeriodMonthFromInstant(iso)
}

export function studentJoinedMonth(student: Student): string | null {
  const raw = student.groupJoinedAt ?? student.joinedAt
  if (!raw) return null
  return periodMonthFromDate(raw)
}

/** Student owes fees starting from the month they joined the group. */
export function isStudentBillableInMonth(student: Student, periodMonth: string): boolean {
  if (!student.groupId) return false
  const joined = studentJoinedMonth(student)
  if (!joined) return false
  return joined <= periodMonth
}

export function groupMonthlyFee(group?: Group | null): number {
  return typeof group?.monthlyFee === "number" ? group.monthlyFee : 0
}

export function paymentPaidAmount(payment?: Payment | null): number {
  if (!payment) return 0
  if (typeof payment.paidAmount === "number") return payment.paidAmount
  if (payment.status === "paid") return payment.amount
  return 0
}

export function paymentRemaining(payment: Payment | undefined, expected: number): number {
  return Math.max(0, expected - paymentPaidAmount(payment))
}

export type FinanceRowStatus = "paid" | "partial" | "pending" | "overdue"

export function financeRowStatus(
  expected: number,
  paidAmount: number,
  monthPast: boolean,
  dueDate?: string | Date | null,
  apiStatus?: Payment["status"] | null,
): FinanceRowStatus {
  if (expected > 0 && paidAmount >= expected) return "paid"
  const duePassed =
    monthPast ||
    (dueDate != null && new Date(dueDate).getTime() < getOrgNowMs())
  if (duePassed && Math.max(0, expected - paidAmount) > 0) return "overdue"
  if (apiStatus === "overdue") return "overdue"
  if (paidAmount > 0) return "partial"
  return "pending"
}

export function findPaymentForMonth(
  payments: Payment[],
  studentId: string,
  periodMonth: string,
): Payment | undefined {
  return payments.find(
    (p) => p.studentId === studentId && periodMonthOf(p) === periodMonth,
  )
}

export interface FinanceMonthRow {
  student: Student
  group?: Group
  payment?: Payment
  expected: number
  paidAmount: number
  remaining: number
  status: FinanceRowStatus
  monthPast: boolean
}

export function buildFinanceMonthRow(
  student: Student,
  group: Group | undefined,
  payment: Payment | undefined,
  periodMonth: string,
): FinanceMonthRow | null {
  if (!isStudentBillableInMonth(student, periodMonth)) return null

  const expected =
    typeof payment?.amount === "number" && payment.amount > 0
      ? payment.amount
      : groupMonthlyFee(group)
  const paidAmount = paymentPaidAmount(payment)
  const monthPast = isMonthInPast(periodMonth)

  return {
    student,
    group,
    payment,
    expected,
    paidAmount,
    remaining: Math.max(0, expected - paidAmount),
    status: financeRowStatus(
      expected,
      paidAmount,
      monthPast,
      payment?.dueDate ?? null,
      payment?.status ?? null,
    ),
    monthPast,
  }
}

export function isMonthInPast(periodMonth: string): boolean {
  const [year, month] = periodMonth.split("-").map(Number)
  if (!year || !month) return false
  const { year: cy, month: cm } = orgWallParts()
  const current = cy * 12 + (cm - 1)
  return year * 12 + (month - 1) < current
}

export function formatPeriodLabel(periodMonth: string, locale: Locale = "en"): string {
  if (!periodMonth) return "—"
  const [year, month] = periodMonth.split("-").map(Number)
  if (!year || !month || month < 1 || month > 12) return "—"
  if (locale === "uz") {
    return `${UZ_MONTHS_LONG[month - 1]} ${year}`
  }
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(localeTag(locale), {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  })
}

export function defaultPeriodMonth(): string {
  return orgCurrentPeriodMonth()
}

export function shiftMonth(periodMonth: string, delta: number): string {
  if (!/^\d{4}-\d{2}$/.test(periodMonth)) return defaultPeriodMonth()
  return shiftPeriodMonth(periodMonth, delta)
}

export function dueDateForPeriodMonth(periodMonth: string): string {
  const [year, month] = periodMonth.split("-").map(Number)
  return new Date(orgLocalToUtcMs({ year, month, day: 5, hour: 12 })).toISOString()
}

export interface FinanceTotals {
  expected: number
  collected: number
  pending: number
  overdue: number
}

export function summarizeFinanceRows(rows: FinanceMonthRow[]): FinanceTotals {
  let expected = 0
  let collected = 0
  let pending = 0
  let overdue = 0

  for (const row of rows) {
    expected += row.expected
    collected += row.paidAmount
    const left = Math.max(0, row.expected - row.paidAmount)
    if (left <= 0) continue
    if (row.status === "overdue") overdue += left
    else pending += left
  }

  return { expected, collected, pending, overdue }
}
