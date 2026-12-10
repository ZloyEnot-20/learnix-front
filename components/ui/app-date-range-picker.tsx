"use client"

import { useState } from "react"
import type { DateRange } from "react-day-picker"
import { Calendar as CalendarIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { formatDateDisplay, formatDateString, parseDateString } from "@/lib/date-string"
import { cn } from "@/lib/utils"

type AppDateRangePickerProps = {
  from: string
  to: string
  onChange: (next: { from: string; to: string }) => void
  label?: string
  className?: string
  isDisabled?: boolean
  placeholder?: string
  "aria-label"?: string
}

export function AppDateRangePicker({
  from,
  to,
  onChange,
  label,
  className,
  isDisabled,
  placeholder = "Pick a date",
  "aria-label": ariaLabel,
}: AppDateRangePickerProps) {
  const [open, setOpen] = useState(false)

  const fromDate = parseDateString(from)
  const toDate = parseDateString(to)
  const selected: DateRange | undefined =
    fromDate || toDate ? { from: fromDate, to: toDate } : undefined
  const a11y = ariaLabel ?? label ?? "Date range"

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          disabled={isDisabled}
          aria-label={a11y}
          data-empty={!fromDate}
          className={cn(
            "h-9 w-full justify-start text-left font-normal",
            !fromDate && "text-muted-foreground",
            className,
          )}
        >
          <CalendarIcon className="mr-2 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden />
          {fromDate ? (
            toDate ? (
              <span className="truncate tabular-nums">
                {formatDateDisplay(from)} – {formatDateDisplay(to)}
              </span>
            ) : (
              <span className="truncate tabular-nums">{formatDateDisplay(from)}</span>
            )
          ) : (
            <span>{placeholder}</span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto border-border p-0 shadow-md" align="start">
        <Calendar
          mode="range"
          numberOfMonths={1}
          selected={selected}
          defaultMonth={fromDate ?? toDate}
          onSelect={(range) => {
            onChange({
              from: range?.from ? formatDateString(range.from) : "",
              to: range?.to ? formatDateString(range.to) : "",
            })
            if (range?.from && range?.to) setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}
