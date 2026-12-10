"use client"

import { useMemo, useState } from "react"
import { CalendarDays } from "lucide-react"
import { Calendar } from "@/components/ui/calendar"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  formatDateDisplay,
  formatDateString,
  formatDateTimeString,
  parseDateString,
  parseDateTimeString,
} from "@/lib/date-string"
import { cn } from "@/lib/utils"

type Granularity = "day" | "minute"
type Variant = "icon" | "field"

type AppDatePickerProps = {
  value: string
  onChange: (value: string) => void
  /** `day` → `YYYY-MM-DD`; `minute` → `YYYY-MM-DDTHH:mm`. */
  granularity?: Granularity
  /** `icon` = calendar button; `field` = full-width input-like control. */
  variant?: Variant
  size?: "default" | "sm"
  label?: string
  id?: string
  className?: string
  isDisabled?: boolean
  min?: string
  max?: string
  showValue?: boolean
  "aria-label"?: string
}

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

export function AppDatePicker({
  value,
  onChange,
  granularity = "day",
  variant = "icon",
  size = "default",
  label,
  id,
  className,
  isDisabled,
  min,
  max,
  showValue = true,
  "aria-label": ariaLabel,
}: AppDatePickerProps) {
  const [open, setOpen] = useState(false)
  const withTime = granularity === "minute"
  const selected = withTime ? parseDateTimeString(value) : parseDateString(value)
  const minDate = parseDateString(min)
  const maxDate = parseDateString(max)
  const display = formatDateDisplay(value, withTime)
  const a11y = ariaLabel ?? label ?? "Date"
  const compact = size === "sm"
  const now = useMemo(() => new Date(), [])
  const startMonth = useMemo(
    () => new Date(now.getFullYear() - 3, 0, 1),
    [now],
  )
  const endMonth = useMemo(
    () => new Date(now.getFullYear() + 1, 11, 31),
    [now],
  )

  const timeValue = useMemo(() => {
    const d = parseDateTimeString(value)
    if (!d) return "10:00"
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
  }, [value])

  const disabledMatcher = useMemo(() => {
    if (!minDate && !maxDate) return undefined
    return (date: Date) => {
      const day = startOfDay(date).getTime()
      if (minDate && day < startOfDay(minDate).getTime()) return true
      if (maxDate && day > startOfDay(maxDate).getTime()) return true
      return false
    }
  }, [minDate, maxDate])

  const pickDay = (date: Date | undefined) => {
    if (!date) {
      onChange("")
      return
    }
    if (!withTime) {
      onChange(formatDateString(date))
      setOpen(false)
      return
    }
    const [hh, mm] = timeValue.split(":").map(Number)
    const next = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hh || 0, mm || 0)
    onChange(formatDateTimeString(next))
  }

  const pickTime = (nextTime: string) => {
    const base = selected ?? new Date()
    const [hh, mm] = nextTime.split(":").map(Number)
    const next = new Date(
      base.getFullYear(),
      base.getMonth(),
      base.getDate(),
      Number.isFinite(hh) ? hh : 0,
      Number.isFinite(mm) ? mm : 0,
    )
    onChange(formatDateTimeString(next))
  }

  const calendar = (
    <>
      <Calendar
        mode="single"
        selected={selected}
        onSelect={pickDay}
        disabled={disabledMatcher}
        captionLayout="dropdown"
        startMonth={startMonth}
        endMonth={endMonth}
        defaultMonth={selected ?? now}
      />
      {withTime ? (
        <div className="border-t border-border px-3 py-2.5">
          <Label htmlFor={`${id ?? "date"}-time`} className="text-xs text-muted-foreground">
            Time
          </Label>
          <Input
            id={`${id ?? "date"}-time`}
            type="time"
            value={timeValue}
            onChange={(e) => pickTime(e.target.value)}
            className="mt-1 h-9"
          />
        </div>
      ) : null}
    </>
  )

  if (variant === "field") {
    return (
      <div className={cn("min-w-0 w-full", className)}>
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button
              id={id}
              type="button"
              disabled={isDisabled}
              aria-label={a11y}
              className={cn(
                "flex w-full min-w-0 cursor-pointer items-center gap-2 border bg-white text-left transition-colors",
                "hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900",
                "disabled:cursor-not-allowed disabled:opacity-60",
                compact
                  ? "h-8 min-h-8 rounded-md border-[#E8ECF1] px-2.5 py-0 text-xs shadow-none"
                  : "h-9 rounded-md border-input px-3 text-sm shadow-xs",
                open && "border-slate-900",
              )}
            >
              <span
                className={cn(
                  "min-w-0 flex-1 truncate tabular-nums",
                  display ? "font-medium text-slate-900" : "text-slate-500",
                )}
              >
                {display || a11y}
              </span>
              <CalendarDays
                className={cn("shrink-0 text-slate-400", compact ? "h-3.5 w-3.5" : "h-4 w-4")}
                strokeWidth={1.75}
                aria-hidden
              />
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-auto border-border p-0 shadow-md">
            {calendar}
          </PopoverContent>
        </Popover>
      </div>
    )
  }

  return (
    <div className={cn("inline-flex max-w-full items-center gap-2", className)}>
      {showValue && display ? (
        <span className="min-w-0 truncate text-sm font-medium tabular-nums text-foreground">
          {display}
        </span>
      ) : null}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            id={id}
            type="button"
            disabled={isDisabled}
            aria-label={a11y}
            className={cn(
              "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-input bg-background text-slate-500 shadow-xs transition-colors",
              "hover:bg-slate-50 hover:text-slate-800",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              "disabled:pointer-events-none disabled:opacity-50",
            )}
          >
            <CalendarDays className="h-4 w-4" strokeWidth={1.75} aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto border-border p-0 shadow-md">
          {calendar}
        </PopoverContent>
      </Popover>
    </div>
  )
}
