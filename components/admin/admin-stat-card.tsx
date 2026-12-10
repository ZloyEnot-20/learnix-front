"use client"

import type { LucideIcon } from "lucide-react"
import { ArrowUpRight } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

/** Soft pastel card washes — almost white, tint only on close look. */
export type StatGradient = "blue" | "green" | "violet" | "rose" | "amber" | "slate"

const GRADIENT_CLASS: Record<StatGradient, string> = {
  blue: "bg-gradient-to-br from-[#DBEAFE] to-[#F0F7FF]",
  green: "bg-gradient-to-br from-[#D1FAE5] to-[#F0FDF4]",
  violet: "bg-gradient-to-br from-[#EDE9FE] to-[#F8F7FF]",
  rose: "bg-gradient-to-br from-[#FEE2E2] to-[#FFF8F8]",
  amber: "bg-gradient-to-br from-[#FEF3C7]/70 to-[#FFFBEB]",
  slate: "bg-gradient-to-br from-[#E8F0FE] to-[#F7F9FF]",
}

/**
 * Soft UI KPI card — shared by dashboard, finance, expenses.
 *
 * Typography (locked):
 * - Title: 14–15px / 500 / #6B7280
 * - Value: 28–32px / 700 / #111827
 * - Footer: 13–14px / 500; green only for positive delta
 * - Icon: white square, blue/green glyph
 */
export function AdminStatCard({
  icon: Icon,
  label,
  value,
  badge,
  iconClassName,
  gradient = "slate",
  footer,
  footerClassName,
  href,
  openInNewLabel,
  className,
}: {
  icon: LucideIcon
  label: string
  value: string | number
  badge?: string
  /** Icon glyph color — prefer #3B82F6 or #10B981 */
  iconClassName?: string
  gradient?: StatGradient
  footer?: string
  footerClassName?: string
  href?: string
  openInNewLabel?: string
  className?: string
}) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {/* Fixed label band so the divider lines up with cards like «Ожидаемая прибыль» */}
          <div className="flex min-h-[2.75rem] flex-wrap content-start items-start gap-1.5">
            <p className="text-[14px] font-medium leading-snug text-[#6B7280]">{label}</p>
            {badge ? (
              <Badge
                variant="secondary"
                className="rounded-md border-0 bg-white/85 px-2 py-0.5 text-xs font-medium text-[#6B7280] shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
              >
                {badge}
              </Badge>
            ) : null}
          </div>
          <p className="mt-2.5 truncate text-[30px] font-bold leading-none tracking-tight tabular-nums text-[#111827]">
            {value}
          </p>
        </div>
        <div className="relative shrink-0">
          <div
            className={cn(
              "flex size-10 items-center justify-center rounded-[10px] bg-white",
              "shadow-[0_1px_2px_rgba(0,0,0,0.06)]",
              iconClassName ?? "text-[#3B82F6]",
            )}
            aria-hidden
          >
            <Icon className="size-5" strokeWidth={1.75} />
          </div>
          {href ? (
            <span
              className="absolute -right-1 -top-1 text-slate-300 transition group-hover:text-slate-500"
              aria-hidden
            >
              <ArrowUpRight className="h-3 w-3" />
            </span>
          ) : null}
        </div>
      </div>

      {footer ? (
        <div className="mt-3 border-t border-black/[0.04] pt-3">
          <p
            className={cn(
              "line-clamp-1 text-[13px] font-medium text-[#6B7280]",
              footerClassName,
            )}
          >
            {footer}
          </p>
        </div>
      ) : null}
    </>
  )

  const shell = cn(
    "relative flex h-full flex-col rounded-xl border border-[#F0F0F0] p-4",
    "shadow-[0_1px_3px_rgba(0,0,0,0.05)]",
    GRADIENT_CLASS[gradient],
    href &&
      "group block text-left no-underline transition-[box-shadow,border-color] hover:border-slate-300 hover:shadow-[0_2px_6px_rgba(0,0,0,0.06)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    className,
  )

  if (href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={shell}
        aria-label={openInNewLabel ? `${label} — ${openInNewLabel}` : label}
      >
        {body}
      </a>
    )
  }

  return <div className={shell}>{body}</div>
}
