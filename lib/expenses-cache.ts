/**
 * In-memory cache for finance expense lists (keyed by ANY period month).
 *
 * - After the first successful fetch for a month, revisit that month without a network
 *   request until that month is invalidated by a write affecting it.
 * - Not limited to specific months — every YYYY-MM key is cached the same way.
 * - Deduplicates concurrent requests for the same month.
 * - Also caches the payments list used by the expenses ledger (until payment writes).
 */
import { expensesApi, paymentsApi, type ExpenseListResponse } from "./api"
import type { Payment } from "./admin-storage"

interface MonthCacheEntry {
  data?: ExpenseListResponse
  inflight?: Promise<ExpenseListResponse>
  generation: number
}

const monthCaches = new Map<string, MonthCacheEntry>()

function entryFor(month: string): MonthCacheEntry {
  let entry = monthCaches.get(month)
  if (!entry) {
    entry = { generation: 0 }
    monthCaches.set(month, entry)
  }
  return entry
}

export function peekExpensesForMonth(month: string): ExpenseListResponse | undefined {
  return monthCaches.get(month)?.data
}

export async function getExpensesForMonth(
  month: string,
  force = false,
): Promise<ExpenseListResponse> {
  const entry = entryFor(month)
  if (!force && entry.data) return entry.data
  if (!force && entry.inflight) return entry.inflight

  const generation = entry.generation
  const promise = expensesApi
    .list(month)
    .then((data) => {
      if (entry.generation === generation) {
        entry.data = data
      }
      return data
    })
    .finally(() => {
      if (entry.inflight === promise) entry.inflight = undefined
    })

  entry.inflight = promise
  return promise
}

/** Drop one month or the entire expense-month cache. */
export function invalidateExpensesMonth(month?: string): void {
  if (month) {
    const entry = monthCaches.get(month)
    if (!entry) return
    entry.generation += 1
    entry.data = undefined
    entry.inflight = undefined
    return
  }
  for (const entry of monthCaches.values()) {
    entry.generation += 1
    entry.data = undefined
    entry.inflight = undefined
  }
  monthCaches.clear()
}

interface PaymentsCacheEntry {
  data?: Payment[]
  inflight?: Promise<Payment[]>
  generation: number
}

const paymentsCache: PaymentsCacheEntry = { generation: 0 }

export function peekFinancePayments(): Payment[] | undefined {
  return paymentsCache.data
}

export async function getFinancePayments(force = false): Promise<Payment[]> {
  if (!force && paymentsCache.data) return paymentsCache.data
  if (!force && paymentsCache.inflight) return paymentsCache.inflight

  const generation = paymentsCache.generation
  const promise = paymentsApi
    .list()
    .then((data) => {
      if (paymentsCache.generation === generation) {
        paymentsCache.data = data
      }
      return data
    })
    .finally(() => {
      if (paymentsCache.inflight === promise) paymentsCache.inflight = undefined
    })

  paymentsCache.inflight = promise
  return promise
}

export function invalidateFinancePayments(): void {
  paymentsCache.generation += 1
  paymentsCache.data = undefined
  paymentsCache.inflight = undefined
}
