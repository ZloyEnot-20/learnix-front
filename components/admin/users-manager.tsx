"use client"

import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Copy,
  EllipsisVertical,
  KeyRound,
  Pencil,
  Search,
  Shield,
  Trash2,
  UserMinus,
  UserPlus,
  X,
} from "lucide-react"
import type { StaffType, StaffUser } from "@/lib/admin-storage"
import { usersApi, studentsApi, rolesApi, type OrgRole } from "@/lib/api"
import { TableSkeleton } from "./skeletons"
import { useToast } from "@/hooks/use-toast"
import { cn } from "@/lib/utils"
import { isSuperAdmin, isAdminRole, type UserRole } from "@/lib/auth-context"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { Checkbox } from "@/components/ui/checkbox"
import { useI18n } from "@/lib/i18n/i18n-provider"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  BINARY_STAFF_PERMISSIONS,
  editorStateToStoredPermissions,
  legacyExtrasToEditorState,
  STAFF_PERMISSION_CATALOG,
  type StaffPermissionKey,
} from "@/lib/staff-permissions"
import {
  BinaryPermissionsList,
  RbacPermissionsMatrix,
} from "@/components/admin/access-permissions-editor"

/** Preset keys selectable when creating staff. */
type StaffRoleKey =
  | "super_admin"
  | "director"
  | "administrator"
  | "accountant"
  | "sales"
  | "teacher"

const ROLE_KEY_META: Record<StaffRoleKey, { labelKey: string; badge: string }> = {
  super_admin: {
    labelKey: "users.roleSuperAdmin",
    badge: "border-amber-200/80 bg-amber-50 text-amber-800",
  },
  director: {
    labelKey: "users.roleDirector",
    badge: "border-border bg-muted/60 text-foreground",
  },
  administrator: {
    labelKey: "users.roleAdministrator",
    badge: "border-sky-200/80 bg-sky-50 text-sky-800",
  },
  accountant: {
    labelKey: "users.roleAccountant",
    badge: "border-emerald-200/80 bg-emerald-50 text-emerald-800",
  },
  sales: {
    labelKey: "users.roleSales",
    badge: "border-sky-200/80 bg-sky-50 text-sky-800",
  },
  teacher: {
    labelKey: "users.roleTeacher",
    badge: "border-border bg-card text-foreground",
  },
}

const TYPE_META: Record<StaffType, { labelKey: string; badge: string }> = {
  super_admin: ROLE_KEY_META.super_admin,
  admin: ROLE_KEY_META.administrator,
  teacher: ROLE_KEY_META.teacher,
}

function roleDisplay(user: StaffUser) {
  const key = (user.role?.key ?? user.type) as string
  if (key in ROLE_KEY_META) {
    return ROLE_KEY_META[key as StaffRoleKey]
  }
  return TYPE_META[user.type] ?? TYPE_META.admin
}

/** Count raw extra grants (legacy catalog keys), not resolved RBAC. */
function extraGrantCount(user: StaffUser): number {
  if (Array.isArray(user.legacyPermissions)) return user.legacyPermissions.length
  return (user.permissions ?? []).filter((p) =>
    STAFF_PERMISSION_CATALOG.some((item) => item.key === p),
  ).length
}

function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase()
}

interface UsersManagerProps {
  actorType: UserRole
  actorId: string
  onChanged?: () => void
}

export default function UsersManager({ actorType, actorId, onChanged }: UsersManagerProps) {
  const { toast } = useToast()
  const { t } = useI18n()
  const superAdmin = isSuperAdmin(actorType)
  const orgAdmin = isAdminRole(actorType)

  const [users, setUsers] = useState<StaffUser[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [search, setSearch] = useState("")
  const [typeFilter, setTypeFilter] = useState<"all" | StaffType>("all")

  const [showCreate, setShowCreate] = useState(false)
  const [creating, setCreating] = useState(false)
  const [editUser, setEditUser] = useState<StaffUser | null>(null)
  const [saving, setSaving] = useState(false)
  const [removingId, setRemovingId] = useState<string | null>(null)
  const [pendingRemove, setPendingRemove] = useState<StaffUser | null>(null)
  const [resettingId, setResettingId] = useState<string | null>(null)
  const [roleChangingId, setRoleChangingId] = useState<string | null>(null)
  const [credentials, setCredentials] = useState<{ login: string; password: string } | null>(null)

  const [permissionsUser, setPermissionsUser] = useState<StaffUser | null>(null)
  const [permissionsRbac, setPermissionsRbac] = useState<string[]>([])
  const [permissionsBinary, setPermissionsBinary] = useState<
    Partial<Record<StaffPermissionKey, boolean>>
  >({})
  const [permissionsLoading, setPermissionsLoading] = useState(false)
  const [permissionsSaving, setPermissionsSaving] = useState(false)

  const [loginSuggestions, setLoginSuggestions] = useState<string[]>([])
  const [loadingSuggestions, setLoadingSuggestions] = useState(false)

  const [form, setForm] = useState({
    name: "",
    login: "",
    email: "",
    roleKey: "teacher" as string,
    teaches: true,
  })
  const [orgRoles, setOrgRoles] = useState<OrgRole[]>([])

  const creatableRoleKeys: StaffRoleKey[] = superAdmin
    ? ["super_admin", "director", "administrator", "accountant", "sales", "teacher"]
    : ["administrator", "accountant", "sales", "teacher"]

  const refresh = async (forceToast = false) => {
    try {
      const [list, roles] = await Promise.all([
        usersApi.list(),
        rolesApi.list().catch(() => [] as OrgRole[]),
      ])
      setUsers(list)
      // Include custom roles so they can be assigned (LX-42).
      setOrgRoles(roles)
      if (forceToast) toast({ title: t("users.refreshed") })
    } catch (err) {
      toast({
        title: t("users.loadError"),
        description: err instanceof Error ? err.message : t("users.loadErrorHint"),
        variant: "destructive",
      })
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    void refresh()
  }, [])

  useEffect(() => {
    const name = form.name.trim()
    if (name.length < 2) {
      setLoginSuggestions([])
      return
    }
    const timer = setTimeout(async () => {
      setLoadingSuggestions(true)
      try {
        const suggestions = await studentsApi.loginSuggestions(name)
        setLoginSuggestions(suggestions)
      } catch {
        setLoginSuggestions([])
      } finally {
        setLoadingSuggestions(false)
      }
    }, 400)
    return () => clearTimeout(timer)
  }, [form.name])

  const resetForm = () => {
    setForm({ name: "", login: "", email: "", roleKey: "teacher" as string, teaches: true })
    setLoginSuggestions([])
  }

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast({ title: t("common.copied", { label }) })
    } catch {
      toast({ title: t("common.copyError"), variant: "destructive" })
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return users.filter((u) => {
      if (typeFilter === "admin") {
        if (u.type !== "admin" && u.type !== "super_admin") return false
      } else if (typeFilter !== "all" && u.type !== typeFilter) {
        return false
      }
      if (!q) return true
      return (
        u.name.toLowerCase().includes(q) ||
        u.login.toLowerCase().includes(q) ||
        (u.email?.toLowerCase().includes(q) ?? false)
      )
    })
  }, [users, search, typeFilter])

  const counts = useMemo(
    () => ({
      total: users.length,
      admins: users.filter((u) => u.type === "admin" || u.type === "super_admin").length,
      teachers: users.filter((u) => u.type === "teacher").length,
    }),
    [users],
  )

  const submitCreate = async () => {
    if (!form.name.trim() || !form.login.trim()) {
      toast({ title: t("users.nameLoginRequired"), variant: "destructive" })
      return
    }
    setCreating(true)
    try {
      const trimmedEmail = form.email.trim()
      const matchedRole = orgRoles.find((r) => r.key === form.roleKey)
      const res = await usersApi.create({
        name: form.name.trim(),
        login: form.login.trim().toLowerCase(),
        teaches: form.teaches,
        ...(matchedRole && !matchedRole.isPreset
          ? { roleId: matchedRole.id }
          : { roleKey: form.roleKey }),
        ...(trimmedEmail ? { email: trimmedEmail.toLowerCase() } : {}),
      })
      setCredentials({ login: res.user.login, password: res.temporaryPassword })
      toast({ title: t("users.created"), description: res.user.name })
      resetForm()
      setShowCreate(false)
      await refresh()
      onChanged?.()
    } catch (err) {
      toast({
        title: t("users.createError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setCreating(false)
    }
  }

  const submitEdit = async () => {
    if (!editUser) return
    if (!form.name.trim() || !form.login.trim()) {
      toast({ title: t("users.nameLoginRequired"), variant: "destructive" })
      return
    }
    setSaving(true)
    try {
      const trimmedEmail = form.email.trim()
      await usersApi.update(editUser.id, {
        name: form.name.trim(),
        login: form.login.trim().toLowerCase(),
        email: trimmedEmail ? trimmedEmail.toLowerCase() : "",
      })
      const targetRole = orgRoles.find((r) => r.key === form.roleKey)
      const roleChanged =
        !!targetRole && editUser.roleId !== targetRole.id && form.roleKey !== "super_admin"
      const teachesChanged = Boolean(editUser.teaches) !== form.teaches
      if (targetRole && (roleChanged || teachesChanged) && form.roleKey !== "super_admin") {
        await usersApi.assignRole(editUser.id, {
          roleId: targetRole.id,
          teaches: form.teaches,
        })
      }
      toast({ title: t("users.updated") })
      setEditUser(null)
      resetForm()
      await refresh()
      onChanged?.()
    } catch (err) {
      toast({
        title: t("users.updateError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setSaving(false)
    }
  }

  const requestRemove = (user: StaffUser) => {
    if (user.id === actorId) {
      toast({ title: t("users.cannotDeleteSelf"), variant: "destructive" })
      return
    }
    setPendingRemove(user)
  }

  const confirmRemove = async () => {
    if (!pendingRemove) return
    setRemovingId(pendingRemove.id)
    try {
      await usersApi.remove(pendingRemove.id)
      toast({ title: t("users.removed") })
      setPendingRemove(null)
      await refresh()
      onChanged?.()
    } catch (err) {
      toast({
        title: t("users.removeError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setRemovingId(null)
    }
  }

  const resetPassword = async (user: StaffUser) => {
    setResettingId(user.id)
    try {
      const res = await usersApi.resetPassword(user.id)
      setCredentials({ login: res.login, password: res.temporaryPassword })
      toast({ title: t("users.passwordReset") })
    } catch (err) {
      toast({
        title: t("users.passwordResetError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setResettingId(null)
    }
  }

  const setTeacherRole = async (user: StaffUser, asTeacher: boolean) => {
    if (user.id === actorId) {
      toast({ title: t("users.cannotChangeOwnRole"), variant: "destructive" })
      return
    }
    if (user.type === "super_admin") {
      toast({ title: t("users.cannotChangeSuperAdmin"), variant: "destructive" })
      return
    }
    const nextKey = asTeacher ? "teacher" : "administrator"
    const target = orgRoles.find((r) => r.key === nextKey)
    if (!target) {
      toast({ title: t("users.roleUpdateError"), variant: "destructive" })
      return
    }
    if (user.roleId === target.id) return
    setRoleChangingId(user.id)
    try {
      await usersApi.assignRole(user.id, { roleId: target.id })
      toast({
        title: asTeacher ? t("users.teacherRoleAssigned") : t("users.teacherRoleRemoved"),
        description: user.name,
      })
      await refresh()
      onChanged?.()
    } catch (err) {
      toast({
        title: t("users.roleUpdateError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setRoleChangingId(null)
    }
  }

  const openEdit = (user: StaffUser) => {
    setEditUser(user)
    const key = (user.role?.key ??
      (user.type === "teacher" ? "teacher" : user.type === "super_admin" ? "super_admin" : "administrator")) as StaffRoleKey
    setForm({
      name: user.name,
      login: user.login,
      email: user.email ?? "",
      roleKey: key in ROLE_KEY_META ? key : "administrator",
      teaches: user.teaches === true || user.type === "teacher" || key === "teacher",
    })
  }

  const openPermissions = async (user: StaffUser) => {
    setPermissionsUser(user)
    setPermissionsLoading(true)
    try {
      const fresh = await usersApi.get(user.id)
      // `legacyPermissions` is the raw user.extras list (legacy + RBAC overrides).
      // Do not use resolved `permissions` — that includes the role matrix.
      const draft = legacyExtrasToEditorState(fresh.legacyPermissions ?? [])
      setPermissionsRbac(draft.rbac)
      setPermissionsBinary(draft.binary)
      setPermissionsUser(fresh)
    } catch (err) {
      toast({
        title: t("users.permissionsLoadError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
      setPermissionsUser(null)
    } finally {
      setPermissionsLoading(false)
    }
  }

  const savePermissions = async () => {
    if (!permissionsUser) return
    const userId = permissionsUser.id
    const userName = permissionsUser.name
    setPermissionsSaving(true)
    try {
      const permissions = editorStateToStoredPermissions(permissionsRbac, permissionsBinary)
      await usersApi.updatePermissions(userId, permissions)
      toast({ title: t("users.permissionsSaved"), description: userName })
      setPermissionsUser(null)
      await refresh()
      onChanged?.()
    } catch (err) {
      toast({
        title: t("users.permissionsSaveError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setPermissionsSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="space-y-3" aria-busy="true">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2">
            <Skeleton className="h-9 w-full max-w-sm" />
            <Skeleton className="h-9 w-36" />
          </div>
          <div className="flex items-center gap-1">
            <Skeleton className="h-8 w-20" />
            <Skeleton className="h-8 w-16" />
            <Skeleton className="h-8 w-28" />
          </div>
        </div>
        <div className="flex gap-4">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-24" />
        </div>
        <TableSkeleton rows={6} columns={orgAdmin ? 6 : 5} />
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-[180px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("users.searchStaffPlaceholder")}
              className="h-9 pl-8"
              aria-label={t("users.searchStaffPlaceholder")}
            />
          </div>
          <Select value={typeFilter} onValueChange={(v) => setTypeFilter(v as typeof typeFilter)}>
            <SelectTrigger className="h-9 w-[140px]">
              <SelectValue placeholder={t("users.allRoles")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("users.allRoles")}</SelectItem>
              {superAdmin && (
                <SelectItem value="super_admin">{t("users.roleSuperAdmin")}</SelectItem>
              )}
              <SelectItem value="admin">{t("users.roleAdmin")}</SelectItem>
              <SelectItem value="teacher">{t("users.roleTeacher")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            className="h-9 px-2.5 text-muted-foreground hover:text-foreground"
            onClick={() => {
              setRefreshing(true)
              void refresh(true)
            }}
            loading={refreshing}
          >
            {t("common.refresh")}
          </Button>
          <Button
            size="sm"
            className="h-9"
            onClick={() => {
              resetForm()
              setShowCreate(true)
            }}
          >
            {t("users.addUser")}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 text-sm">
        <p className="text-muted-foreground">
          <span className="font-semibold tabular-nums text-foreground">{counts.total}</span>
          <span className="ml-1.5 text-xs">{t("users.statTotalStaff")}</span>
        </p>
        <p className="text-muted-foreground">
          <span className="font-semibold tabular-nums text-foreground">{counts.admins}</span>
          <span className="ml-1.5 text-xs">{t("users.statAdmins")}</span>
        </p>
        <p className="text-muted-foreground">
          <span className="font-semibold tabular-nums text-foreground">{counts.teachers}</span>
          <span className="ml-1.5 text-xs">{t("users.statTeachers")}</span>
        </p>
      </div>

      {filtered.length === 0 ? (
        <Empty className="border-border bg-muted/20 py-8">
          <EmptyHeader>
            <EmptyTitle>{t("users.emptyTitle")}</EmptyTitle>
            <EmptyDescription>{t("users.emptyHint")}</EmptyDescription>
          </EmptyHeader>
          {users.length === 0 && (
            <Button
              size="sm"
              onClick={() => {
                resetForm()
                setShowCreate(true)
              }}
            >
              {t("users.addUser")}
            </Button>
          )}
        </Empty>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-left text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                <th className="px-3 py-2.5">{t("users.colUser")}</th>
                <th className="hidden px-3 py-2.5 sm:table-cell">{t("users.colLogin")}</th>
                <th className="hidden px-3 py-2.5 md:table-cell">{t("users.colEmail")}</th>
                <th className="px-3 py-2.5">{t("users.colRole")}</th>
                <th className="hidden px-3 py-2.5 lg:table-cell">{t("staff.teaches")}</th>
                {orgAdmin && (
                  <th className="hidden px-3 py-2.5 xl:table-cell">{t("users.colAccess")}</th>
                )}
                <th className="px-3 py-2.5 text-right">{t("users.colActions")}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((user) => {
                const meta = roleDisplay(user)
                const isSelf = user.id === actorId
                const isTeacher = user.type === "teacher" || user.role?.key === "teacher"
                const canToggleTeacher =
                  !isSelf && user.type !== "super_admin" && (user.type === "teacher" || user.type === "admin")
                const canManagePermissions =
                  orgAdmin && !isSelf && user.type !== "super_admin"
                const teaches =
                  user.teaches === true || user.type === "teacher" || user.role?.key === "teacher"
                const extras = extraGrantCount(user)

                return (
                  <tr
                    key={user.id}
                    className="cursor-pointer border-b border-border/70 transition-colors hover:bg-muted/50"
                    onClick={() => {
                      if (!isSelf) openEdit(user)
                    }}
                  >
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={cn(
                            "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums",
                            isSelf
                              ? "bg-primary/10 text-primary"
                              : "bg-muted text-muted-foreground",
                          )}
                        >
                          {initials(user.name)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-medium text-foreground">{user.name}</p>
                          <p className="truncate text-[11px] text-muted-foreground sm:hidden">
                            {user.login}
                          </p>
                          {isSelf && (
                            <p className="text-[11px] font-medium text-primary/80">{t("users.you")}</p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="hidden px-3 py-2.5 font-mono text-xs text-muted-foreground sm:table-cell">
                      {user.login}
                    </td>
                    <td className="hidden px-3 py-2.5 text-muted-foreground md:table-cell">
                      {user.email || "—"}
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge
                        variant="outline"
                        className={cn("rounded-md px-1.5 py-0 text-[11px] font-medium", meta.badge)}
                      >
                        {user.role?.name ? user.role.name : t(meta.labelKey)}
                      </Badge>
                    </td>
                    <td className="hidden px-3 py-2.5 lg:table-cell">
                      <span
                        className={cn(
                          "text-xs",
                          teaches ? "font-medium text-foreground" : "text-muted-foreground/70",
                        )}
                      >
                        {teaches ? t("common.yes") : t("common.no")}
                      </span>
                    </td>
                    {orgAdmin && (
                      <td className="hidden px-3 py-2.5 xl:table-cell">
                        {extras > 0 ? (
                          <Badge
                            variant="outline"
                            className="rounded-md border-amber-200/80 bg-amber-50 px-1.5 py-0 text-[11px] font-medium tabular-nums text-amber-800"
                          >
                            {t("users.extraPermissions", { n: extras })}
                          </Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground/70">
                            {user.type === "teacher" || user.role?.key === "teacher"
                              ? t("users.ownGroupsOnly")
                              : t("users.roleDefaults")}
                          </span>
                        )}
                      </td>
                    )}
                    <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-end">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 w-8 p-0"
                              aria-label={t("users.actionsAria")}
                            >
                              <EllipsisVertical className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-52">
                            <DropdownMenuItem disabled={isSelf} onClick={() => openEdit(user)}>
                              <Pencil className="h-4 w-4" />
                              {t("users.editProfile")}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              disabled={resettingId === user.id}
                              onClick={() => void resetPassword(user)}
                            >
                              <KeyRound className="h-4 w-4" />
                              {t("users.resetPassword")}
                            </DropdownMenuItem>
                            {canToggleTeacher && (
                              <DropdownMenuItem
                                disabled={roleChangingId === user.id}
                                onClick={() => void setTeacherRole(user, !isTeacher)}
                              >
                                {isTeacher ? (
                                  <>
                                    <UserMinus className="h-4 w-4" />
                                    {t("users.removeTeacherRole")}
                                  </>
                                ) : (
                                  <>
                                    <UserPlus className="h-4 w-4" />
                                    {t("users.makeTeacher")}
                                  </>
                                )}
                              </DropdownMenuItem>
                            )}
                            {canManagePermissions && (
                              <DropdownMenuItem onClick={() => void openPermissions(user)}>
                                <Shield className="h-4 w-4" />
                                {t("users.manageAccess")}
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              variant="destructive"
                              disabled={isSelf || removingId === user.id}
                              onClick={() => requestRemove(user)}
                            >
                              <Trash2 className="h-4 w-4" />
                              {t("users.deleteUser")}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("users.addUserTitle")}</DialogTitle>
            <DialogDescription>{t("users.addUserDesc")}</DialogDescription>
          </DialogHeader>
          <UserFormFields
            form={form}
            setForm={setForm}
            creatableRoleKeys={creatableRoleKeys}
            orgRoles={orgRoles}
            loginSuggestions={loginSuggestions}
            loadingSuggestions={loadingSuggestions}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreate(false)}>
              {t("common.cancel")}
            </Button>
            <Button onClick={() => void submitCreate()} loading={creating}>
              {t("common.create")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editUser} onOpenChange={(open) => !open && setEditUser(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("users.editUserTitle")}</DialogTitle>
            <DialogDescription>{t("users.editUserDesc")}</DialogDescription>
          </DialogHeader>
          <UserFormFields
            form={form}
            setForm={setForm}
            creatableRoleKeys={creatableRoleKeys}
            orgRoles={orgRoles}
            loginSuggestions={loginSuggestions}
            loadingSuggestions={loadingSuggestions}
            lockRole={editUser?.type === "super_admin"}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditUser(null)}>
              {t("common.cancel")}
            </Button>
            <Button onClick={() => void submitEdit()} loading={saving}>
              {t("common.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!pendingRemove}
        onOpenChange={(open) => !open && setPendingRemove(null)}
        title={t("users.deleteTitle")}
        description={
          pendingRemove ? t("users.deleteBody", { name: pendingRemove.name }) : null
        }
        onConfirm={confirmRemove}
        loading={!!pendingRemove && removingId === pendingRemove.id}
      />

      <Sheet
        open={!!permissionsUser}
        onOpenChange={(open) => !open && setPermissionsUser(null)}
      >
        <SheetContent
          side="right"
          className={cn(
            "gap-0 overflow-hidden border border-border bg-card p-0 shadow-lg",
            "!inset-y-3 !right-3 !left-auto !h-[calc(100dvh-1.5rem)]",
            "w-[min(calc(100vw-1.5rem),40rem)] sm:!max-w-xl",
            "rounded-xl",
            "[&>button]:hidden",
          )}
        >
          <div className="flex h-full min-h-0 flex-col">
            <SheetHeader className="shrink-0 space-y-0 border-b border-border px-3 py-2.5 text-left">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <SheetTitle className="text-sm font-semibold leading-tight text-foreground">
                    {t("users.manageAccessTitle")}
                  </SheetTitle>
                  <SheetDescription className="truncate text-[11px] leading-tight text-muted-foreground">
                    {permissionsUser?.name
                      ? t("users.manageAccessDesc", { name: permissionsUser.name })
                      : t("users.manageAccessDesc", { name: "" })}
                  </SheetDescription>
                </div>
                <SheetClose asChild>
                  <button
                    type="button"
                    className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={t("common.close")}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </SheetClose>
              </div>
            </SheetHeader>
            {permissionsLoading ? (
              <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
                <PermissionsListSkeleton />
              </div>
            ) : (
              <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 py-3">
                <section className="space-y-2">
                  <h3 className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    {t("staff.modulesHeading")}
                  </h3>
                  <RbacPermissionsMatrix
                    permissions={permissionsRbac}
                    onChange={setPermissionsRbac}
                  />
                </section>
                <section className="space-y-2">
                  <h3 className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    {t("staff.extrasHeading")}
                  </h3>
                  <BinaryPermissionsList
                    values={permissionsBinary}
                    onChange={setPermissionsBinary}
                    keys={BINARY_STAFF_PERMISSIONS}
                  />
                </section>
              </div>
            )}
            <SheetFooter className="shrink-0 flex-row justify-end gap-2 border-t border-border px-3 py-2.5">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPermissionsUser(null)}
              >
                {t("common.cancel")}
              </Button>
              <Button
                size="sm"
                onClick={() => void savePermissions()}
                loading={permissionsSaving}
                disabled={permissionsLoading}
              >
                {t("users.savePermissions")}
              </Button>
            </SheetFooter>
          </div>
        </SheetContent>
      </Sheet>

      <Dialog open={!!credentials} onOpenChange={(open) => !open && setCredentials(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("users.loginCredentialsTitle")}</DialogTitle>
            <DialogDescription>{t("users.loginCredentialsHint")}</DialogDescription>
          </DialogHeader>
          {credentials && (
            <div className="space-y-3 rounded-lg border border-border bg-muted/40 p-4 text-sm">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    {t("users.fieldLogin")}
                  </p>
                  <p className="font-mono text-sm font-semibold tabular-nums text-foreground">
                    {credentials.login}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 w-8 p-0"
                  aria-label={t("users.fieldLogin")}
                  onClick={() => void copyText(credentials.login, t("users.fieldLogin"))}
                >
                  <Copy className="h-3.5 w-3.5" />
                </Button>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    {t("auth.password")}
                  </p>
                  <p className="font-mono text-sm font-semibold text-foreground">
                    {credentials.password}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 w-8 p-0"
                  aria-label={t("auth.password")}
                  onClick={() => void copyText(credentials.password, t("auth.password"))}
                >
                  <Copy className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button onClick={() => setCredentials(null)}>{t("common.done")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  )
}

function PermissionsListSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true">
      <div className="space-y-2">
        <Skeleton className="h-2.5 w-20" />
        <Skeleton className="h-56 w-full rounded-lg" />
      </div>
      <div className="space-y-2">
        <Skeleton className="h-2.5 w-24" />
        <div className="divide-y divide-border/70 rounded-lg border border-border">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex items-center justify-between gap-3 px-2.5 py-2">
              <div className="space-y-1.5">
                <Skeleton className="h-3 w-36" />
                <Skeleton className="h-2.5 w-48" />
              </div>
              <Skeleton className="h-[18px] w-[30px] rounded-full" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function UserFormFields({
  form,
  setForm,
  creatableRoleKeys,
  orgRoles,
  loginSuggestions,
  loadingSuggestions,
  lockRole,
}: {
  form: { name: string; login: string; email: string; roleKey: string; teaches: boolean }
  setForm: Dispatch<
    SetStateAction<{
      name: string
      login: string
      email: string
      roleKey: string
      teaches: boolean
    }>
  >
  creatableRoleKeys: StaffRoleKey[]
  orgRoles: OrgRole[]
  loginSuggestions: string[]
  loadingSuggestions: boolean
  lockRole?: boolean
}) {
  const { t } = useI18n()
  const customRoles = orgRoles.filter((r) => !r.isPreset && r.key !== "owner")
  const roleHintKey = `users.roleHint.${form.roleKey}`
  const roleHint = t(roleHintKey)
  return (
    <div className="space-y-3 py-2">
      <div>
        <Label>{t("users.fieldName")}</Label>
        <Input
          value={form.name}
          onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
          placeholder={t("users.fieldNamePh")}
          className="mt-1"
        />
      </div>
      <div>
        <Label>{t("users.fieldLogin")}</Label>
        <Input
          value={form.login}
          onChange={(e) => setForm((p) => ({ ...p, login: e.target.value }))}
          placeholder={t("users.fieldLoginPh")}
          className="mt-1 font-mono text-sm"
        />
        {loadingSuggestions && (
          <p className="mt-1 text-[11px] text-muted-foreground">{t("users.suggestingLogins")}</p>
        )}
        {loginSuggestions.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {loginSuggestions.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => setForm((p) => ({ ...p, login: suggestion }))}
                className="rounded-md bg-muted px-2 py-0.5 font-mono text-[11px] font-medium text-foreground transition-colors hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {suggestion}
              </button>
            ))}
          </div>
        )}
      </div>
      <div>
        <Label>{t("users.fieldEmailOptional")}</Label>
        <Input
          type="email"
          value={form.email}
          onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
          placeholder={t("users.fieldEmailPh")}
          className="mt-1"
        />
      </div>
      <div>
        <Label>{t("users.fieldRole")}</Label>
        <Select
          value={form.roleKey}
          disabled={lockRole}
          onValueChange={(v) => {
            const matched = orgRoles.find((r) => r.key === v)
            setForm((p) => ({
              ...p,
              roleKey: v,
              teaches:
                matched?.teachesDefault === true || v === "teacher" ? true : p.teaches,
            }))
          }}
        >
          <SelectTrigger className="mt-1">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {creatableRoleKeys.map((role) => (
              <SelectItem key={role} value={role}>
                {t(ROLE_KEY_META[role].labelKey)}
              </SelectItem>
            ))}
            {customRoles.map((role) => (
              <SelectItem key={role.id} value={role.key}>
                {role.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {roleHint !== roleHintKey ? (
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">{roleHint}</p>
        ) : null}
      </div>
      <label className="flex items-start gap-3 rounded-lg border border-border bg-muted/40 px-3 py-2.5">
        <Checkbox
          checked={form.teaches}
          onCheckedChange={(v) => setForm((p) => ({ ...p, teaches: v === true }))}
          className="mt-0.5"
        />
        <span>
          <span className="block text-sm font-medium text-foreground">{t("staff.teaches")}</span>
          <span className="mt-0.5 block text-[11px] leading-relaxed text-muted-foreground">
            {t("staff.teachesHint")}
          </span>
        </span>
      </label>
    </div>
  )
}
