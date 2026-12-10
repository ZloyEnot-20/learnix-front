"use client"

import { useMemo, useState } from "react"
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { orgCurrentPeriodMonth, orgWallParts, shiftPeriodMonth } from "@/lib/org-time"

/** i18n keys — avoid Intl `uz-UZ` which falls back to "M11"/"M12". */
export const MONTH_KEYS = [
  "date.month.jan",
  "date.month.feb",
  "date.month.mar",
  "date.month.apr",
  "date.month.may",
  "date.month.jun",
  "date.month.jul",
  "date.month.aug",
  "date.month.sep",
  "date.month.oct",
  "date.month.nov",
  "date.month.dec",
] as const

interface MonthPickerProps {
  /** Selected month in `YYYY-MM` format. */
  value: string
  onChange: (value: string) => void
  className?: string
  /** Show previous/next month arrows on either side of the trigger. */
  showArrows?: boolean
  "aria-label"?: string
}

function parseValue(value: string): { year: number; month: number } | null {
  const [year, month] = value.split("-").map(Number)
  if (!year || !month) return null
  return { year, month: month - 1 }
}

function toValue(year: number, month: number): string {
  return `${year}-${String(month + 1).padStart(2, "0")}`
}

export function shiftMonth(value: string, delta: number): string {
  if (!/^\d{4}-\d{2}$/.test(value)) return value
  return shiftPeriodMonth(value, delta)
}

/**
 * Branded month selector: trigger + popover (year stepper + month grid).
 * With `showArrows`, renders as one segmented control: ‹ | month | ›
 */
export function MonthPicker({ value, onChange, className, showArrows = false, ...rest }: MonthPickerProps) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const parsed = parseValue(value)
  const orgNow = orgWallParts()
  const currentPeriod = orgCurrentPeriodMonth()
  const [viewYear, setViewYear] = useState(parsed?.year ?? orgNow.year)

  const label = useMemo(() => {
    if (!parsed) return t("common.selectMonth")
    return `${t(MONTH_KEYS[parsed.month])} ${parsed.year}`
  }, [parsed, t])

  const select = (month: number) => {
    onChange(toValue(viewYear, month))
    setOpen(false)
  }

  const triggerClass = cn(
    "inline-flex items-center gap-2 bg-background px-3 text-sm font-medium text-foreground",
    "transition-[background-color,color,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
    "hover:bg-accent/60 focus:outline-none focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ring",
    "active:scale-[0.99]",
    showArrows
      ? "h-full min-w-0 flex-1 justify-center rounded-none border-0 shadow-none"
      : "h-9 rounded-md border border-input shadow-xs",
    !showArrows && className,
  )

  const picker = (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next && parsed) setViewYear(parsed.year)
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={rest["aria-label"] ?? t("common.selectMonth")}
          aria-haspopup="dialog"
          aria-expanded={open}
          className={triggerClass}
        >
          <CalendarDays className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate tabular-nums tracking-tight">{label}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align={showArrows ? "center" : "end"} className="w-[17.5rem] p-0">
        <div className="flex items-center justify-between border-b border-border px-2.5 py-2">
          <button
            type="button"
            aria-label={t("common.prevYear")}
            onClick={() => setViewYear((y) => y - 1)}
            className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97]"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="text-sm font-semibold tabular-nums tracking-tight text-foreground">
            {viewYear}
          </span>
          <button
            type="button"
            aria-label={t("common.nextYear")}
            onClick={() => setViewYear((y) => y + 1)}
            className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97]"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <div className="grid grid-cols-3 gap-1 p-2.5">
          {MONTH_KEYS.map((key, idx) => {
            const isSelected = parsed?.year === viewYear && parsed?.month === idx
            const isCurrent = currentPeriod === toValue(viewYear, idx)
            return (
              <button
                key={key}
                type="button"
                onClick={() => select(idx)}
                className={cn(
                  "rounded-md px-1 py-2 text-xs font-medium transition-[background-color,color,transform,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
                  "focus:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97]",
                  isSelected
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-foreground/80 hover:bg-accent hover:text-foreground",
                  !isSelected && isCurrent && "ring-1 ring-inset ring-border",
                )}
              >
                {t(key)}
              </button>
            )
          })}
        </div>
      </PopoverContent>
    </Popover>
  )

  if (!showArrows) return picker

  const stepBtn =
    "inline-flex h-full w-9 shrink-0 items-center justify-center text-muted-foreground transition-[background-color,color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-accent/60 hover:text-foreground focus:outline-none focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97]"

  return (
    <div
      role="group"
      aria-label={rest["aria-label"] ?? t("common.selectMonth")}
      className={cn(
        "inline-flex h-9 items-stretch overflow-hidden rounded-md border border-input bg-background shadow-xs",
        className,
      )}
    >
      <button
        type="button"
        aria-label={t("common.prevMonth")}
        onClick={() => onChange(shiftMonth(value, -1))}
        className={cn(stepBtn, "border-r border-border")}
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      {picker}
      <button
        type="button"
        aria-label={t("common.nextMonth")}
        onClick={() => onChange(shiftMonth(value, 1))}
        className={cn(stepBtn, "border-l border-border")}
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  )
}
