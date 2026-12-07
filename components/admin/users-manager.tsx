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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Check,
  Copy,
  EllipsisVertical,
  GraduationCap,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  UserCog,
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
  STAFF_PERMISSION_CATALOG,
  staffPermissionsByCategory,
  type StaffPermissionKey,
} from "@/lib/staff-permissions"

/** Preset keys selectable when creating staff. */
type StaffRoleKey =
  | "super_admin"
  | "director"
  | "administrator"
  | "accountant"
  | "sales"
  | "teacher"

const ROLE_KEY_META: Record<
  StaffRoleKey,
  { labelKey: string; badge: string; icon: typeof ShieldCheck }
> = {
  super_admin: {
    labelKey: "users.roleSuperAdmin",
    badge: "border-amber-200 bg-amber-50 text-amber-800",
    icon: ShieldCheck,
  },
  director: {
    labelKey: "users.roleDirector",
    badge: "border-indigo-200 bg-indigo-50 text-indigo-800",
    icon: ShieldCheck,
  },
  administrator: {
    labelKey: "users.roleAdministrator",
    badge: "border-rose-200 bg-rose-50 text-rose-800",
    icon: ShieldCheck,
  },
  accountant: {
    labelKey: "users.roleAccountant",
    badge: "border-emerald-200 bg-emerald-50 text-emerald-800",
    icon: Shield,
  },
  sales: {
    labelKey: "users.roleSales",
    badge: "border-sky-200 bg-sky-50 text-sky-800",
    icon: UserPlus,
  },
  teacher: {
    labelKey: "users.roleTeacher",
    badge: "border-violet-200 bg-violet-50 text-violet-800",
    icon: GraduationCap,
  },
}

const TYPE_META: Record<
  StaffType,
  { labelKey: string; badge: string; icon: typeof ShieldCheck }
> = {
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
  const [permissionsDraft, setPermissionsDraft] = useState<Record<StaffPermissionKey, boolean>>(
    {} as Record<StaffPermissionKey, boolean>,
  )
  const [permissionsLoading, setPermissionsLoading] = useState(false)
  const [permissionsSaving, setPermissionsSaving] = useState(false)

  const [loginSuggestions, setLoginSuggestions] = useState<string[]>([])
  const [loadingSuggestions, setLoadingSuggestions] = useState(false)

  const [form, setForm] = useState({
    name: "",
    login: "",
    email: "",
    roleKey: "teacher" as StaffRoleKey,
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
      setOrgRoles(roles.filter((r) => r.isPreset))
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
    setForm({ name: "", login: "", email: "", roleKey: "teacher" })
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
      if (typeFilter !== "all" && u.type !== typeFilter) return false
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
      const res = await usersApi.create({
        name: form.name.trim(),
        login: form.login.trim().toLowerCase(),
        roleKey: form.roleKey,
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
      if (targetRole && editUser.roleId !== targetRole.id && form.roleKey !== "super_admin") {
        await usersApi.assignRole(editUser.id, { roleId: targetRole.id })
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
    })
  }

  const openPermissions = async (user: StaffUser) => {
    setPermissionsUser(user)
    setPermissionsLoading(true)
    try {
      const fresh = await usersApi.get(user.id)
      // Prefer legacyPermissions; also accept catalog keys left in `permissions` (older API).
      const granted = new Set<string>([
        ...(fresh.legacyPermissions ?? []),
        ...(fresh.permissions ?? []).filter((p) =>
          STAFF_PERMISSION_CATALOG.some((item) => item.key === p),
        ),
      ])
      const draft = {} as Record<StaffPermissionKey, boolean>
      for (const item of STAFF_PERMISSION_CATALOG) {
        draft[item.key] = granted.has(item.key)
      }
      setPermissionsDraft(draft)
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
      const permissions = STAFF_PERMISSION_CATALOG.filter((p) => permissionsDraft[p.key]).map(
        (p) => p.key,
      )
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

  if (loading) return <TableSkeleton rows={5} columns={5} />

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid flex-1 gap-3 sm:grid-cols-3">
          <StatCard label={t("users.statTotalStaff")} value={counts.total} icon={UserCog} />
          <StatCard label={t("users.statAdmins")} value={counts.admins} icon={ShieldCheck} accent="rose" />
          <StatCard label={t("users.statTeachers")} value={counts.teachers} icon={GraduationCap} accent="violet" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setRefreshing(true)
              void refresh(true)
            }}
            loading={refreshing}
          >
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            {t("common.refresh")}
          </Button>
          <Button
            className="bg-slate-900 hover:bg-slate-800"
            onClick={() => {
              resetForm()
              setShowCreate(true)
            }}
          >
            <Plus className="mr-2 h-4 w-4" />
            {t("users.addUser")}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("users.searchStaffPlaceholder")}
            className="pl-9"
          />
        </div>
        <Select value={typeFilter} onValueChange={(v) => setTypeFilter(v as typeof typeFilter)}>
          <SelectTrigger className="w-[160px]">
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

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-12 text-center">
          <UserCog className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-2 font-medium text-slate-900">{t("users.emptyTitle")}</p>
          <p className="text-sm text-slate-500">{t("users.emptyHint")}</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-[11px] uppercase tracking-wider text-slate-500">
                <th className="px-3 py-3 font-semibold">{t("users.colUser")}</th>
                <th className="px-3 py-3 font-semibold">{t("users.colLogin")}</th>
                <th className="px-3 py-3 font-semibold">{t("users.colEmail")}</th>
                <th className="px-3 py-3 font-semibold">{t("users.colRole")}</th>
                {orgAdmin && <th className="px-3 py-3 font-semibold">{t("users.colAccess")}</th>}
                <th className="px-3 py-3 font-semibold text-right">{t("users.colActions")}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((user) => {
                const meta = roleDisplay(user)
                const RoleIcon = meta.icon
                const isSelf = user.id === actorId
                const isTeacher = user.type === "teacher" || user.role?.key === "teacher"
                const canToggleTeacher =
                  !isSelf && user.type !== "super_admin" && (user.type === "teacher" || user.type === "admin")

                const canManagePermissions =
                  orgAdmin && !isSelf && user.type !== "super_admin"

                return (
                  <tr key={user.id} className="border-b border-slate-100 hover:bg-slate-50/80">
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-600">
                          {initials(user.name)}
                        </span>
                        <div>
                          <p className="font-medium text-slate-900">{user.name}</p>
                          {isSelf && <p className="text-[11px] text-slate-400">{t("users.you")}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 font-mono text-xs text-slate-700">{user.login}</td>
                    <td className="px-3 py-3 text-slate-600">{user.email || "—"}</td>
                    <td className="px-3 py-3">
                      <Badge variant="outline" className={cn("gap-1 font-semibold", meta.badge)}>
                        <RoleIcon className="h-3 w-3" />
                        {user.role?.name ? user.role.name : t(meta.labelKey)}
                      </Badge>
                    </td>
                    {orgAdmin && (
                      <td className="px-3 py-3">
                        {extraGrantCount(user) > 0 ? (
                          <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-800">
                            {t("users.extraPermissions", { n: extraGrantCount(user) })}
                          </Badge>
                        ) : user.type === "teacher" || user.role?.key === "teacher" ? (
                          <span className="text-xs text-slate-400">{t("users.ownGroupsOnly")}</span>
                        ) : (
                          <span className="text-xs text-slate-400">{t("users.roleDefaults")}</span>
                        )}
                      </td>
                    )}
                    <td className="px-3 py-3">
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
                            <DropdownMenuItem
                              disabled={isSelf}
                              onClick={() => openEdit(user)}
                            >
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

      <Dialog open={!!permissionsUser} onOpenChange={(open) => !open && setPermissionsUser(null)}>
        <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-md">
          <DialogHeader className="space-y-1 border-b border-slate-100 px-5 py-4">
            <DialogTitle className="text-lg font-semibold text-slate-900">
              {t("users.manageAccessTitle")}
            </DialogTitle>
            <DialogDescription className="text-sm text-slate-500">
              {permissionsUser?.name
                ? t("users.manageAccessFor", { name: permissionsUser.name })
                : t("users.manageAccessDesc", { name: "" })}
            </DialogDescription>
          </DialogHeader>
          {permissionsLoading ? (
            <PermissionsListSkeleton />
          ) : (
            <div className="max-h-[min(70vh,32rem)] overflow-y-auto px-5 py-3">
              <p className="mb-3 text-[15px] font-medium text-sky-600">
                {t("users.capabilitiesHeading")}
              </p>
              <div className="space-y-4">
                {staffPermissionsByCategory().map((group) => (
                  <section key={group.category}>
                    <div className="flex items-center gap-3 py-1">
                      <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                        {t(`users.permCategory.${group.category}`)}
                      </span>
                      <span className="h-px min-w-0 flex-1 bg-slate-200" aria-hidden="true" />
                    </div>
                    <ul>
                      {group.items.map((item) => {
                        const label = t(`staffPerm.${item.key}.label`)
                        const checked = permissionsDraft[item.key] === true
                        return (
                          <li key={item.key} className="border-b border-slate-100 last:border-0">
                            <button
                              type="button"
                              onClick={() =>
                                setPermissionsDraft((prev) => ({
                                  ...prev,
                                  [item.key]: !checked,
                                }))
                              }
                              className="flex w-full cursor-pointer items-center justify-between gap-4 py-3.5 text-left transition-colors hover:bg-slate-50/80"
                              aria-pressed={checked}
                              aria-label={
                                checked
                                  ? t("users.denyAria", { label })
                                  : t("users.grantAria", { label })
                              }
                            >
                              <span className="min-w-0 text-[15px] leading-snug text-slate-900">
                                {label}
                              </span>
                              <PermissionToggle checked={checked} />
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  </section>
                ))}
              </div>
            </div>
          )}
          <DialogFooter className="border-t border-slate-100 px-5 py-3 sm:justify-end">
            <Button variant="outline" onClick={() => setPermissionsUser(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              onClick={() => void savePermissions()}
              loading={permissionsSaving}
              disabled={permissionsLoading}
            >
              {t("users.savePermissions")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!credentials} onOpenChange={(open) => !open && setCredentials(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("users.loginCredentialsTitle")}</DialogTitle>
            <DialogDescription>{t("users.loginCredentialsHint")}</DialogDescription>
          </DialogHeader>
          {credentials && (
            <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs text-slate-500">{t("users.fieldLogin")}</p>
                  <p className="font-mono font-semibold text-slate-900">{credentials.login}</p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void copyText(credentials.login, t("users.fieldLogin"))}
                >
                  <Copy className="h-3.5 w-3.5" />
                </Button>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs text-slate-500">{t("auth.password")}</p>
                  <p className="font-mono font-semibold text-slate-900">{credentials.password}</p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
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

function PermissionToggle({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-flex h-7 w-[46px] shrink-0 items-center rounded-full transition-colors duration-200",
        checked ? "bg-sky-500" : "bg-rose-400",
      )}
    >
      <span
        className={cn(
          "absolute flex h-6 w-6 items-center justify-center rounded-full bg-white shadow-sm transition-transform duration-200",
          checked ? "translate-x-[20px]" : "translate-x-[2px]",
        )}
      >
        {checked ? (
          <Check className="h-3.5 w-3.5 stroke-[2.5] text-sky-500" />
        ) : (
          <X className="h-3.5 w-3.5 stroke-[2.5] text-rose-400" />
        )}
      </span>
    </span>
  )
}

function PermissionsListSkeleton() {
  return (
    <div className="space-y-1 px-5 py-3" aria-busy="true">
      <Skeleton className="mb-2 h-4 w-40" />
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="flex items-center justify-between gap-4 py-3.5">
          <Skeleton className="h-4 w-48" />
          <Skeleton className="h-7 w-[46px] rounded-full" />
        </div>
      ))}
    </div>
  )
}

function StatCard({
  label,
  value,
  icon: Icon,
  accent,
}: {
  label: string
  value: number
  icon: typeof UserCog
  accent?: "rose" | "violet"
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs text-slate-500">{label}</p>
          <p className="text-2xl font-bold tabular-nums text-slate-900">{value}</p>
        </div>
        <span
          className={cn(
            "flex h-10 w-10 items-center justify-center rounded-xl",
            accent === "violet" && "bg-violet-50 text-violet-600",
            accent === "rose" && "bg-rose-50 text-rose-600",
            !accent && "bg-slate-100 text-slate-600",
          )}
        >
          <Icon className="h-5 w-5" />
        </span>
      </div>
    </div>
  )
}

function UserFormFields({
  form,
  setForm,
  creatableRoleKeys,
  loginSuggestions,
  loadingSuggestions,
  lockRole,
}: {
  form: { name: string; login: string; email: string; roleKey: StaffRoleKey }
  setForm: Dispatch<
    SetStateAction<{ name: string; login: string; email: string; roleKey: StaffRoleKey }>
  >
  creatableRoleKeys: StaffRoleKey[]
  loginSuggestions: string[]
  loadingSuggestions: boolean
  lockRole?: boolean
}) {
  const { t } = useI18n()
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
          <p className="mt-1 text-[11px] text-slate-400">{t("users.suggestingLogins")}</p>
        )}
        {loginSuggestions.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {loginSuggestions.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => setForm((p) => ({ ...p, login: suggestion }))}
                className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 hover:bg-slate-200"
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
          onValueChange={(v) => setForm((p) => ({ ...p, roleKey: v as StaffRoleKey }))}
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
          </SelectContent>
        </Select>
        <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
          {t(`users.roleHint.${form.roleKey}`)}
        </p>
      </div>
    </div>
  )
}
