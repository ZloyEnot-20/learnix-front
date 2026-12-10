"use client"

import { createContext, useCallback, useContext, useState, useEffect, type ReactNode } from "react"
import { authApi, type AuthUser, type OrgStatus } from "./api"
import { setTokens, clearTokens, getAccessToken } from "./api-client"

/** User type in the tenant `users` collection. */
export type UserType = "super_admin" | "admin" | "teacher" | "student"

/** @deprecated Use UserType */
export type UserRole = UserType

export const USER_TYPE_LABELS: Record<UserType, string> = {
  student: "Student",
  teacher: "Teacher",
  admin: "Organization admin",
  super_admin: "Super admin",
}

/** Types allowed into the admin panel. */
export function canAccessAdmin(type: UserType): boolean {
  return type === "super_admin" || type === "admin" || type === "teacher"
}

/** Post-login route for the web app (locale prefix added by middleware / localizePath). */
export function redirectAfterAuth(type: UserType): string {
  if (type !== "student") return "/admin"
  return "/mobile-only"
}

/** Admin-level types (super admin + org admin). */
export function isAdminType(type: UserType): boolean {
  return type === "super_admin" || type === "admin"
}

/** @deprecated Use isAdminType */
export const isAdminRole = isAdminType

/** Platform administration (content import, etc.). */
export function isSuperAdmin(type: UserType): boolean {
  return type === "super_admin"
}

interface TestResult {
  id: string
  type: "reading" | "listening" | "writing" | "speaking"
  score: number
  date: string
  completed: boolean
}

interface User {
  id: string
  login: string
  email: string
  name: string
  type: UserType
  isPremium: boolean
  locale?: "uz" | "ru" | "en"
  role?: AuthUser["role"]
  teaches?: boolean
  hasEnglishCurriculum?: boolean
  teachesEnglish?: boolean
  permissions?: string[]
  legacyPermissions?: string[]
  testHistory: TestResult[]
  completedSections: {
    reading: boolean
    listening: boolean
    writing: boolean
  }
}

interface AuthContextType {
  user: User | null
  orgStatus: OrgStatus
  login: (login: string, password: string) => Promise<User>
  register: (email: string, password: string, name: string) => Promise<User>
  logout: () => void
  refreshUser: () => Promise<void>
  isLoading: boolean
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

function toUser(u: AuthUser): User {
  return {
    id: u.id,
    login: u.login || u.email,
    email: u.email,
    name: u.name,
    type: u.type,
    isPremium: u.isPremium,
    locale: u.locale,
    role: u.role ?? null,
    teaches: u.teaches,
    hasEnglishCurriculum: u.hasEnglishCurriculum === true,
    teachesEnglish: u.teachesEnglish === true,
    permissions: u.permissions ?? [],
    legacyPermissions: u.legacyPermissions ?? [],
    testHistory: [],
    completedSections: { reading: true, listening: true, writing: true },
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [orgStatus, setOrgStatus] = useState<OrgStatus>(null)
  const [isLoading, setIsLoading] = useState(true)

  const refreshUser = useCallback(async () => {
    if (!getAccessToken()) {
      setUser(null)
      setOrgStatus(null)
      return
    }
    const { user: u, orgStatus: status } = await authApi.me()
    setUser(toUser(u))
    setOrgStatus(status ?? null)
  }, [])

  useEffect(() => {
    let cancelled = false
    async function restore() {
      if (!getAccessToken()) {
        setIsLoading(false)
        return
      }
      try {
        const { user: u, orgStatus: status } = await authApi.me()
        if (!cancelled) {
          setUser(toUser(u))
          setOrgStatus(status ?? null)
        }
      } catch {
        clearTokens()
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }
    restore()
    return () => {
      cancelled = true
    }
  }, [])

  const login = async (loginValue: string, password: string): Promise<User> => {
    const res = await authApi.login(loginValue.trim().toLowerCase(), password)
    setTokens(res.accessToken, res.refreshToken)
    // Prefer /auth/me so RBAC is always resolved (login payload may lag older servers).
    try {
      const me = await authApi.me()
      const next = toUser(me.user)
      setUser(next)
      setOrgStatus(me.orgStatus ?? res.orgStatus ?? null)
      return next
    } catch {
      const next = toUser(res.user)
      setUser(next)
      setOrgStatus(res.orgStatus ?? null)
      return next
    }
  }

  const register = async (email: string, password: string, name: string): Promise<User> => {
    const res = await authApi.register(email.trim().toLowerCase(), password, name)
    setTokens(res.accessToken, res.refreshToken)
    try {
      const me = await authApi.me()
      const next = toUser(me.user)
      setUser(next)
      setOrgStatus(me.orgStatus ?? res.orgStatus ?? null)
      return next
    } catch {
      const next = toUser(res.user)
      setUser(next)
      setOrgStatus(res.orgStatus ?? null)
      return next
    }
  }

  const logout = () => {
    setUser(null)
    setOrgStatus(null)
    void (async () => {
      try {
        if (getAccessToken()) await authApi.logout()
      } catch {
        // Local sign-out still proceeds if the server call fails.
      } finally {
        clearTokens()
      }
    })()
  }

  return (
    <AuthContext.Provider
      value={{ user, orgStatus, login, register, logout, refreshUser, isLoading }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider")
  }
  return context
}
