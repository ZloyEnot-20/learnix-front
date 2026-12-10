"use client"

import { useState } from "react"
import { Check, ChevronsUpDown, X } from "lucide-react"
import { Label } from "@/components/ui/label"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import type { Student } from "@/lib/admin-storage"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { cn } from "@/lib/utils"

export function StudentCombobox({
  id,
  label,
  students,
  groupNameById,
  value,
  onChange,
  disabled = false,
  size = "default",
  hideLabel = false,
  placeholder,
}: {
  id: string
  label: string
  students: Student[]
  groupNameById: Map<string, string>
  value: string
  onChange: (id: string) => void
  disabled?: boolean
  size?: "default" | "sm"
  hideLabel?: boolean
  placeholder?: string
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const selected = students.find((s) => s.id === value)
  const isDisabled = disabled || students.length === 0
  const compact = size === "sm"
  const emptyText =
    placeholder ??
    (students.length === 0
      ? t("bot.noStudents")
      : compact
        ? t("expenses.incomeStudentPh")
        : t("bot.searchStudent"))

  return (
    <div className={cn(hideLabel ? "min-w-0" : "space-y-1.5")}>
      {hideLabel ? null : <Label htmlFor={id}>{label}</Label>}
      <div className="relative min-w-0">
        <Popover modal open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button
              id={id}
              type="button"
              role="combobox"
              aria-expanded={open}
              aria-label={hideLabel ? label : undefined}
              disabled={isDisabled}
              className={cn(
                "relative flex w-full min-w-0 cursor-pointer items-center gap-2 border bg-white text-left transition-colors",
                "hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900",
                "disabled:cursor-not-allowed disabled:opacity-60",
                compact
                  ? "h-8 min-h-8 rounded-md border-[#E8ECF1] px-2.5 py-0 text-xs shadow-none"
                  : "h-11 px-3 text-sm",
                selected ? (compact ? "pr-14" : "pr-16") : compact ? "pr-8" : "pr-9",
                open ? "border-slate-900" : compact ? "border-[#E8ECF1]" : "border-slate-200",
              )}
            >
              <span className="min-w-0 flex-1 truncate">
                {selected ? (
                  <span className={cn("font-medium text-slate-900", compact && "text-xs")}>
                    {selected.name}
                  </span>
                ) : (
                  <span className="truncate text-slate-500">{emptyText}</span>
                )}
              </span>
              <ChevronsUpDown
                className={cn(
                  "pointer-events-none absolute top-1/2 -translate-y-1/2 text-slate-400",
                  compact ? "right-2 h-3.5 w-3.5" : "right-3 h-4 w-4",
                )}
                aria-hidden="true"
              />
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            className="w-[var(--radix-popover-trigger-width)] min-w-[220px] p-0"
            onOpenAutoFocus={(e) => e.preventDefault()}
          >
            <Command>
              <CommandInput placeholder={t("bot.searchStudentPlaceholder")} />
              <CommandList>
                <CommandEmpty>{t("bot.studentNotFound")}</CommandEmpty>
                <CommandGroup>
                  {students.map((s) => {
                    const groupName = s.groupId ? groupNameById.get(s.groupId) : null
                    return (
                      <CommandItem
                        key={s.id}
                        value={`${s.name} ${s.login} ${groupName ?? ""}`}
                        onSelect={() => {
                          onChange(s.id === value ? "" : s.id)
                          setOpen(false)
                        }}
                        className="cursor-pointer"
                      >
                        <span className="min-w-0 flex-1 truncate">
                          <span className="font-medium">{s.name}</span>
                          <span className="ml-2 text-xs text-slate-500">
                            {s.login}
                            {groupName ? ` · ${groupName}` : ""}
                          </span>
                        </span>
                        <Check
                          className={cn(
                            "h-4 w-4 shrink-0",
                            value === s.id ? "opacity-100" : "opacity-0",
                          )}
                          aria-hidden="true"
                        />
                      </CommandItem>
                    )
                  })}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
        {selected ? (
          <button
            type="button"
            aria-label={t("bot.clearStudent")}
            className={cn(
              "absolute top-1/2 z-10 -translate-y-1/2 cursor-pointer text-slate-400 hover:text-slate-700",
              compact ? "right-7 p-0.5" : "right-9 p-1",
            )}
            onClick={() => onChange("")}
          >
            <X className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} />
          </button>
        ) : null}
      </div>
    </div>
  )
}
