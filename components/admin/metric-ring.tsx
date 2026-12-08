"use client"

import { cn } from "@/lib/utils"

function defaultTone(value: number | null, invertGood = false): string {
  if (value == null) return "text-slate-400"
  if (invertGood) {
    if (value <= 15) return "text-emerald-700"
    if (value <= 35) return "text-amber-700"
    return "text-rose-700"
  }
  if (value >= 70) return "text-emerald-700"
  if (value >= 40) return "text-amber-700"
  return "text-rose-700"
}

export function MetricRing({
  label,
  value,
  color,
  track,
  invertGood = false,
  statusLabel,
  statusTone,
  displayValue,
  valueSuffix = "%",
  compact = false,
}: {
  label: string
  /** 0–100 ring fill; null keeps the ring empty. */
  value: number | null
  color: string
  track: string
  invertGood?: boolean
  statusLabel?: string
  statusTone?: string
  /** Override center/primary text (e.g. hours). */
  displayValue?: string
  valueSuffix?: string
  compact?: boolean
}) {
  const size = compact ? 40 : 52
  const stroke = compact ? 4 : 5
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const pct = value == null ? 0 : Math.max(0, Math.min(100, value))
  const offset = circumference - (pct / 100) * circumference
  const tone = statusTone ?? defaultTone(value, invertGood)
  const primary =
    displayValue ?? (value == null ? "—" : `${value}${valueSuffix}`)

  return (
    <div
      className={cn(
        "flex items-center",
        compact
          ? "gap-2 rounded-none border-0 bg-transparent px-0 py-1"
          : "gap-3 rounded-lg border border-slate-200/80 bg-white/90 px-2.5 py-2",
      )}
    >
      <div
        className={cn("relative shrink-0", compact ? "h-10 w-10" : "h-[52px] w-[52px]")}
        aria-hidden="true"
      >
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={track}
            strokeWidth={stroke}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={value == null ? circumference : offset}
            className="transition-[stroke-dashoffset] duration-500 ease-out"
          />
        </svg>
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-0.5">
          <span
            className={cn(
              "truncate font-bold tabular-nums",
              compact ? "text-[9px]" : "text-[11px]",
              tone,
            )}
          >
            {primary}
          </span>
        </div>
      </div>
      <div className="min-w-0">
        <p
          className={cn(
            "font-medium tracking-wide text-slate-800",
            compact ? "text-[10px] leading-tight" : "text-[11px]",
          )}
        >
          {label}
        </p>
        <p
          className={cn(
            "font-semibold tabular-nums",
            compact ? "text-xs leading-tight" : "text-sm",
            tone,
          )}
        >
          {primary}
        </p>
        {statusLabel ? (
          <p
            className={cn(
              "truncate font-medium",
              compact ? "mt-0 text-[9px] leading-tight" : "mt-0.5 text-[10px]",
              tone,
            )}
          >
            {statusLabel}
          </p>
        ) : null}
      </div>
    </div>
  )
}
