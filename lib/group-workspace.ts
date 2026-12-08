/**
 * In-memory workspace cache for a group detail board.
 * One mount fetch covers a month window; calendar month changes filter locally.
 */
import { groupsApi } from "./api"
import type { LessonSession, Payment } from "./admin-storage"

export interface GroupWorkspace {
  groupId: string
  payments: Payment[]
  lessons: LessonSession[]
  from: string
  to: string
}

type CacheEntry = {
  data?: GroupWorkspace
  inflight?: Promise<GroupWorkspace>
}

const cache = new Map<string, CacheEntry>()

function currentMonth(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
}

function monthInRange(month: string, from: string, to: string): boolean {
  return month >= from && month <= to
}

function mergeLessons(existing: LessonSession[], incoming: LessonSession[]): LessonSession[] {
  const byId = new Map<string, LessonSession>()
  for (const lesson of existing) byId.set(lesson.id, lesson)
  for (const lesson of incoming) byId.set(lesson.id, lesson)
  return [...byId.values()].sort((a, b) => b.date.localeCompare(a.date))
}

function getEntry(groupId: string): CacheEntry {
  let entry = cache.get(groupId)
  if (!entry) {
    entry = {}
    cache.set(groupId, entry)
  }
  return entry
}

async function fetchWorkspace(
  groupId: string,
  from: string,
  to: string,
): Promise<GroupWorkspace> {
  const raw = await groupsApi.workspace(groupId, { from, to })
  return {
    groupId,
    payments: raw.payments,
    lessons: raw.lessons,
    from: raw.from,
    to: raw.to,
  }
}

/** Load (or reuse) the default window: current−2 … current+1. */
export async function getGroupWorkspace(
  groupId: string,
  force = false,
): Promise<GroupWorkspace> {
  const entry = getEntry(groupId)
  if (!force && entry.data) return entry.data
  if (entry.inflight) return entry.inflight

  const current = currentMonth()
  const from = shiftMonth(current, -2)
  const to = shiftMonth(current, 1)

  const promise = fetchWorkspace(groupId, from, to)
    .then((data) => {
      entry.data = data
      return data
    })
    .finally(() => {
      if (entry.inflight === promise) entry.inflight = undefined
    })

  entry.inflight = promise
  return promise
}

/**
 * Ensure `month` is covered by the cached window.
 * No-op (and no network) when already inside; otherwise fetches a padded window and merges.
 */
export async function ensureGroupWorkspaceMonth(
  groupId: string,
  month: string,
): Promise<GroupWorkspace> {
  const entry = getEntry(groupId)
  if (entry.data && monthInRange(month, entry.data.from, entry.data.to)) {
    return entry.data
  }
  if (entry.inflight) {
    const data = await entry.inflight
    if (monthInRange(month, data.from, data.to)) return data
  }

  const from = shiftMonth(month, -1)
  const to = shiftMonth(month, 1)

  const promise = fetchWorkspace(groupId, from, to)
    .then((incoming) => {
      const prev = entry.data
      const merged: GroupWorkspace = prev
        ? {
            groupId,
            payments: incoming.payments.length ? incoming.payments : prev.payments,
            lessons: mergeLessons(prev.lessons, incoming.lessons),
            from: prev.from < incoming.from ? prev.from : incoming.from,
            to: prev.to > incoming.to ? prev.to : incoming.to,
          }
        : incoming
      entry.data = merged
      return merged
    })
    .finally(() => {
      if (entry.inflight === promise) entry.inflight = undefined
    })

  entry.inflight = promise
  return promise
}

export function peekGroupWorkspace(groupId: string): GroupWorkspace | undefined {
  return cache.get(groupId)?.data
}

export function patchGroupWorkspaceLessons(
  groupId: string,
  updater: (lessons: LessonSession[]) => LessonSession[],
): GroupWorkspace | undefined {
  const entry = getEntry(groupId)
  if (!entry.data) return undefined
  entry.data = {
    ...entry.data,
    lessons: updater(entry.data.lessons),
  }
  return entry.data
}

export function invalidateGroupWorkspace(groupId?: string): void {
  if (groupId) {
    cache.delete(groupId)
    return
  }
  cache.clear()
}
