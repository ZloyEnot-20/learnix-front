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
import { branchesApi, type Branch } from "@/lib/api"
import { getActiveBranchId, setActiveBranchId } from "@/lib/api-client"
import { invalidateAdminData } from "@/lib/admin-cache"
import { useAuth, canAccessAdmin } from "@/lib/auth-context"

interface BranchContextValue {
  branches: Branch[]
  activeBranch: Branch | null
  branchId: string | null
  loading: boolean
  error: string | null
  refresh: () => Promise<void>
  setBranch: (branchId: string) => void
  createBranch: (input: {
    name: string
    address?: string
    phone?: string
  }) => Promise<Branch>
  updateBranch: (
    branchId: string,
    patch: { name?: string; address?: string; phone?: string },
  ) => Promise<Branch>
  renameBranch: (branchId: string, name: string) => Promise<Branch>
}

const BranchContext = createContext<BranchContextValue | null>(null)

export function BranchProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const staff = Boolean(user && canAccessAdmin(user.type))
  const [branches, setBranches] = useState<Branch[]>([])
  const [branchId, setBranchIdState] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    if (!staff) {
      setBranches([])
      setBranchIdState(null)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const list = await branchesApi.list()
      setBranches(list)
      const stored = getActiveBranchId()
      const match = list.find((b) => b.id === stored)
      const next = match ?? list.find((b) => b.isDefault) ?? list[0] ?? null
      if (next) {
        setActiveBranchId(next.id)
        setBranchIdState(next.id)
      } else {
        setActiveBranchId(null)
        setBranchIdState(null)
      }
    } catch {
      setError("Failed to load branches")
    } finally {
      setLoading(false)
    }
  }, [staff])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const setBranch = useCallback(
    (id: string) => {
      if (!branches.some((b) => b.id === id)) return
      if (id === branchId) return
      // Header must flip before invalidate so refetches send the new X-Branch-Id.
      setActiveBranchId(id)
      invalidateAdminData()
      setBranchIdState(id)
    },
    [branches, branchId],
  )

  const createBranch = useCallback(
    async (input: { name: string; address?: string; phone?: string }) => {
      const created = await branchesApi.create(input)
      setBranches((prev) => [...prev, created].sort((a, b) => {
        if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1
        return a.name.localeCompare(b.name)
      }))
      setActiveBranchId(created.id)
      invalidateAdminData()
      setBranchIdState(created.id)
      return created
    },
    [],
  )

  const updateBranch = useCallback(
    async (
      id: string,
      patch: { name?: string; address?: string; phone?: string },
    ) => {
      const updated = await branchesApi.update(id, patch)
      setBranches((prev) => prev.map((b) => (b.id === id ? updated : b)))
      return updated
    },
    [],
  )

  const renameBranch = useCallback(
    async (id: string, name: string) => updateBranch(id, { name }),
    [updateBranch],
  )

  const activeBranch = useMemo(
    () => branches.find((b) => b.id === branchId) ?? null,
    [branches, branchId],
  )

  const value = useMemo(
    () => ({
      branches,
      activeBranch,
      branchId,
      loading,
      error,
      refresh,
      setBranch,
      createBranch,
      updateBranch,
      renameBranch,
    }),
    [
      branches,
      activeBranch,
      branchId,
      loading,
      error,
      refresh,
      setBranch,
      createBranch,
      updateBranch,
      renameBranch,
    ],
  )

  return <BranchContext.Provider value={value}>{children}</BranchContext.Provider>
}

export function useBranch() {
  const ctx = useContext(BranchContext)
  if (!ctx) {
    throw new Error("useBranch must be used within BranchProvider")
  }
  return ctx
}

/** Safe hook when provider may be absent (non-admin pages). */
export function useBranchOptional() {
  return useContext(BranchContext)
}
