"use client"

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react"
import type { Group, Student } from "./admin-storage"
import type { GrammarExercise } from "./grammar-types"
import type { TopicMeta } from "./grammar-utils"
import {
  getGroups,
  getStudents,
  getHomeworkCount,
  getAlertsUnreadCount,
  onAdminCacheInvalidate,
  peekGroups,
  peekStudents,
  peekHomeworkCount,
  peekAlertsUnreadCount,
  writeAlertsUnreadCount,
} from "./admin-cache"
import {
  getExercises,
  getTopicsMeta,
  onExercisesInvalidate,
  peekExercises,
  peekTopicsMeta,
} from "./exercises-cache"

export type AdminListKey = "students" | "groups" | "homeworkCount" | "alertsUnread"

interface AdminDataContextValue {
  students: Student[]
  groups: Group[]
  /** Number of homework assignments — for the nav badge. */
  homeworkCount: number
  /** Unread admin notification count — for the nav badge. */
  alertsUnread: number
  /** True after the initial load attempt has finished. */
  ready: boolean
  refreshStudents: (force?: boolean) => Promise<Student[]>
  refreshGroups: (force?: boolean) => Promise<Group[]>
  refreshAlertsUnread: (force?: boolean) => Promise<number>
  /** Optimistic nav badge update after mark-read in the notifications feed. */
  setAlertsUnread: (count: number) => void
  /** Merge a single group after PATCH so schedule fields update immediately in open views. */
  patchGroup: (group: Group) => void
  /** Merge a single student after group membership changes. */
  patchStudent: (studentId: string, patch: Partial<Student>) => void
  /** Fetch only the lists a section needs (uses cache + in-flight dedup). */
  ensureLists: (keys: AdminListKey[], force?: boolean) => Promise<void>
  refreshAll: (force?: boolean) => Promise<{ students: Student[]; groups: Group[] }>
  /** Grammar/speaking catalogue — shared across Homework, Exercises, Progress test. */
  exercises: GrammarExercise[]
  topicsMeta: TopicMeta[]
  exercisesReady: boolean
  ensureExercisesCatalog: (force?: boolean) => Promise<void>
}

const AdminDataContext = createContext<AdminDataContextValue | null>(null)

/**
 * Loads students, groups and the exercise catalogue once for the whole admin
 * session. Child sections read from context instead of fetching on every tab switch.
 */
export function AdminDataProvider({ children }: { children: ReactNode }) {
  const [students, setStudents] = useState<Student[]>(() => peekStudents() ?? [])
  const [groups, setGroups] = useState<Group[]>(() => peekGroups() ?? [])
  const [homeworkCount, setHomeworkCount] = useState<number>(
    () => peekHomeworkCount() ?? 0,
  )
  const [alertsUnread, setAlertsUnreadState] = useState<number>(
    () => peekAlertsUnreadCount() ?? 0,
  )
  const setAlertsUnread = useCallback((count: number) => {
    writeAlertsUnreadCount(count)
    setAlertsUnreadState(count)
  }, [])
  const [exercises, setExercises] = useState<GrammarExercise[]>(
    () => peekExercises() ?? [],
  )
  const [topicsMeta, setTopicsMeta] = useState<TopicMeta[]>(
    () => peekTopicsMeta() ?? [],
  )
  const [ready, setReady] = useState(false)
  const [exercisesReady, setExercisesReady] = useState(
    () => peekExercises() !== undefined,
  )

  const refreshStudents = useCallback(async (force = false) => {
    const data = await getStudents(force)
    setStudents(data)
    return data
  }, [])

  const refreshGroups = useCallback(async (force = false) => {
    const data = await getGroups(force)
    setGroups(data)
    return data
  }, [])

  const patchGroup = useCallback((group: Group) => {
    setGroups((prev) => prev.map((g) => (g.id === group.id ? { ...g, ...group } : g)))
  }, [])

  const patchStudent = useCallback((studentId: string, patch: Partial<Student>) => {
    setStudents((prev) =>
      prev.map((s) => (s.id === studentId ? { ...s, ...patch } : s)),
    )
  }, [])

  const refreshHomeworkCount = useCallback(async (force = false) => {
    try {
      const count = await getHomeworkCount(force)
      setHomeworkCount(count)
    } catch {
      /* keep previous count on failure */
    }
  }, [])

  const refreshAlertsUnread = useCallback(async (force = false) => {
    try {
      const count = await getAlertsUnreadCount(force)
      setAlertsUnreadState(count)
      return count
    } catch {
      return peekAlertsUnreadCount() ?? 0
    }
  }, [])

  const ensureExercisesCatalog = useCallback(async (force = false) => {
    const [ex, metas] = await Promise.all([getExercises(force), getTopicsMeta(force)])
    setExercises(ex)
    setTopicsMeta(metas)
    setExercisesReady(true)
  }, [])

  const ensureLists = useCallback(
    async (keys: AdminListKey[], force = false) => {
      if (keys.length === 0) return
      const tasks: Promise<unknown>[] = []
      if (keys.includes("students")) tasks.push(refreshStudents(force))
      if (keys.includes("groups")) tasks.push(refreshGroups(force))
      if (keys.includes("homeworkCount")) tasks.push(refreshHomeworkCount(force))
      if (keys.includes("alertsUnread")) tasks.push(refreshAlertsUnread(force))
      await Promise.all(tasks)
      setReady(true)
    },
    [refreshStudents, refreshGroups, refreshHomeworkCount, refreshAlertsUnread],
  )

  const refreshAll = useCallback(
    async (force = false) => {
      const [s, g] = await Promise.all([
        refreshStudents(force),
        refreshGroups(force),
        refreshHomeworkCount(force),
        refreshAlertsUnread(force),
      ])
      setReady(true)
      return { students: s, groups: g }
    },
    [refreshStudents, refreshGroups, refreshHomeworkCount, refreshAlertsUnread],
  )

  // Drop legacy sessionStorage cache from older builds.
  useEffect(() => {
    if (typeof window === "undefined") return
    for (const key of [
      "admin-cache:students",
      "admin-cache:groups",
      "admin-cache:homework-count",
      "admin-cache:group-summaries",
    ]) {
      window.sessionStorage.removeItem(key)
    }
  }, [])

  // After any invalidate*() call, refetch so all sections see new names.
  // Branch switch uses key "all" — clear lists immediately so UI shows skeleton
  // instead of the previous branch's students/groups.
  useEffect(() => {
    return onAdminCacheInvalidate((key) => {
      if (key === "all") {
        setStudents([])
        setGroups([])
        setHomeworkCount(0)
        setReady(false)
        void refreshAll(true)
      } else if (key === "students") void refreshStudents(true)
      else if (key === "groups")
        void Promise.all([refreshGroups(true), refreshStudents(true)])
      else if (key === "homework-count") void refreshHomeworkCount(true)
      else if (key === "alerts-unread") void refreshAlertsUnread(true)
    })
  }, [
    refreshAll,
    refreshStudents,
    refreshGroups,
    refreshHomeworkCount,
    refreshAlertsUnread,
  ])

  // After manage-content uploads, refetch catalogue for all open sections.
  useEffect(() => {
    return onExercisesInvalidate(() => {
      void ensureExercisesCatalog(true)
    })
  }, [ensureExercisesCatalog])

  const value = useMemo(
    () => ({
      students,
      groups,
      homeworkCount,
      alertsUnread,
      ready,
      refreshStudents,
      refreshGroups,
      refreshAlertsUnread,
      setAlertsUnread,
      patchGroup,
      patchStudent,
      ensureLists,
      refreshAll,
      exercises,
      topicsMeta,
      exercisesReady,
      ensureExercisesCatalog,
    }),
    [
      students,
      groups,
      homeworkCount,
      alertsUnread,
      ready,
      refreshStudents,
      refreshGroups,
      refreshAlertsUnread,
      setAlertsUnread,
      patchGroup,
      patchStudent,
      ensureLists,
      refreshAll,
      exercises,
      topicsMeta,
      exercisesReady,
      ensureExercisesCatalog,
    ],
  )

  return (
    <AdminDataContext.Provider value={value}>{children}</AdminDataContext.Provider>
  )
}

export function useAdminData(): AdminDataContextValue {
  const ctx = useContext(AdminDataContext)
  if (!ctx) {
    throw new Error("useAdminData must be used within AdminDataProvider")
  }
  return ctx
}
