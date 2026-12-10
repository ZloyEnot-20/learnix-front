"use client"

import { Check, X } from "lucide-react"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { cn } from "@/lib/utils"
import {
  RBAC_ACTIONS,
  RBAC_MODULES,
  setScope,
  scopeFor,
  type RbacScope,
} from "@/lib/rbac-catalog"
import {
  BINARY_STAFF_PERMISSIONS,
  type StaffPermissionKey,
} from "@/lib/staff-permissions"

export function PermissionToggle({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-flex h-[18px] w-[30px] shrink-0 items-center rounded-full transition-colors duration-200",
        checked ? "bg-primary" : "bg-muted-foreground/35",
      )}
    >
      <span
        className={cn(
          "absolute flex h-3.5 w-3.5 items-center justify-center rounded-full bg-card shadow-sm transition-transform duration-200",
          checked ? "translate-x-[14px]" : "translate-x-[2px]",
        )}
      >
        {checked ? (
          <Check className="h-2.5 w-2.5 stroke-[2.5] text-primary" />
        ) : (
          <X className="h-2.5 w-2.5 stroke-[2.5] text-muted-foreground" />
        )}
      </span>
    </span>
  )
}

export function RbacPermissionsMatrix({
  permissions,
  onChange,
  className,
}: {
  permissions: string[]
  onChange: (next: string[]) => void
  className?: string
}) {
  const { t } = useI18n()

  const cycleScope = (module: string, action: string) => {
    const current = scopeFor(permissions, module, action)
    const next: RbacScope =
      current === "none" ? "own" : current === "own" ? "all" : "none"
    onChange(setScope(permissions, module, action, next))
  }

  return (
    <div className={cn("space-y-2", className)}>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[480px] text-left text-xs">
          <thead>
            <tr className="border-b border-border bg-muted/40 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              <th className="px-2.5 py-2">{t("staff.module")}</th>
              {RBAC_ACTIONS.map((action) => (
                <th key={action} className="px-1.5 py-2 text-center">
                  {t(`staff.action.${action}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {RBAC_MODULES.map((module) => (
              <tr key={module} className="border-b border-border/70 last:border-b-0">
                <td className="px-2.5 py-1.5 text-[12px] font-medium text-foreground">
                  {t(`staff.module.${module}`)}
                </td>
                {RBAC_ACTIONS.map((action) => {
                  const scope = scopeFor(permissions, module, action)
                  return (
                    <td key={action} className="px-1.5 py-1 text-center">
                      <button
                        type="button"
                        onClick={() => cycleScope(module, action)}
                        className={cn(
                          "min-w-[2.75rem] rounded-md px-1.5 py-1 text-[11px] font-semibold transition-colors",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          scope === "all" && "bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-200/80",
                          scope === "own" && "bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200/80",
                          scope === "none" && "bg-muted/60 text-muted-foreground hover:bg-muted",
                        )}
                      >
                        {scope === "all"
                          ? t("staff.scope.all")
                          : scope === "own"
                            ? t("staff.scope.own")
                            : "—"}
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-muted-foreground">{t("staff.scopeHint")}</p>
    </div>
  )
}

export function BinaryPermissionsList({
  values,
  onChange,
  keys = BINARY_STAFF_PERMISSIONS,
  className,
}: {
  values: Partial<Record<StaffPermissionKey, boolean>>
  onChange: (next: Partial<Record<StaffPermissionKey, boolean>>) => void
  keys?: readonly StaffPermissionKey[]
  className?: string
}) {
  const { t } = useI18n()

  return (
    <ul className={cn("divide-y divide-border/70 rounded-lg border border-border", className)}>
      {keys.map((key) => {
        const label = t(`staffPerm.${key}.label`)
        const checked = values[key] === true
        return (
          <li key={key}>
            <button
              type="button"
              onClick={() => onChange({ ...values, [key]: !checked })}
              className="flex w-full cursor-pointer items-center justify-between gap-3 px-2.5 py-2 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-pressed={checked}
              aria-label={
                checked ? t("users.denyAria", { label }) : t("users.grantAria", { label })
              }
            >
              <span className="min-w-0">
                <span className="block text-[12px] font-medium leading-snug text-foreground">
                  {label}
                </span>
                <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">
                  {t(`staffPerm.${key}.description`)}
                </span>
              </span>
              <PermissionToggle checked={checked} />
            </button>
          </li>
        )
      })}
    </ul>
  )
}
