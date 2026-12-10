"use client"

import { useEffect, useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { X } from "lucide-react"
import { rolesApi, type OrgRole } from "@/lib/api"
import { RbacPermissionsMatrix } from "@/components/admin/access-permissions-editor"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { useToast } from "@/hooks/use-toast"
import { cn } from "@/lib/utils"
import { Skeleton } from "@/components/ui/skeleton"

const COPY_FROM_OPTIONS: Array<{ key: string; labelKey: string }> = [
  { key: "teacher", labelKey: "users.roleTeacher" },
  { key: "administrator", labelKey: "users.roleAdministrator" },
  { key: "accountant", labelKey: "users.roleAccountant" },
  { key: "sales", labelKey: "users.roleSales" },
  { key: "director", labelKey: "users.roleDirector" },
]

interface RolesEditorDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  roles: OrgRole[]
  onSaved: () => void
}

export function RolesEditorDialog({
  open,
  onOpenChange,
  roles,
  onSaved,
}: RolesEditorDialogProps) {
  const { t } = useI18n()
  const { toast } = useToast()
  const customRoles = useMemo(() => roles.filter((r) => !r.isPreset), [roles])
  const [mode, setMode] = useState<"list" | "create" | "edit">("list")
  const [editId, setEditId] = useState<string | null>(null)
  const [name, setName] = useState("")
  const [copyFromKey, setCopyFromKey] = useState<string>("teacher")
  const [teachesDefault, setTeachesDefault] = useState(false)
  const [permissions, setPermissions] = useState<string[]>([])
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) {
      setMode("list")
      setEditId(null)
      setName("")
      setCopyFromKey("teacher")
      setTeachesDefault(false)
      setPermissions([])
    }
  }, [open])

  const startCreate = () => {
    const source = roles.find((r) => r.key === copyFromKey)
    setMode("create")
    setEditId(null)
    setName("")
    setTeachesDefault(source?.teachesDefault === true || copyFromKey === "teacher")
    setPermissions([...(source?.permissions ?? [])])
  }

  const startEdit = (role: OrgRole) => {
    setMode("edit")
    setEditId(role.id)
    setName(role.name)
    setTeachesDefault(role.teachesDefault === true)
    setPermissions([...(role.permissions ?? [])])
  }

  const save = async () => {
    if (!name.trim()) {
      toast({ title: t("staff.roleNameRequired"), variant: "destructive" })
      return
    }
    setSaving(true)
    try {
      if (mode === "create") {
        await rolesApi.create({
          name: name.trim(),
          copyFromKey,
          permissions,
          teachesDefault,
        })
        toast({ title: t("staff.roleCreated") })
      } else if (mode === "edit" && editId) {
        await rolesApi.update(editId, {
          name: name.trim(),
          permissions,
          teachesDefault,
        })
        toast({ title: t("staff.roleUpdated") })
      }
      onSaved()
      setMode("list")
    } catch (err) {
      toast({
        title: t("staff.roleSaveError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setSaving(false)
    }
  }

  const title =
    mode === "list"
      ? t("staff.rolesTitle")
      : mode === "create"
        ? t("staff.newRole")
        : t("common.edit")

  const description =
    mode === "list"
      ? t("staff.rolesDesc")
      : t("staff.scopeHint")

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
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
                  {title}
                </SheetTitle>
                <SheetDescription className="truncate text-[11px] leading-tight text-muted-foreground">
                  {description}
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

          <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
            {mode === "list" ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-[140px] flex-1">
                    <Label className="text-xs text-muted-foreground">{t("staff.copyFrom")}</Label>
                    <Select value={copyFromKey} onValueChange={setCopyFromKey}>
                      <SelectTrigger className="mt-1 h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {COPY_FROM_OPTIONS.map((opt) => (
                          <SelectItem key={opt.key} value={opt.key}>
                            {t(opt.labelKey)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Button size="sm" className="h-9" onClick={startCreate}>
                    {t("staff.newRole")}
                  </Button>
                </div>

                {customRoles.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border bg-muted/20 px-3 py-8 text-center text-sm text-muted-foreground">
                    {t("staff.noCustomRoles")}
                  </p>
                ) : (
                  <ul className="divide-y divide-border/70 rounded-lg border border-border">
                    {customRoles.map((role) => (
                      <li
                        key={role.id}
                        className="flex items-center justify-between gap-3 px-2.5 py-2"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-foreground">{role.name}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {role.teachesDefault ? t("staff.teaches") : t("staff.noTeaches")}
                            {" · "}
                            {t("staff.permCount", { n: role.permissions?.length ?? 0 })}
                          </p>
                        </div>
                        <Button variant="outline" size="sm" onClick={() => startEdit(role)}>
                          {t("common.edit")}
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <Label className="text-xs text-muted-foreground">{t("staff.roleName")}</Label>
                  <Input
                    className="mt-1 h-9"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t("staff.roleNamePh")}
                  />
                </div>
                <label className="flex items-start gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2.5">
                  <Checkbox
                    checked={teachesDefault}
                    onCheckedChange={(v) => setTeachesDefault(v === true)}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="block text-sm font-medium text-foreground">
                      {t("staff.teaches")}
                    </span>
                    <span className="mt-0.5 block text-[11px] text-muted-foreground">
                      {t("staff.teachesHint")}
                    </span>
                  </span>
                </label>

                <div>
                  <p className="mb-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    {t("staff.module")}
                  </p>
                  <RbacPermissionsMatrix
                    permissions={permissions}
                    onChange={setPermissions}
                  />
                </div>
              </div>
            )}
          </div>

          <SheetFooter className="shrink-0 flex-row justify-end gap-2 border-t border-border px-3 py-2.5">
            {mode === "list" ? (
              <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                {t("common.close")}
              </Button>
            ) : (
              <>
                <Button variant="outline" size="sm" onClick={() => setMode("list")}>
                  {t("common.back")}
                </Button>
                <Button size="sm" loading={saving} onClick={() => void save()}>
                  {t("common.save")}
                </Button>
              </>
            )}
          </SheetFooter>
        </div>
      </SheetContent>
    </Sheet>
  )
}

/** Kept for callers that still import a skeleton placeholder. */
export function RolesEditorSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true">
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-40 w-full" />
    </div>
  )
}
