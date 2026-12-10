/**
 * In-memory cache for admin reference data (students + groups).
 *
 * - Deduplicates concurrent requests (in-flight promise sharing).
 * - No sessionStorage — avoids stale names after backend updates.
 * - Short TTL only to collapse duplicate calls within the same navigation beat.
 * - Call invalidate*() after writes; AdminDataProvider listens and refetches.
 */
import { adminApi, groupsApi, homeworkApi, paymentsApi, studentsApi } from "./api"
import type { GroupAttendanceSummary } from "./api"
import type { Group, Student } from "./admin-storage"

/**
 * Share list responses across section switches / remounts.
 * Writes call invalidate*() so TTL does not serve stale names after edits.
 */
const TTL_MS = 30_000

type CacheKey = "students" | "groups" | "homework-count" | "alerts-unread" | "all"

const CACHE_INVALIDATE = "admin-cache:invalidate"

interface CacheEntry<T> {
  data?: T
  fetchedAt?: number
  inflight?: Promise<T>
  /** Bumped on invalidate so stale in-flight responses cannot overwrite fresh data. */
  generation?: number
}

const studentsCache: CacheEntry<Student[]> = {}
const groupsCache: CacheEntry<Group[]> = {}
const homeworkCountCache: CacheEntry<number> = {}
const alertsUnreadCache: CacheEntry<number> = {}

function dispatchInvalidate(key: CacheKey): void {
  if (typeof window === "undefined") return
  window.dispatchEvent(new CustomEvent(CACHE_INVALIDATE, { detail: { key } }))
}

/** Subscribe to cache invalidation (used by AdminDataProvider). */
export function onAdminCacheInvalidate(
  handler: (key: CacheKey) => void,
): () => void {
  if (typeof window === "undefined") return () => {}
  const listener = (e: Event) => {
    const key = (e as CustomEvent<{ key: CacheKey }>).detail?.key
    if (key) handler(key)
  }
  window.addEventListener(CACHE_INVALIDATE, listener)
  return () => window.removeEventListener(CACHE_INVALIDATE, listener)
}

function isFresh<T>(entry: CacheEntry<T>): boolean {
  return (
    entry.data !== undefined &&
    entry.fetchedAt !== undefined &&
    Date.now() - entry.fetchedAt < TTL_MS
  )
}

function bumpCacheGeneration<T>(cache: CacheEntry<T>): void {
  cache.generation = (cache.generation ?? 0) + 1
}

function invalidateCacheEntry<T>(cache: CacheEntry<T>): void {
  bumpCacheGeneration(cache)
  cache.data = undefined
  cache.fetchedAt = undefined
  cache.inflight = undefined
}

async function load<T>(
  cache: CacheEntry<T>,
  fetcher: () => Promise<T>,
  force: boolean,
): Promise<T> {
  if (!force && isFresh(cache)) return cache.data as T
  // Always share one in-flight request (avoids duplicate calls from Strict Mode / parallel effects).
  if (cache.inflight) return cache.inflight

  const generation = cache.generation ?? 0
  const promise = fetcher()
    .then((data) => {
      // Branch switch / invalidate() bumped generation — do not apply or return stale data.
      if ((cache.generation ?? 0) !== generation) {
        if (isFresh(cache)) return cache.data as T
        if (cache.inflight) return cache.inflight
        return load(cache, fetcher, true)
      }
      cache.data = data
      cache.fetchedAt = Date.now()
      return data
    })
    .finally(() => {
      if (cache.inflight === promise) cache.inflight = undefined
    })

  cache.inflight = promise
  return promise
}

/** Get students (pass force=true after edits or when opening a section). */
export const getStudents = (force = false) =>
  load(studentsCache, () => studentsApi.list(), force)

/** Group list — respects force + TTL; schedule edits should invalidateGroups() or patchGroup(). */
export const getGroups = (force = false) =>
  load(groupsCache, () => groupsApi.list(), force)

export const getHomeworkCount = (force = false) =>
  load(homeworkCountCache, async () => (await homeworkApi.list()).length, force)

export const getAlertsUnreadCount = (force = false) =>
  load(
    alertsUnreadCache,
    async () => (await adminApi.alerts()).filter((a) => !a.read).length,
    force,
  )

/** Last fetched list, if any — may be stale; prefer useAdminData(). */
export const peekStudents = (): Student[] | undefined => studentsCache.data
export const peekGroups = (): Group[] | undefined => groupsCache.data
export const peekHomeworkCount = (): number | undefined => homeworkCountCache.data
export const peekAlertsUnreadCount = (): number | undefined => alertsUnreadCache.data

/** Keep nav badge cache in sync after optimistic mark-read updates. */
export function writeAlertsUnreadCount(count: number): void {
  alertsUnreadCache.data = count
  alertsUnreadCache.fetchedAt = Date.now()
  alertsUnreadCache.inflight = undefined
}

export function invalidateStudents(): void {
  invalidateCacheEntry(studentsCache)
  dispatchInvalidate("students")
}

export function invalidateGroups(): void {
  invalidateCacheEntry(groupsCache)
  invalidateCacheEntry(studentsCache)
  invalidateGroupSummaries()
  dispatchInvalidate("groups")
}

export function invalidateHomeworkCount(): void {
  invalidateCacheEntry(homeworkCountCache)
  dispatchInvalidate("homework-count")
}

export function invalidateAlertsUnread(): void {
  invalidateCacheEntry(alertsUnreadCache)
  dispatchInvalidate("alerts-unread")
}

export function invalidateAdminData(): void {
  invalidateCacheEntry(studentsCache)
  invalidateCacheEntry(groupsCache)
  invalidateCacheEntry(homeworkCountCache)
  invalidateCacheEntry(alertsUnreadCache)
  invalidateGroupSummaries()
  dispatchInvalidate("all")
}

export function prefetchAdminData(): void {
  void getStudents(true)
  void getGroups(true)
}

// ---------- Group payment summaries (groups tab only) ----------
interface GroupSummary {
  expectedTotal: number
  paidTotal: number
  overdueTotal: number
  pendingTotal: number
}

const summariesCache: CacheEntry<Record<string, GroupSummary>> = {}

function summariesKey(groupIds: string[]): string {
  return [...groupIds].sort().join(",")
}

export async function getGroupSummaries(
  groupIds: string[],
  force = false,
): Promise<Record<string, GroupSummary>> {
  if (groupIds.length === 0) return {}

  const ids = [...new Set(groupIds.map(String))]
  const key = summariesKey(ids)
  const cachedKey = summariesCache.data ? summariesKey(Object.keys(summariesCache.data)) : ""
  if (!force && isFresh(summariesCache) && cachedKey === key) {
    return summariesCache.data as Record<string, GroupSummary>
  }
  // Always share one in-flight batch (Strict Mode / parallel effects).
  if (summariesCache.inflight) return summariesCache.inflight

  const generation = summariesCache.generation ?? 0
  const promise = paymentsApi
    .groupSummaries(ids)
    .then((data) => {
      if ((summariesCache.generation ?? 0) !== generation) {
        if (isFresh(summariesCache) && summariesCache.data) {
          return summariesCache.data
        }
        if (summariesCache.inflight) return summariesCache.inflight
        return getGroupSummaries(ids, true)
      }
      const normalized: Record<string, GroupSummary> = {}
      for (const id of ids) {
        normalized[id] = data[id] ?? {
          expectedTotal: 0,
          paidTotal: 0,
          overdueTotal: 0,
          pendingTotal: 0,
        }
      }
      summariesCache.data = normalized
      summariesCache.fetchedAt = Date.now()
      return normalized
    })
    .finally(() => {
      if (summariesCache.inflight === promise) summariesCache.inflight = undefined
    })

  summariesCache.inflight = promise
  return promise
}

export function invalidateGroupSummaries(): void {
  bumpCacheGeneration(summariesCache)
  summariesCache.data = undefined
  summariesCache.fetchedAt = undefined
  summariesCache.inflight = undefined
  invalidateGroupAttendanceSummaries()
}

const attendanceSummariesCache: CacheEntry<Record<string, GroupAttendanceSummary>> = {}

const EMPTY_ATTENDANCE_SUMMARY: GroupAttendanceSummary = {
  rate: null,
  attended: 0,
  total: 0,
}

export async function getGroupAttendanceSummaries(
  groupIds: string[],
  force = false,
): Promise<Record<string, GroupAttendanceSummary>> {
  if (groupIds.length === 0) return {}

  const ids = [...new Set(groupIds.map(String))]
  const key = summariesKey(ids)
  const cachedKey = attendanceSummariesCache.data
    ? summariesKey(Object.keys(attendanceSummariesCache.data))
    : ""
  if (!force && isFresh(attendanceSummariesCache) && cachedKey === key) {
    return attendanceSummariesCache.data as Record<string, GroupAttendanceSummary>
  }
  if (attendanceSummariesCache.inflight) return attendanceSummariesCache.inflight

  const generation = attendanceSummariesCache.generation ?? 0
  const promise = groupsApi
    .attendanceSummaries(ids)
    .then((data) => {
      if ((attendanceSummariesCache.generation ?? 0) !== generation) {
        if (isFresh(attendanceSummariesCache) && attendanceSummariesCache.data) {
          return attendanceSummariesCache.data
        }
        if (attendanceSummariesCache.inflight) return attendanceSummariesCache.inflight
        return getGroupAttendanceSummaries(ids, true)
      }
      const normalized: Record<string, GroupAttendanceSummary> = {}
      for (const id of ids) {
        normalized[id] = data[id] ?? EMPTY_ATTENDANCE_SUMMARY
      }
      attendanceSummariesCache.data = normalized
      attendanceSummariesCache.fetchedAt = Date.now()
      return normalized
    })
    .finally(() => {
      if (attendanceSummariesCache.inflight === promise) {
        attendanceSummariesCache.inflight = undefined
      }
    })

  attendanceSummariesCache.inflight = promise
  return promise
}

export function invalidateGroupAttendanceSummaries(): void {
  bumpCacheGeneration(attendanceSummariesCache)
  attendanceSummariesCache.data = undefined
  attendanceSummariesCache.fetchedAt = undefined
  attendanceSummariesCache.inflight = undefined
}
