"use client"

import { useState } from "react"
import { Check, ChevronDown, Plus } from "lucide-react"
import { useBranch } from "@/lib/branch-context"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { useAuth, isAdminType } from "@/lib/auth-context"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"

export function BranchSwitcher({ className }: { className?: string }) {
  const { t } = useI18n()
  const { user } = useAuth()
  const {
    branches,
    activeBranch,
    loading,
    setBranch,
    createBranch,
  } = useBranch()
  const canManage = Boolean(user && isAdminType(user.type))

  const [createOpen, setCreateOpen] = useState(false)
  const [name, setName] = useState("")
  const [address, setAddress] = useState("")
  const [phone, setPhone] = useState("")
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const openCreate = () => {
    setName("")
    setAddress("")
    setPhone("")
    setFormError(null)
    setCreateOpen(true)
  }

  const submitCreate = async () => {
    const trimmed = name.trim()
    if (!trimmed) {
      setFormError(t("branch.error.nameRequired"))
      return
    }
    setSaving(true)
    setFormError(null)
    try {
      await createBranch({
        name: trimmed,
        address: address.trim() || undefined,
        phone: phone.trim() || undefined,
      })
      setCreateOpen(false)
    } catch {
      setFormError(t("branch.error.save"))
    } finally {
      setSaving(false)
    }
  }

  const label = activeBranch?.name ?? (loading ? "…" : t("branch.label"))

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={t("branch.label")}
            className={cn(
              "inline-flex h-9 max-w-[12rem] cursor-pointer items-center gap-2 rounded-md border border-input bg-transparent px-3 text-sm font-medium text-slate-800 shadow-xs transition-[color,box-shadow] duration-150",
              "hover:bg-slate-50",
              "focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
              className,
            )}
          >
            <span className="min-w-0 flex-1 truncate text-left">{label}</span>
            <ChevronDown className="h-4 w-4 shrink-0 opacity-50" aria-hidden />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="min-w-[12rem] w-[var(--radix-dropdown-menu-trigger-width)] rounded-md border border-border bg-popover p-1 shadow-md"
        >
          <DropdownMenuLabel className="px-2 py-1.5 text-xs font-medium text-muted-foreground">
            {t("branch.label")}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {branches.map((branch) => {
            const active = branch.id === activeBranch?.id
            return (
              <DropdownMenuItem
                key={branch.id}
                className="cursor-pointer gap-2 rounded-sm px-2 py-1.5 text-sm"
                disabled={active}
                onSelect={() => setBranch(branch.id)}
              >
                <span className="flex-1 truncate">{branch.name}</span>
                {active ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
                ) : null}
              </DropdownMenuItem>
            )
          })}
          {canManage ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="cursor-pointer gap-2 rounded-sm px-2 py-1.5 text-sm"
                onSelect={(e) => {
                  e.preventDefault()
                  openCreate()
                }}
              >
                <Plus className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                <span>{t("branch.add")}</span>
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("branch.createTitle")}</DialogTitle>
            <DialogDescription>{t("branch.createDesc")}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 py-1">
            <div className="grid gap-1.5">
              <Label htmlFor="branch-name">{t("branch.field.name")}</Label>
              <Input
                id="branch-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={120}
                autoFocus
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="branch-address">{t("branch.field.address")}</Label>
              <Input
                id="branch-address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                maxLength={300}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="branch-phone">{t("branch.field.phone")}</Label>
              <Input
                id="branch-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                maxLength={40}
              />
            </div>
            {formError ? (
              <p className="text-sm text-rose-600">{formError}</p>
            ) : null}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setCreateOpen(false)}
              disabled={saving}
            >
              {t("common.cancel")}
            </Button>
            <Button type="button" onClick={() => void submitCreate()} disabled={saving}>
              {saving ? t("common.saving") : t("branch.add")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
