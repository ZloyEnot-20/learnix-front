"use client"

import {
  memo,
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from "react"
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  defaultDropAnimationSideEffects,
  getFirstCollision,
  pointerWithin,
  rectIntersection,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type DropAnimation,
  type UniqueIdentifier,
} from "@dnd-kit/core"
import {
  SortableContext,
  arrayMove,
  horizontalListSortingStrategy,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import {
  Check,
  ExternalLink,
  GripVertical,
  LayoutGrid,
  List,
  ListFilter,
  Palette,
  Phone,
  Plus,
  Search,
  Settings,
  Trash2,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import { useToast } from "@/hooks/use-toast"
import { useAdminData } from "@/lib/admin-data-context"
import { useI18n } from "@/lib/i18n/i18n-provider"
import {
  leadsApi,
  subjectsApi,
  type Lead,
  type LeadAssignee,
  type LeadLossReason,
  type LeadSource,
  type LeadStage,
  type Subject,
} from "@/lib/api"
import { cn } from "@/lib/utils"
import { TableSkeleton } from "./skeletons"

/** Distinct subject badge colors — assigned by stable subject id order. */
const SUBJECT_BADGE_PALETTE = [
  "bg-amber-50 text-amber-800 ring-amber-100",
  "bg-sky-50 text-sky-800 ring-sky-100",
  "bg-violet-50 text-violet-800 ring-violet-100",
  "bg-emerald-50 text-emerald-800 ring-emerald-100",
  "bg-rose-50 text-rose-800 ring-rose-100",
  "bg-cyan-50 text-cyan-800 ring-cyan-100",
  "bg-orange-50 text-orange-800 ring-orange-100",
  "bg-indigo-50 text-indigo-800 ring-indigo-100",
  "bg-fuchsia-50 text-fuchsia-800 ring-fuchsia-100",
  "bg-lime-50 text-lime-800 ring-lime-100",
  "bg-teal-50 text-teal-800 ring-teal-100",
  "bg-pink-50 text-pink-800 ring-pink-100",
] as const

function subjectBadgeClass(subjectId: string, subjects: { id: string }[]): string {
  const ordered = [...subjects].sort((a, b) => a.id.localeCompare(b.id))
  const idx = ordered.findIndex((s) => s.id === subjectId)
  const i = idx >= 0 ? idx : 0
  return SUBJECT_BADGE_PALETTE[i % SUBJECT_BADGE_PALETTE.length]
}

type ViewMode = "pipeline" | "list"

/** Short settle — keep drag overlay light for 100+ cards. */
const LEAD_DROP_ANIMATION: DropAnimation = {
  duration: 160,
  easing: "ease-out",
  sideEffects: defaultDropAnimationSideEffects({
    styles: {
      active: { opacity: "0.35" },
    },
  }),
}

/** Fixed kanban column width — board scrolls as one surface; columns stretch to tallest. */
const LEAD_COLUMN_WIDTH_PX = 260
const LEAD_COLUMN_BG = "#f3f4f6"
const LEAD_COLUMN_CLASS =
  "lead-column flex min-h-full w-[260px] min-w-[260px] shrink-0 flex-col self-stretch rounded-t-2xl"

const DEFAULT_STAGE_HEX: Record<string, string> = {
  new: "#94a3b8",
  contacted: "#0ea5e9",
  trial: "#fbbf24",
  paid: "#10b981",
  lost: "#f43f5e",
}

/** Vibrant swatches in the picker; column fill uses a muted mix. */
const STAGE_COLOR_SWATCHES = [
  "#f3f4f6",
  "#f0c929",
  "#e8a598",
  "#e67e22",
  "#e74c3c",
  "#582259",
  "#e91e8c",
  "#9b59b6",
  "#497bf9",
  "#1abc9c",
  "#27ae60",
  "#94a3b8",
  "#1e293b",
] as const

const SOURCE_PILL: Record<LeadSource, string> = {
  instagram: "bg-sky-50 text-sky-700 ring-sky-100",
  telegram: "bg-cyan-50 text-cyan-700 ring-cyan-100",
  website: "bg-violet-50 text-violet-700 ring-violet-100",
  referral: "bg-amber-50 text-amber-800 ring-amber-100",
  other: "bg-slate-100 text-slate-700 ring-slate-200",
}

function stageLabel(stage: LeadStage, locale: string) {
  if (locale === "uz") return stage.nameUz
  if (locale === "ru") return stage.nameRu
  return stage.nameEn
}

function stageNameField(locale: string): "nameUz" | "nameRu" | "nameEn" {
  if (locale === "uz") return "nameUz"
  if (locale === "ru") return "nameRu"
  return "nameEn"
}

function parseHex(hex: string): [number, number, number] | null {
  const raw = hex.replace("#", "")
  if (raw.length !== 6) return null
  const r = Number.parseInt(raw.slice(0, 2), 16)
  const g = Number.parseInt(raw.slice(2, 4), 16)
  const b = Number.parseInt(raw.slice(4, 6), 16)
  if ([r, g, b].some((n) => Number.isNaN(n))) return null
  return [r, g, b]
}

function toHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`
}

/** Soften a vibrant swatch for column body fill (picker still shows vibrant). */
function muteColumnHex(hex: string, whiteRatio = 0.78): string {
  const rgb = parseHex(hex)
  if (!rgb) return LEAD_COLUMN_BG
  const [r, g, b] = rgb
  return toHex(
    Math.round(r + (255 - r) * whiteRatio),
    Math.round(g + (255 - g) * whiteRatio),
    Math.round(b + (255 - b) * whiteRatio),
  )
}

function colorDistance(a: string, b: string): number {
  const left = parseHex(a)
  const right = parseHex(b)
  if (!left || !right) return Number.POSITIVE_INFINITY
  const dr = left[0] - right[0]
  const dg = left[1] - right[1]
  const db = left[2] - right[2]
  return dr * dr + dg * dg + db * db
}

/** Map a stored muted column color back to the closest vibrant swatch. */
function vibrantSwatchForColumnColor(columnColor: string): string {
  let best: string = STAGE_COLOR_SWATCHES[0]
  let bestDist = Number.POSITIVE_INFINITY
  for (const swatch of STAGE_COLOR_SWATCHES) {
    const dist = colorDistance(muteColumnHex(swatch), columnColor)
    if (dist < bestDist) {
      bestDist = dist
      best = swatch
    }
  }
  return best
}

function stageColumnColor(stage: Pick<LeadStage, "columnColor">): string {
  if (stage.columnColor && /^#[0-9A-Fa-f]{6}$/.test(stage.columnColor)) {
    return stage.columnColor.toLowerCase()
  }
  return LEAD_COLUMN_BG
}

function isDarkHex(hex: string): boolean {
  const rgb = parseHex(hex)
  if (!rgb) return false
  const [r, g, b] = rgb
  return (r * 299 + g * 587 + b * 114) / 1000 < 150
}

/** List / detail accent — follows column hue when set, else stage defaults. */
function stageAccentColor(
  stage: Pick<LeadStage, "key" | "color" | "columnColor" | "isWon" | "isLost">,
): string {
  if (stage.columnColor && /^#[0-9A-Fa-f]{6}$/.test(stage.columnColor)) {
    const swatch = vibrantSwatchForColumnColor(stage.columnColor.toLowerCase())
    if (swatch !== "#f3f4f6") return swatch
  }
  if (stage.color && /^#[0-9A-Fa-f]{6}$/.test(stage.color)) return stage.color.toLowerCase()
  if (stage.isWon) return DEFAULT_STAGE_HEX.paid
  if (stage.isLost) return DEFAULT_STAGE_HEX.lost
  return DEFAULT_STAGE_HEX[stage.key] ?? "#94a3b8"
}

function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase()
}

const AVATAR_PALETTE = [
  { bg: "#dbeafe", fg: "#1d4ed8" }, // blue
  { bg: "#dcfce7", fg: "#15803d" }, // green
  { bg: "#fce7f3", fg: "#be185d" }, // pink
  { bg: "#ffedd5", fg: "#c2410c" }, // orange
  { bg: "#ede9fe", fg: "#6d28d9" }, // violet
  { bg: "#cffafe", fg: "#0e7490" }, // cyan
  { bg: "#fef3c7", fg: "#b45309" }, // amber
  { bg: "#e0e7ff", fg: "#4338ca" }, // indigo
  { bg: "#fce4ec", fg: "#c2185b" }, // rose
  { bg: "#e8f5e9", fg: "#2e7d32" }, // mint
  { bg: "#fff3e0", fg: "#ef6c00" }, // tangerine
  { bg: "#f3e8ff", fg: "#7e22ce" }, // purple
] as const

function avatarColorForName(name?: string | null) {
  if (!name?.trim()) return AVATAR_PALETTE[0]
  let hash = 0
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length]
}

function AvatarBubble({
  name,
  url,
  size = "sm",
}: {
  name?: string | null
  url?: string | null
  size?: "sm" | "md"
}) {
  const dim = size === "md" ? "h-8 w-8 text-[11px]" : "h-6 w-6 text-[10px]"
  if (url) {
    return <img src={url} alt="" className={cn("shrink-0 rounded-full object-cover", dim)} />
  }
  const palette = avatarColorForName(name)
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full font-semibold",
        dim,
      )}
      style={{ backgroundColor: palette.bg, color: palette.fg }}
    >
      {name ? initials(name) : "?"}
    </span>
  )
}

function formatLeadDate(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return "—"
  const dd = String(d.getDate()).padStart(2, "0")
  const mm = String(d.getMonth() + 1).padStart(2, "0")
  const yyyy = d.getFullYear()
  return `${dd}.${mm}.${yyyy}`
}

const LeadCardVisual = memo(function LeadCardVisual({
  name,
  badgeLabel,
  badgeClassName,
  valueLabel,
  dateLabel,
  assigneeName,
  assigneeAvatarUrl,
  source,
  variant = "idle",
}: {
  name: string
  badgeLabel: string
  badgeClassName?: string
  valueLabel: string
  dateLabel: string
  assigneeName?: string | null
  assigneeAvatarUrl?: string | null
  source: LeadSource
  variant?: "idle" | "dragging" | "placeholder"
}) {
  return (
    <div
      className={cn(
        "lead-card w-full select-none rounded-lg border p-3.5 text-left",
        variant === "dragging" && "lead-card--dragging",
        variant === "placeholder" && "lead-card--placeholder",
        variant === "idle" && "lead-card--idle border-slate-200/70 bg-white shadow-sm",
      )}
    >
      <div className="mb-2.5 flex items-start justify-between gap-2">
        <p className="min-w-0 truncate text-[13px] font-semibold leading-snug text-slate-900">
          {name}
        </p>
        <AvatarBubble name={assigneeName} url={assigneeAvatarUrl} />
      </div>
      <span
        className={cn(
          "mt-2 inline-flex max-w-full truncate rounded px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset",
          badgeClassName ?? SOURCE_PILL[source],
        )}
      >
        {badgeLabel}
      </span>
      <div className="mt-3 flex items-center gap-1.5 border-t border-slate-100 pt-2.5 text-[12px]">
        <span className="font-semibold tabular-nums text-slate-900">{valueLabel}</span>
        <span className="text-slate-300">·</span>
        <span className="tabular-nums text-slate-400">{dateLabel}</span>
      </div>
    </div>
  )
})

const SortableLeadCard = memo(function SortableLeadCard({
  leadId,
  stageId,
  name,
  badgeLabel,
  badgeClassName,
  valueLabel,
  dateLabel,
  assigneeName,
  assigneeAvatarUrl,
  source,
  onOpen,
}: {
  leadId: string
  stageId: string
  name: string
  badgeLabel: string
  badgeClassName?: string
  valueLabel: string
  dateLabel: string
  assigneeName?: string | null
  assigneeAvatarUrl?: string | null
  source: LeadSource
  onOpen: (id: string) => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: leadId,
    data: { type: "lead", stageId },
  })
  const didDragRef = useRef(false)
  if (isDragging) didDragRef.current = true

  const style = useMemo(
    () => ({
      transform: CSS.Translate.toString(transform),
      transition: isDragging ? undefined : transition,
    }),
    [transform, transition, isDragging],
  )

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "cursor-grab touch-none active:cursor-grabbing",
        isDragging && "z-10",
      )}
      {...listeners}
      {...attributes}
      onClick={() => {
        if (didDragRef.current) {
          didDragRef.current = false
          return
        }
        onOpen(leadId)
      }}
    >
      {!isDragging ? (
        <LeadCardVisual
          name={name}
          badgeLabel={badgeLabel}
          badgeClassName={badgeClassName}
          valueLabel={valueLabel}
          dateLabel={dateLabel}
          assigneeName={assigneeName}
          assigneeAvatarUrl={assigneeAvatarUrl}
          source={source}
          variant="idle"
        />
      ) : (
        <div className="lead-card lead-card--placeholder h-[7.5rem] w-full rounded-lg border border-dashed border-slate-300 bg-slate-50/80" />
      )}
    </div>
  )
})

/** Monaco-style overview for panning a wide kanban board. */
function LeadsKanbanMinimap({
  scrollRef,
  columnCounts,
  stageKeys,
  label,
  hint,
  remountKey,
}: {
  scrollRef: RefObject<HTMLDivElement | null>
  columnCounts: number[]
  stageKeys: string[]
  label: string
  hint: string
  /** Remount scroll listeners when the board DOM node swaps (e.g. edit mode). */
  remountKey: string | number | boolean
}) {
  const trackRef = useRef<HTMLDivElement>(null)
  const draggingRef = useRef(false)
  const [metrics, setMetrics] = useState({
    scrollLeft: 0,
    clientWidth: 0,
    scrollWidth: 0,
  })

  const syncMetrics = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    setMetrics({
      scrollLeft: el.scrollLeft,
      clientWidth: el.clientWidth,
      scrollWidth: el.scrollWidth,
    })
  }, [scrollRef])

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    syncMetrics()
    el.addEventListener("scroll", syncMetrics, { passive: true })
    const ro = new ResizeObserver(syncMetrics)
    ro.observe(el)
    return () => {
      el.removeEventListener("scroll", syncMetrics)
      ro.disconnect()
    }
  }, [scrollRef, syncMetrics, columnCounts.length, remountKey])

  const overflows = metrics.scrollWidth > metrics.clientWidth + 2
  if (!overflows || columnCounts.length === 0) return null

  const maxScroll = Math.max(1, metrics.scrollWidth - metrics.clientWidth)
  const viewLeftPct = (metrics.scrollLeft / metrics.scrollWidth) * 100
  const viewWidthPct = (metrics.clientWidth / metrics.scrollWidth) * 100

  const scrollToRatio = (clientX: number) => {
    const track = trackRef.current
    const el = scrollRef.current
    if (!track || !el) return
    const rect = track.getBoundingClientRect()
    const x = Math.min(Math.max(clientX - rect.left, 0), rect.width)
    const centerRatio = x / rect.width
    const nextLeft = centerRatio * metrics.scrollWidth - metrics.clientWidth / 2
    el.scrollLeft = Math.min(Math.max(nextLeft, 0), maxScroll)
  }

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    draggingRef.current = true
    e.currentTarget.setPointerCapture(e.pointerId)
    scrollToRatio(e.clientX)
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return
    scrollToRatio(e.clientX)
  }

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    draggingRef.current = false
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
  }

  return (
    <div className="pointer-events-none absolute bottom-3 right-3 z-20">
      <div
        ref={trackRef}
        role="slider"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round((metrics.scrollLeft / maxScroll) * 100)}
        title={hint}
        tabIndex={0}
        className="pointer-events-auto relative h-[88px] w-[168px] cursor-grab touch-none select-none rounded-xl border border-slate-200/90 bg-white/95 p-1.5 shadow-lg backdrop-blur-sm active:cursor-grabbing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={(e) => {
          const el = scrollRef.current
          if (!el) return
          const step = Math.max(LEAD_COLUMN_WIDTH_PX, Math.round(el.clientWidth * 0.35))
          if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
            e.preventDefault()
            el.scrollLeft = Math.max(0, el.scrollLeft - step)
          }
          if (e.key === "ArrowRight" || e.key === "ArrowDown") {
            e.preventDefault()
            el.scrollLeft = Math.min(maxScroll, el.scrollLeft + step)
          }
          if (e.key === "Home") {
            e.preventDefault()
            el.scrollLeft = 0
          }
          if (e.key === "End") {
            e.preventDefault()
            el.scrollLeft = maxScroll
          }
        }}
      >
        <div className="flex h-full gap-0.5">
          {columnCounts.map((count, i) => {
            const dots = Math.min(Math.max(count, 0), 10)
            return (
              <div
                key={stageKeys[i] ?? i}
                className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-md bg-slate-100 px-0.5 py-1"
              >
                {Array.from({ length: dots }).map((_, j) => (
                  <span
                    key={j}
                    className="block h-1.5 w-full rounded-[2px] bg-slate-300/90"
                  />
                ))}
              </div>
            )
          })}
        </div>
        <div
          aria-hidden
          className="pointer-events-none absolute top-1.5 bottom-1.5 rounded-md border-2 border-emerald-500/80 bg-emerald-400/15 shadow-[inset_0_0_0_1px_rgba(16,185,129,0.12)]"
          style={{
            left: `calc(${viewLeftPct}% + 2px)`,
            width: `max(18px, calc(${viewWidthPct}% - 4px))`,
          }}
        />
      </div>
    </div>
  )
}

function StageColorPicker({
  columnColor,
  onChange,
}: {
  columnColor: string
  onChange: (color: string) => void
}) {
  const { t } = useI18n()
  const appliedColor = columnColor.toLowerCase()
  const selectedSwatch = vibrantSwatchForColumnColor(appliedColor)

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition hover:bg-white hover:text-slate-700"
          aria-label={t("leads.stageColor")}
          title={t("leads.stageColor")}
        >
          <Palette className="h-3.5 w-3.5" style={{ color: selectedSwatch }} />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))] p-3.5">
        <div className="mb-3">
          <p className="text-sm font-medium text-slate-900">{t("leads.stageColor")}</p>
          <p className="mt-0.5 text-xs text-slate-500">{t("leads.stageColorHint")}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {STAGE_COLOR_SWATCHES.map((swatch) => {
              const selected = selectedSwatch === swatch
              return (
                <button
                  key={swatch}
                  type="button"
                  title={swatch}
                  aria-label={swatch}
                  aria-pressed={selected}
                  onClick={() => onChange(muteColumnHex(swatch))}
                  className={cn(
                    "h-7 w-7 rounded-full border border-black/5 transition",
                    selected
                      ? "ring-1 ring-slate-900 ring-offset-2 ring-offset-white"
                      : "hover:scale-105",
                  )}
                  style={{ backgroundColor: swatch }}
                />
              )
            })}
          </div>
          <div className="inline-flex h-8 items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5">
            <span
              className="h-4 w-4 shrink-0 rounded-[4px] border border-black/10"
              style={{ backgroundColor: appliedColor }}
              aria-hidden
            />
            <span className="font-mono text-xs uppercase tabular-nums text-slate-700">
              {appliedColor}
            </span>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}

function StageColumn({
  stage,
  title,
  count,
  valueLabel,
  itemIds,
  onAdd,
  children,
}: {
  stage: LeadStage
  title: string
  count: number
  valueLabel: string
  itemIds: string[]
  onAdd: () => void
  children: ReactNode
}) {
  const { t } = useI18n()
  const columnBg = stageColumnColor(stage)
  const headerOnDark = isDarkHex(columnBg)
  const { setNodeRef, isOver } = useDroppable({
    id: stage.id,
    data: { type: "column", stage },
  })
  return (
    <div
      ref={setNodeRef}
      className={cn(LEAD_COLUMN_CLASS, isOver && "lead-column--over")}
      style={{ backgroundColor: columnBg }}
    >
      <div
        className="sticky top-0 z-10 shrink-0 rounded-t-2xl px-3 pb-2.5 pt-3"
        style={{ backgroundColor: columnBg }}
      >
        <div className="mb-1 flex items-center gap-2">
          <p
            className={cn(
              "truncate text-[13px] font-semibold",
              headerOnDark ? "text-white" : "text-slate-900",
            )}
          >
            {title}{" "}
            <span className={cn("font-medium", headerOnDark ? "text-white/70" : "text-slate-500")}>
              ({count})
            </span>
          </p>
        </div>
        <p
          className={cn(
            "text-[12px] tabular-nums",
            headerOnDark ? "text-white/75" : "text-slate-500",
          )}
        >
          {valueLabel}
        </p>
      </div>
      <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
        <div className="flex flex-col gap-2.5 px-2.5 pb-3">
          {children}
          <button
            type="button"
            onClick={onAdd}
            className="flex h-8 shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-300 text-slate-400 transition hover:border-slate-400 hover:bg-white hover:text-slate-600"
            aria-label={t("common.add")}
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </SortableContext>
    </div>
  )
}

function EditableStageColumn({
  stage,
  title,
  count,
  valueLabel,
  canDelete,
  onRename,
  onColorChange,
  onDelete,
  children,
}: {
  stage: LeadStage
  title: string
  count: number
  valueLabel: string
  canDelete: boolean
  onRename: (next: string) => void
  onColorChange: (color: string) => void
  onDelete: () => void
  children: ReactNode
}) {
  const { t } = useI18n()
  const [draft, setDraft] = useState(title)
  const [columnBg, setColumnBg] = useState(() => stageColumnColor(stage))
  const headerOnDark = isDarkHex(columnBg)
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: `stage:${stage.id}`,
    data: { type: "stage", stageId: stage.id },
  })

  useEffect(() => {
    setDraft(title)
  }, [title])

  useEffect(() => {
    setColumnBg(stageColumnColor(stage))
  }, [stage.id, stage.columnColor])

  const style = {
    transform: CSS.Translate.toString(transform),
    transition,
    backgroundColor: columnBg,
  }

  const commitRename = () => {
    const next = draft.trim()
    if (!next || next === title) {
      setDraft(title)
      return
    }
    onRename(next)
  }

  const handleColorChange = (color: string) => {
    setColumnBg(color)
    onColorChange(color)
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        LEAD_COLUMN_CLASS,
        "border border-dashed border-emerald-200/80",
        isDragging && "z-20 opacity-80 shadow-md",
      )}
    >
      <div
        className="sticky top-0 z-10 shrink-0 rounded-t-2xl px-3 pb-2.5 pt-3"
        style={{ backgroundColor: columnBg }}
      >
        <div className="mb-2 flex items-center gap-1">
          <button
            type="button"
            className={cn(
              "inline-flex h-8 w-8 cursor-grab touch-none items-center justify-center rounded-lg transition active:cursor-grabbing",
              headerOnDark
                ? "text-white/70 hover:bg-white/15 hover:text-white"
                : "text-slate-400 hover:bg-white hover:text-slate-600",
            )}
            aria-label={t("leads.editStages")}
            {...listeners}
            {...attributes}
          >
            <GripVertical className="h-4 w-4" />
          </button>
          <Label htmlFor={`stage-name-${stage.id}`} className="sr-only">
            {t("leads.stageName")}
          </Label>
          <Input
            id={`stage-name-${stage.id}`}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.currentTarget.blur()
              }
              if (e.key === "Escape") {
                setDraft(title)
                e.currentTarget.blur()
              }
            }}
            placeholder={t("leads.stageNamePlaceholder")}
            className="h-8 min-w-0 flex-1 rounded-lg border-slate-200 bg-white px-2 text-[13px] font-semibold shadow-none"
          />
          <span
            className={cn(
              "shrink-0 text-[12px] font-medium",
              headerOnDark ? "text-white/70" : "text-slate-400",
            )}
          >
            ({count})
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 pl-1">
          <p
            className={cn(
              "text-[12px] tabular-nums",
              headerOnDark ? "text-white/75" : "text-slate-500",
            )}
          >
            {valueLabel}
          </p>
          <div className="inline-flex items-center gap-0.5">
            <StageColorPicker columnColor={columnBg} onChange={handleColorChange} />
            <button
              type="button"
              disabled={!canDelete}
              onClick={onDelete}
              aria-label={t("leads.deleteStage")}
              title={canDelete ? t("leads.deleteStage") : t("leads.deleteStageLast")}
              className={cn(
                "inline-flex h-7 w-7 items-center justify-center rounded-md transition disabled:pointer-events-none disabled:opacity-30",
                headerOnDark
                  ? "text-white/70 hover:bg-rose-500/20 hover:text-rose-200"
                  : "text-slate-400 hover:bg-rose-50 hover:text-rose-600",
              )}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
      <div className="pointer-events-none flex flex-1 flex-col gap-2.5 px-2.5 pb-3 opacity-60">
        {children}
      </div>
    </div>
  )
}

function buildColumnItems(leads: Lead[], stages: LeadStage[]): Record<string, string[]> {
  const next: Record<string, string[]> = {}
  for (const s of stages) next[s.id] = []
  for (const lead of leads) {
    if (next[lead.stageId]) next[lead.stageId].push(lead.id)
    else if (stages[0]) next[stages[0].id]?.push(lead.id)
  }
  return next
}

function findColumnId(id: string, columns: Record<string, string[]>): string | null {
  if (id in columns) return id
  for (const [colId, items] of Object.entries(columns)) {
    if (items.includes(id)) return colId
  }
  return null
}

function columnsEqual(a: Record<string, string[]>, b: Record<string, string[]>): boolean {
  const aKeys = Object.keys(a)
  const bKeys = Object.keys(b)
  if (aKeys.length !== bKeys.length) return false
  for (const k of aKeys) {
    const left = a[k]
    const right = b[k]
    if (!right || left.length !== right.length) return false
    for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return false
  }
  return true
}

export default function LeadsBoard() {
  const { t, locale, formatMoney, formatRelativeTime } = useI18n()
  const { toast } = useToast()
  const { groups } = useAdminData()
  const [loading, setLoading] = useState(true)
  const [view, setView] = useState<ViewMode>("pipeline")
  const [stagesEditMode, setStagesEditMode] = useState(false)
  const [stages, setStages] = useState<LeadStage[]>([])
  const [leads, setLeads] = useState<Lead[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [assignees, setAssignees] = useState<LeadAssignee[]>([])
  const [sourceFilter, setSourceFilter] = useState("all")
  const [assigneeFilter, setAssigneeFilter] = useState("all")
  const [search, setSearch] = useState("")
  const [activeId, setActiveId] = useState<string | null>(null)
  const [activeWidth, setActiveWidth] = useState<number | null>(null)
  const [columnItems, setColumnItems] = useState<Record<string, string[]>>({})
  const columnItemsRef = useRef(columnItems)
  const dragSnapshotRef = useRef<Record<string, string[]> | null>(null)
  /** Blocks cross-column onDragOver thrash until layout settles (dnd-kit multi-container). */
  const recentlyMovedRef = useRef(false)

  const commitColumnItems = useCallback((next: Record<string, string[]>): boolean => {
    if (columnsEqual(columnItemsRef.current, next)) return false
    columnItemsRef.current = next
    setColumnItems(next)
    return true
  }, [])
  const [selected, setSelected] = useState<Lead | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [createStageId, setCreateStageId] = useState<string | null>(null)
  const [lossOpen, setLossOpen] = useState<{ leadId: string; stageId: string } | null>(null)
  const [lossReason, setLossReason] = useState<LeadLossReason>("other")
  const [stageDeleteId, setStageDeleteId] = useState<string | null>(null)
  const [commentText, setCommentText] = useState("")
  const [saving, setSaving] = useState(false)
  const commentInputRef = useRef<HTMLInputElement>(null)
  const boardScrollRef = useRef<HTMLDivElement>(null)
  const [form, setForm] = useState({
    name: "",
    phone: "",
    parentName: "",
    source: "instagram" as LeadSource,
    subjectId: "",
    estimatedValue: "",
    notes: "",
  })

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
  )

  const stageIdSet = useMemo(() => new Set(stages.map((s) => s.id)), [stages])
  const lastOverIdRef = useRef<UniqueIdentifier | null>(null)

  /**
   * Empty tall columns fail with closestCenter alone (column center is far below
   * the pointer). Prefer pointerWithin, then closest card inside a hit column.
   */
  const leadCollisionDetection: CollisionDetection = useCallback(
    (args) => {
      const pointerHits = pointerWithin(args)
      const intersections = pointerHits.length > 0 ? pointerHits : rectIntersection(args)
      let overId = getFirstCollision(intersections, "id")

      if (overId != null) {
        const overKey = String(overId)
        if (stageIdSet.has(overKey)) {
          const containerItems = columnItemsRef.current[overKey] ?? []
          if (containerItems.length > 0) {
            const closest = closestCenter({
              ...args,
              droppableContainers: args.droppableContainers.filter((c) =>
                containerItems.includes(String(c.id)),
              ),
            })
            if (closest[0]) overId = closest[0].id
          }
        }
        lastOverIdRef.current = overId
        return [{ id: overId }]
      }

      if (lastOverIdRef.current != null) {
        return [{ id: lastOverIdRef.current }]
      }
      return []
    },
    [stageIdSet],
  )

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const query: Record<string, string | undefined> = {
        source: sourceFilter === "all" ? undefined : sourceFilter,
        assigneeId: assigneeFilter === "all" ? undefined : assigneeFilter,
        q: search.trim() || undefined,
      }
      const [st, ld, subj, asg] = await Promise.all([
        leadsApi.stages(),
        leadsApi.list(query),
        subjectsApi.list(),
        leadsApi.assignees(),
      ])
      setStages(st)
      setLeads(ld)
      setSubjects(subj)
      setAssignees(asg)
    } catch (err) {
      toast({
        title: t("leads.loadError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }, [assigneeFilter, search, sourceFilter, t, toast])

  useEffect(() => {
    void load()
  }, [load])

  const assigneeById = useMemo(() => {
    const m = new Map<string, LeadAssignee>()
    assignees.forEach((a) => m.set(a.id, a))
    return m
  }, [assignees])

  const stageById = useMemo(() => {
    const m = new Map<string, LeadStage>()
    stages.forEach((s) => m.set(s.id, s))
    return m
  }, [stages])

  const leadById = useMemo(() => {
    const m = new Map<string, Lead>()
    leads.forEach((l) => m.set(l.id, l))
    return m
  }, [leads])

  // Keep column order in sync when leads reload (not mid-drag).
  useEffect(() => {
    if (activeId) return
    commitColumnItems(buildColumnItems(leads, stages))
  }, [leads, stages, activeId, commitColumnItems])

  // After a cross-column move, ignore further onDragOver until the next frame
  // so collision detection can't oscillate A↔B and blow the update depth.
  useEffect(() => {
    if (!recentlyMovedRef.current) return
    const id = requestAnimationFrame(() => {
      recentlyMovedRef.current = false
    })
    return () => cancelAnimationFrame(id)
  }, [columnItems])

  const byStage = useMemo(() => {
    const map = new Map<string, Lead[]>()
    for (const s of stages) {
      const ids = columnItems[s.id] ?? []
      const list: Lead[] = []
      for (const id of ids) {
        const lead = leadById.get(id)
        if (!lead) continue
        list.push(lead.stageId === s.id ? lead : { ...lead, stageId: s.id })
      }
      map.set(s.id, list)
    }
    return map
  }, [stages, columnItems, leadById])

  const syncLeadsFromColumns = useCallback(
    (cols: Record<string, string[]>) => {
      setLeads((prev) => {
        const map = new Map(prev.map((l) => [l.id, l]))
        const out: Lead[] = []
        let changed = prev.length === 0
        let i = 0
        for (const s of stages) {
          for (const id of cols[s.id] ?? []) {
            const lead = map.get(id)
            if (!lead) continue
            const next = lead.stageId === s.id ? lead : { ...lead, stageId: s.id }
            out.push(next)
            if (!changed && (prev[i]?.id !== next.id || prev[i] !== next)) changed = true
            i += 1
          }
        }
        if (!changed && i === prev.length) return prev
        return out
      })
    },
    [stages],
  )

  const restoreDragSnapshot = useCallback(() => {
    if (!dragSnapshotRef.current) return
    recentlyMovedRef.current = false
    commitColumnItems(dragSnapshotRef.current)
    syncLeadsFromColumns(dragSnapshotRef.current)
    dragSnapshotRef.current = null
  }, [commitColumnItems, syncLeadsFromColumns])

  /** Course fee by subject — from groups teaching that subject. */
  const feeBySubject = useMemo(() => {
    const map = new Map<string, number>()
    for (const g of groups) {
      if (!g.subjectId || typeof g.monthlyFee !== "number" || g.monthlyFee <= 0) continue
      const prev = map.get(g.subjectId) ?? 0
      if (g.monthlyFee > prev) map.set(g.subjectId, g.monthlyFee)
    }
    return map
  }, [groups])

  const leadCourseValue = useCallback(
    (lead: Lead) => {
      const explicit = Number(lead.estimatedValue) || 0
      if (explicit > 0) return explicit
      if (lead.subjectId) return feeBySubject.get(lead.subjectId) ?? 0
      return 0
    },
    [feeBySubject],
  )

  const totalValue = useMemo(
    () => leads.reduce((sum, l) => sum + leadCourseValue(l), 0),
    [leads, leadCourseValue],
  )

  const minimapColumnCounts = useMemo(
    () => stages.map((s) => byStage.get(s.id)?.length ?? 0),
    [stages, byStage],
  )

  const activeLead = activeId ? leads.find((l) => l.id === activeId) ?? null : null
  const sourceLabel = (src: LeadSource) => t(`leads.source.${src}`)
  const lossLabel = (r: LeadLossReason) => t(`leads.loss.${r}`)
  const money = (n: number) => formatMoney(n)
  const shortDate = (iso: string) => formatLeadDate(iso)

  const subjectLabel = (subjectId: string | null | undefined) => {
    if (!subjectId) return null
    const s = subjects.find((x) => x.id === subjectId)
    if (!s) return null
    return locale === "uz" ? s.nameUz : locale === "ru" ? s.nameRu : s.nameEn
  }

  const cardBadge = useCallback(
    (lead: Lead) => {
      const subj = subjectLabel(lead.subjectId)
      if (subj && lead.subjectId) {
        return { label: subj, className: subjectBadgeClass(lead.subjectId, subjects) }
      }
      return { label: sourceLabel(lead.source), className: SOURCE_PILL[lead.source] }
    },
    // subjectLabel/sourceLabel close over locale + subjects + t
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [subjects, locale, t],
  )

  const openLead = useCallback(
    (id: string) => {
      const lead = leadById.get(id)
      if (lead) setSelected(lead)
    },
    [leadById],
  )

  const openCreate = (stageId?: string) => {
    setCreateStageId(stageId ?? stages.find((s) => s.key === "new")?.id ?? null)
    setCreateOpen(true)
  }

  const toggleStagesEditMode = () => {
    setStagesEditMode((prev) => {
      const next = !prev
      if (next) {
        setView("pipeline")
      } else {
        void flushPendingStageColors()
      }
      return next
    })
  }

  const persistStageOrder = useCallback(
    async (ordered: LeadStage[]) => {
      const withOrder = ordered.map((s, i) => ({ ...s, sortOrder: (i + 1) * 10 }))
      setStages(withOrder)
      try {
        await Promise.all(
          withOrder.map((s) => leadsApi.renameStage(s.id, { sortOrder: s.sortOrder })),
        )
      } catch (err) {
        toast({
          title: t("leads.stageReorderError"),
          description: err instanceof Error ? err.message : t("common.retry"),
          variant: "destructive",
        })
        void load()
      }
    },
    [load, t, toast],
  )

  const renameStageTitle = useCallback(
    async (stageId: string, nextTitle: string) => {
      const field = stageNameField(locale)
      const prev = stages
      setStages((rows) =>
        rows.map((s) => (s.id === stageId ? { ...s, [field]: nextTitle } : s)),
      )
      try {
        const updated = await leadsApi.renameStage(stageId, { [field]: nextTitle })
        setStages((rows) => rows.map((s) => (s.id === updated.id ? updated : s)))
      } catch (err) {
        setStages(prev)
        toast({
          title: t("leads.stageRenameError"),
          description: err instanceof Error ? err.message : t("common.retry"),
          variant: "destructive",
        })
      }
    },
    [locale, stages, t, toast],
  )

  const colorSaveTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())
  const pendingColorRef = useRef<Map<string, string>>(new Map())

  const persistStageColumnColor = useCallback(
    async (stageId: string, color: string) => {
      const key = stageId
      try {
        const updated = await leadsApi.renameStage(stageId, { columnColor: color })
        // Skip board sync if a newer pick is already queued.
        if (pendingColorRef.current.has(key)) return
        startTransition(() => {
          setStages((rows) =>
            rows.map((s) =>
              s.id === updated.id ? { ...s, columnColor: updated.columnColor } : s,
            ),
          )
        })
      } catch (err) {
        if (pendingColorRef.current.has(key)) return
        toast({
          title: t("leads.stageColorError"),
          description: err instanceof Error ? err.message : t("common.retry"),
          variant: "destructive",
        })
        void load()
      }
    },
    [load, t, toast],
  )

  const setStageColor = useCallback(
    (stageId: string, color: string) => {
      const key = stageId
      pendingColorRef.current.set(key, color)

      const prevTimer = colorSaveTimersRef.current.get(key)
      if (prevTimer) clearTimeout(prevTimer)

      // Debounce network — column paints from local state immediately.
      colorSaveTimersRef.current.set(
        key,
        setTimeout(() => {
          colorSaveTimersRef.current.delete(key)
          const latest = pendingColorRef.current.get(key)
          if (!latest) return
          pendingColorRef.current.delete(key)
          void persistStageColumnColor(stageId, latest)
        }, 320),
      )
    },
    [persistStageColumnColor],
  )

  const flushPendingStageColors = useCallback(async () => {
    const pending = Array.from(pendingColorRef.current.entries())
    for (const timer of colorSaveTimersRef.current.values()) clearTimeout(timer)
    colorSaveTimersRef.current.clear()
    pendingColorRef.current.clear()
    await Promise.all(
      pending.map(async ([stageId, color]) => {
        if (!stageId) return
        await persistStageColumnColor(stageId, color)
      }),
    )
  }, [persistStageColumnColor])

  const addStageColumn = useCallback(async () => {
    const name = t("leads.defaultStageName")
    try {
      const created = await leadsApi.createStage({
        name,
        nameUz: name,
        nameRu: name,
        nameEn: name,
        sortOrder: (stages[stages.length - 1]?.sortOrder ?? 0) + 10,
      })
      setStages((rows) => [...rows, created])
    } catch (err) {
      toast({
        title: t("leads.stageCreateError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    }
  }, [stages, t, toast])

  const confirmDeleteStage = useCallback(async () => {
    if (!stageDeleteId) return
    if (stages.length <= 1) {
      toast({ title: t("leads.deleteStageLast"), variant: "destructive" })
      setStageDeleteId(null)
      return
    }
    setSaving(true)
    try {
      await leadsApi.deleteStage(stageDeleteId)
      setStages((rows) => rows.filter((s) => s.id !== stageDeleteId))
      setStageDeleteId(null)
      void load()
    } catch (err) {
      toast({
        title: t("leads.deleteStageError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setSaving(false)
    }
  }, [load, stageDeleteId, stages.length, t, toast])

  const stagePendingDelete = stageDeleteId
    ? stages.find((s) => s.id === stageDeleteId) ?? null
    : null
  const stagePendingDeleteCount = stageDeleteId
    ? (byStage.get(stageDeleteId) ?? []).length
    : 0

  const onStageDragEnd = useCallback(
    (e: DragEndEvent) => {
      const activeRaw = String(e.active.id)
      const overRaw = e.over?.id ? String(e.over.id) : null
      if (!overRaw || activeRaw === overRaw) return
      const activeId = activeRaw.replace(/^stage:/, "")
      const overId = overRaw.replace(/^stage:/, "")
      const fromIndex = stages.findIndex((s) => s.id === activeId)
      const toIndex = stages.findIndex((s) => s.id === overId)
      if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return
      void persistStageOrder(arrayMove(stages, fromIndex, toIndex))
    },
    [persistStageOrder, stages],
  )

  const applyMove = async (leadId: string, stageId: string, reason?: LeadLossReason) => {
    const prev = leads
    setLeads((rows) => rows.map((l) => (l.id === leadId ? { ...l, stageId } : l)))
    try {
      const updated = await leadsApi.move(leadId, { stageId, lossReason: reason })
      setLeads((rows) => rows.map((l) => (l.id === updated.id ? updated : l)))
      if (selected?.id === updated.id) setSelected(updated)
    } catch (err) {
      setLeads(prev)
      toast({
        title: t("leads.moveError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    }
  }

  const onDragStart = (e: DragStartEvent) => {
    const id = String(e.active.id)
    recentlyMovedRef.current = false
    lastOverIdRef.current = id
    setActiveId(id)
    const w = e.active.rect.current.initial?.width
    setActiveWidth(typeof w === "number" ? w : null)
    // Shallow copy of column id lists only (avoid structuredClone cost).
    const snap: Record<string, string[]> = {}
    for (const [k, v] of Object.entries(columnItemsRef.current)) snap[k] = v.slice()
    dragSnapshotRef.current = snap
  }

  const onDragOver = (e: DragOverEvent) => {
    const { active, over } = e
    if (!over || recentlyMovedRef.current) return
    const activeLeadId = String(active.id)
    const overId = String(over.id)

    const prev = columnItemsRef.current
    const activeCol = findColumnId(activeLeadId, prev)
    const overCol = findColumnId(overId, prev)
    // Same column: do NOT setState — useSortable CSS transforms handle live shift.
    if (!activeCol || !overCol || activeCol === overCol) return

    const activeItems = prev[activeCol] ?? []
    const overItems = prev[overCol] ?? []
    const fromIndex = activeItems.indexOf(activeLeadId)
    if (fromIndex < 0) return

    const isOverColumn = overId === overCol
    const overIndex = overItems.indexOf(overId)
    const insertAt = isOverColumn || overIndex < 0 ? overItems.length : overIndex

    const nextActive = activeItems.slice()
    nextActive.splice(fromIndex, 1)
    const nextOver = overItems.slice()
    nextOver.splice(insertAt, 0, activeLeadId)

    if (commitColumnItems({ ...prev, [activeCol]: nextActive, [overCol]: nextOver })) {
      recentlyMovedRef.current = true
    }
  }

  const onDragCancel = () => {
    recentlyMovedRef.current = false
    lastOverIdRef.current = null
    setActiveId(null)
    setActiveWidth(null)
    restoreDragSnapshot()
  }

  const onDragEnd = async (e: DragEndEvent) => {
    const leadId = String(e.active.id)
    const overId = e.over?.id ? String(e.over.id) : null
    recentlyMovedRef.current = false
    lastOverIdRef.current = null
    setActiveId(null)
    setActiveWidth(null)

    const originStageId = dragSnapshotRef.current
      ? findColumnId(leadId, dragSnapshotRef.current)
      : null

    if (!overId) {
      restoreDragSnapshot()
      return
    }

    let cols = columnItemsRef.current
    const activeCol = findColumnId(leadId, cols)
    const overCol = findColumnId(overId, cols)
    if (!activeCol || !overCol) {
      restoreDragSnapshot()
      return
    }

    if (activeCol === overCol) {
      const items = cols[activeCol] ?? []
      const oldIndex = items.indexOf(leadId)
      const newIndex = overId === overCol ? items.length - 1 : items.indexOf(overId)
      if (oldIndex >= 0 && newIndex >= 0 && oldIndex !== newIndex) {
        cols = { ...cols, [activeCol]: arrayMove(items, oldIndex, newIndex) }
        commitColumnItems(cols)
      }
    } else {
      // Drop landed on another column without a prior onDragOver move
      // (common for empty columns when collision briefly missed mid-drag).
      const activeItems = (cols[activeCol] ?? []).slice()
      const overItems = (cols[overCol] ?? []).slice()
      const fromIndex = activeItems.indexOf(leadId)
      if (fromIndex >= 0) {
        activeItems.splice(fromIndex, 1)
        const isOverColumn = overId === overCol
        const overIndex = overItems.indexOf(overId)
        const insertAt = isOverColumn || overIndex < 0 ? overItems.length : overIndex
        overItems.splice(insertAt, 0, leadId)
        cols = { ...cols, [activeCol]: activeItems, [overCol]: overItems }
        commitColumnItems(cols)
      }
    }

    syncLeadsFromColumns(cols)

    const targetStageId = findColumnId(leadId, cols)
    if (!targetStageId || !originStageId || targetStageId === originStageId) {
      dragSnapshotRef.current = null
      return
    }

    const stage = stages.find((s) => s.id === targetStageId)
    if (stage?.isLost) {
      setLossOpen({ leadId, stageId: targetStageId })
      setLossReason("other")
      return
    }

    dragSnapshotRef.current = null
    await applyMove(leadId, targetStageId)
  }

  const createLead = async () => {
    if (!form.name.trim() || !form.phone.trim()) return
    setSaving(true)
    try {
      const created = await leadsApi.create({
        name: form.name.trim(),
        phone: form.phone.trim(),
        parentName: form.parentName.trim() || undefined,
        source: form.source,
        subjectId: form.subjectId || null,
        estimatedValue: form.estimatedValue ? Number(form.estimatedValue) : 0,
        notes: form.notes.trim() || undefined,
        ...(createStageId ? {} : {}),
      })
      // If created into non-default stage, move after create
      let final = created
      const defaultNew = stages.find((s) => s.key === "new")
      if (createStageId && defaultNew && createStageId !== defaultNew.id && !stageById.get(createStageId)?.isLost) {
        final = await leadsApi.move(created.id, { stageId: createStageId })
      }
      setLeads((rows) => [final, ...rows.filter((l) => l.id !== final.id)])
      setCreateOpen(false)
      setForm({
        name: "",
        phone: "",
        parentName: "",
        source: "instagram",
        subjectId: "",
        estimatedValue: "",
        notes: "",
      })
    } catch (err) {
      toast({
        title: t("leads.createError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setSaving(false)
    }
  }

  const submitComment = async () => {
    if (!selected || !commentText.trim()) return
    setSaving(true)
    try {
      const updated = await leadsApi.comment(selected.id, commentText.trim())
      setSelected(updated)
      setLeads((rows) => rows.map((l) => (l.id === updated.id ? updated : l)))
      setCommentText("")
    } catch (err) {
      toast({
        title: t("leads.commentError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setSaving(false)
    }
  }

  if (loading && stages.length === 0) return <TableSkeleton rows={8} columns={5} />

  const selectedStage = selected ? stageById.get(selected.stageId) : null
  const selectedAssignee = selected?.assigneeId ? assigneeById.get(selected.assigneeId) : null
  const selectedSubject = selected?.subjectId
    ? subjects.find((s) => s.id === selected.subjectId)
    : null
  const filtersActive = sourceFilter !== "all" || assigneeFilter !== "all"

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* Toolbar — CRM reference: filter · search | summary · views · add */}
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Popover>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={t("common.filters")}
              className={cn(
                "h-10 w-10 shrink-0 rounded-xl border-slate-200 bg-white shadow-sm",
                filtersActive && "border-emerald-300 bg-emerald-50 text-emerald-700",
              )}
            >
              <ListFilter className="h-4 w-4" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-72 space-y-3 p-3">
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                {t("leads.filterSource")}
              </p>
              <Select value={sourceFilter} onValueChange={setSourceFilter}>
                <SelectTrigger className="h-9 w-full rounded-lg">
                  <SelectValue placeholder={t("leads.filterSource")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("leads.allSources")}</SelectItem>
                  {(
                    ["instagram", "telegram", "website", "referral", "other"] as LeadSource[]
                  ).map((s) => (
                    <SelectItem key={s} value={s}>
                      {sourceLabel(s)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                {t("leads.filterAssignee")}
              </p>
              <Select value={assigneeFilter} onValueChange={setAssigneeFilter}>
                <SelectTrigger className="h-9 w-full rounded-lg">
                  <SelectValue placeholder={t("leads.filterAssignee")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("leads.allAssignees")}</SelectItem>
                  {assignees.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </PopoverContent>
        </Popover>

        <div className="relative min-w-[180px] max-w-md flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("leads.searchPlaceholder")}
            className="h-10 rounded-xl border-slate-200 bg-white pl-9 shadow-sm"
          />
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="hidden items-center rounded-full border border-slate-200 bg-white px-3 py-2 text-sm shadow-sm sm:inline-flex">
            <span className="font-semibold tabular-nums text-slate-900">{money(totalValue)}</span>
            <span className="mx-1.5 text-slate-300">·</span>
            <span className="text-slate-600">{t("leads.count", { n: leads.length })}</span>
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 shadow-sm">
            <button
              type="button"
              onClick={() => {
                setStagesEditMode(false)
                setView("list")
              }}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-xs font-medium transition",
                view === "list" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-50",
              )}
            >
              <List className="h-3.5 w-3.5" />
              {t("leads.viewList")}
            </button>
            <button
              type="button"
              onClick={() => setView("pipeline")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-xs font-medium transition",
                view === "pipeline" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-50",
              )}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              {t("leads.viewPipeline")}
            </button>
          </div>

          <Button
            type="button"
            size="sm"
            className="h-10 rounded-xl bg-emerald-600 px-4 shadow-sm hover:bg-emerald-700"
            onClick={() => openCreate()}
            disabled={stagesEditMode}
          >
            <Plus className="mr-1.5 h-4 w-4" />
            {t("leads.add")}
          </Button>

          {stagesEditMode ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-10 rounded-xl border-dashed border-slate-300 bg-white px-3 text-slate-600 shadow-sm hover:border-emerald-300 hover:bg-emerald-50/60 hover:text-emerald-700"
              onClick={() => void addStageColumn()}
            >
              <Plus className="mr-1.5 h-4 w-4" />
              {t("leads.addStage")}
            </Button>
          ) : null}

          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={stagesEditMode ? t("leads.editStagesDone") : t("leads.editStages")}
            aria-pressed={stagesEditMode}
            className={cn(
              "h-10 w-10 shrink-0 rounded-xl border-0 bg-transparent text-slate-500 shadow-none transition hover:bg-slate-100 hover:text-slate-700",
              stagesEditMode && "bg-emerald-50 text-emerald-700 hover:bg-emerald-50 hover:text-emerald-700",
            )}
            onClick={toggleStagesEditMode}
          >
            {stagesEditMode ? <Check className="h-4 w-4" /> : <Settings className="h-4 w-4" />}
          </Button>
        </div>
      </div>

      {view === "pipeline" ? (
        <div className="relative min-h-0 flex-1 overflow-hidden">
          {stagesEditMode ? (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={onStageDragEnd}
            >
              <SortableContext
                items={stages.map((s) => `stage:${s.id}`)}
                strategy={horizontalListSortingStrategy}
              >
                <div ref={boardScrollRef} className="leads-kanban-scroll h-full w-full overflow-auto">
                  <div className="flex min-h-full items-stretch gap-4">
                    {stages.map((stage) => {
                      const columnLeads = byStage.get(stage.id) ?? []
                      const colValue = columnLeads.reduce((s, l) => s + leadCourseValue(l), 0)
                      return (
                        <EditableStageColumn
                          key={stage.id}
                          stage={stage}
                          title={stageLabel(stage, locale)}
                          count={columnLeads.length}
                          valueLabel={money(colValue)}
                          canDelete={stages.length > 1}
                          onRename={(next) => void renameStageTitle(stage.id, next)}
                          onColorChange={(color) => setStageColor(stage.id, color)}
                          onDelete={() => setStageDeleteId(stage.id)}
                        >
                          {columnLeads.slice(0, 3).map((lead) => {
                            const badge = cardBadge(lead)
                            const asg = lead.assigneeId ? assigneeById.get(lead.assigneeId) : null
                            return (
                              <LeadCardVisual
                                key={lead.id}
                                name={lead.name}
                                badgeLabel={badge.label}
                                badgeClassName={badge.className}
                                valueLabel={money(leadCourseValue(lead))}
                                dateLabel={shortDate(lead.createdAt)}
                                assigneeName={asg?.name}
                                assigneeAvatarUrl={asg?.avatarUrl}
                                source={lead.source}
                                variant="idle"
                              />
                            )
                          })}
                        </EditableStageColumn>
                      )
                    })}

                    <button
                      type="button"
                      onClick={() => void addStageColumn()}
                      className="flex min-h-full w-[260px] min-w-[260px] shrink-0 flex-col items-center justify-center gap-2 self-stretch rounded-2xl border border-dashed border-slate-300 bg-white/70 px-4 text-slate-500 transition hover:border-emerald-300 hover:bg-emerald-50/60 hover:text-emerald-700"
                    >
                      <Plus className="h-5 w-5" />
                      <span className="text-sm font-medium">{t("leads.addStage")}</span>
                    </button>
                  </div>
                </div>
              </SortableContext>
            </DndContext>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={leadCollisionDetection}
              onDragStart={onDragStart}
              onDragOver={onDragOver}
              onDragCancel={onDragCancel}
              onDragEnd={(e) => void onDragEnd(e)}
            >
              <div ref={boardScrollRef} className="leads-kanban-scroll h-full w-full overflow-auto">
                <div className="flex min-h-full items-stretch gap-4">
                  {stages.map((stage) => {
                    const columnLeads = byStage.get(stage.id) ?? []
                    const itemIds = columnItems[stage.id] ?? []
                    const colValue = columnLeads.reduce((s, l) => s + leadCourseValue(l), 0)
                    return (
                      <StageColumn
                        key={stage.id}
                        stage={stage}
                        title={stageLabel(stage, locale)}
                        count={columnLeads.length}
                        valueLabel={money(colValue)}
                        itemIds={itemIds}
                        onAdd={() => openCreate(stage.id)}
                      >
                        {columnLeads.map((lead) => {
                          const badge = cardBadge(lead)
                          const asg = lead.assigneeId ? assigneeById.get(lead.assigneeId) : null
                          return (
                            <SortableLeadCard
                              key={lead.id}
                              leadId={lead.id}
                              stageId={stage.id}
                              name={lead.name}
                              badgeLabel={badge.label}
                              badgeClassName={badge.className}
                              valueLabel={money(leadCourseValue(lead))}
                              dateLabel={shortDate(lead.createdAt)}
                              assigneeName={asg?.name}
                              assigneeAvatarUrl={asg?.avatarUrl}
                              source={lead.source}
                              onOpen={openLead}
                            />
                          )
                        })}
                      </StageColumn>
                    )
                  })}
                </div>
              </div>
              <DragOverlay dropAnimation={LEAD_DROP_ANIMATION}>
                {activeLead ? (
                  <div
                    className="cursor-grabbing"
                    style={activeWidth ? { width: activeWidth } : undefined}
                  >
                    <LeadCardVisual
                      name={activeLead.name}
                      badgeLabel={cardBadge(activeLead).label}
                      badgeClassName={cardBadge(activeLead).className}
                      valueLabel={money(leadCourseValue(activeLead))}
                      dateLabel={shortDate(activeLead.createdAt)}
                      assigneeName={
                        activeLead.assigneeId
                          ? assigneeById.get(activeLead.assigneeId)?.name
                          : null
                      }
                      assigneeAvatarUrl={
                        activeLead.assigneeId
                          ? assigneeById.get(activeLead.assigneeId)?.avatarUrl
                          : null
                      }
                      source={activeLead.source}
                      variant="dragging"
                    />
                  </div>
                ) : null}
              </DragOverlay>
            </DndContext>
          )}

          <LeadsKanbanMinimap
            scrollRef={boardScrollRef}
            columnCounts={minimapColumnCounts}
            stageKeys={stages.map((s) => s.id)}
            label={t("leads.minimapLabel")}
            hint={t("leads.minimapHint")}
            remountKey={stagesEditMode ? "edit" : "board"}
          />
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>{t("leads.fieldName")}</TableHead>
                <TableHead>{t("leads.fieldSource")}</TableHead>
                <TableHead>{t("leads.fieldStage")}</TableHead>
                <TableHead className="text-right">{t("leads.fieldValue")}</TableHead>
                <TableHead>{t("leads.filterAssignee")}</TableHead>
                <TableHead>{t("leads.fieldCreated")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {leads.map((lead) => {
                const st = stageById.get(lead.stageId)
                const asg = lead.assigneeId ? assigneeById.get(lead.assigneeId) : null
                return (
                  <TableRow
                    key={lead.id}
                    className="cursor-pointer"
                    onClick={() => setSelected(lead)}
                  >
                    <TableCell className="font-medium text-emerald-700 hover:underline">
                      {lead.name}
                    </TableCell>
                    <TableCell>
                      <span
                        className={cn(
                          "inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset",
                          SOURCE_PILL[lead.source],
                        )}
                      >
                        {sourceLabel(lead.source)}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className="inline-flex items-center gap-2 text-sm text-slate-700">
                        <span
                          className="h-4 w-1 rounded-full"
                          style={{
                            backgroundColor: st ? stageAccentColor(st) : "#cbd5e1",
                          }}
                          aria-hidden
                        />
                        {st ? stageLabel(st, locale) : "—"}
                      </span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {money(leadCourseValue(lead))}
                    </TableCell>
                    <TableCell>
                      <span className="inline-flex items-center gap-2 text-sm">
                        <AvatarBubble name={asg?.name} url={asg?.avatarUrl} />
                        {asg?.name ?? "—"}
                      </span>
                    </TableCell>
                    <TableCell className="text-slate-500">{shortDate(lead.createdAt)}</TableCell>
                  </TableRow>
                )
              })}
              {leads.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-10 text-center text-sm text-slate-400">
                    {t("leads.emptyColumn")}
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Create */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("leads.add")}</DialogTitle>
            <DialogDescription>{t("leads.addHint")}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="space-y-1.5">
              <Label>{t("leads.fieldName")}</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>{t("leads.fieldPhone")}</Label>
              <Input
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{t("leads.fieldSource")}</Label>
                <Select
                  value={form.source}
                  onValueChange={(v) => setForm((f) => ({ ...f, source: v as LeadSource }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(
                      ["instagram", "telegram", "website", "referral", "other"] as LeadSource[]
                    ).map((s) => (
                      <SelectItem key={s} value={s}>
                        {sourceLabel(s)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>{t("leads.fieldValue")}</Label>
                <Input
                  type="number"
                  min={0}
                  value={form.estimatedValue}
                  onChange={(e) => setForm((f) => ({ ...f, estimatedValue: e.target.value }))}
                  placeholder="0"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>{t("leads.fieldParent")}</Label>
              <Input
                value={form.parentName}
                onChange={(e) => setForm((f) => ({ ...f, parentName: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>{t("groups.subject")}</Label>
              <Select
                value={form.subjectId || "none"}
                onValueChange={(v) => {
                  const subjectId = v === "none" ? "" : v
                  const fee = subjectId ? feeBySubject.get(subjectId) : undefined
                  setForm((f) => ({
                    ...f,
                    subjectId,
                    estimatedValue:
                      fee && fee > 0 ? String(fee) : f.estimatedValue,
                  }))
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t("leads.noSubject")}</SelectItem>
                  {subjects.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {locale === "uz" ? s.nameUz : locale === "ru" ? s.nameRu : s.nameEn}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>{t("leads.fieldNotes")}</Label>
              <Textarea
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              loading={saving}
              className="bg-emerald-600 hover:bg-emerald-700"
              onClick={() => void createLead()}
            >
              {t("common.add")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Loss reason */}
      <Dialog
        open={!!lossOpen}
        onOpenChange={(o) => {
          if (!o) {
            restoreDragSnapshot()
            setLossOpen(null)
          }
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("leads.lossTitle")}</DialogTitle>
            <DialogDescription>{t("leads.lossHint")}</DialogDescription>
          </DialogHeader>
          <Select value={lossReason} onValueChange={(v) => setLossReason(v as LeadLossReason)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(
                [
                  "price",
                  "location",
                  "schedule",
                  "competitor",
                  "no_answer",
                  "not_interested",
                  "other",
                ] as LeadLossReason[]
              ).map((r) => (
                <SelectItem key={r} value={r}>
                  {lossLabel(r)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                restoreDragSnapshot()
                setLossOpen(null)
              }}
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              onClick={() => {
                if (!lossOpen) return
                dragSnapshotRef.current = null
                void applyMove(lossOpen.leadId, lossOpen.stageId, lossReason).then(() =>
                  setLossOpen(null),
                )
              }}
            >
              {t("common.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={!!stageDeleteId}
        onOpenChange={(open) => {
          if (!open && !saving) setStageDeleteId(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("leads.deleteStageTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {stagePendingDelete
                ? t(
                    stagePendingDeleteCount > 0
                      ? "leads.deleteStageHint"
                      : "leads.deleteStageHintEmpty",
                    { name: stageLabel(stagePendingDelete, locale) },
                  )
                : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={saving}
              className="bg-rose-600 hover:bg-rose-700 focus:ring-rose-600"
              onClick={(e) => {
                e.preventDefault()
                void confirmDeleteStage()
              }}
            >
              {t("common.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Detail — CRM reference split layout */}
      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent
          showCloseButton={false}
          className="max-h-[min(92vh,880px)] gap-0 overflow-hidden rounded-2xl border-slate-200 p-0 shadow-xl sm:max-w-5xl"
        >
          {selected ? (
            <>
              <div className="flex items-center justify-end px-4 pb-1 pt-3.5">
                <DialogClose
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                  aria-label={t("common.close")}
                >
                  <X className="h-4 w-4" />
                </DialogClose>
              </div>

              <div className="grid max-h-[calc(min(92vh,880px)-3.25rem)] md:grid-cols-[1.55fr_1fr]">
                <div className="overflow-y-auto bg-white px-6 pb-6 pt-2 md:border-r md:border-slate-100">
                  <DialogHeader className="mb-5 space-y-0 text-left">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        {selectedStage ? (
                          <div className="mb-2 inline-flex items-center gap-2">
                            <span
                              className="h-4 w-1 rounded-full"
                              style={{ backgroundColor: stageAccentColor(selectedStage) }}
                              aria-hidden
                            />
                            <span className="text-xs font-medium text-slate-600">
                              {stageLabel(selectedStage, locale)}
                            </span>
                          </div>
                        ) : null}
                        <DialogTitle className="text-[22px] font-bold tracking-tight text-slate-900">
                          {selected.name}
                        </DialogTitle>
                        <DialogDescription className="mt-1 text-xs text-slate-400">
                          {t("leads.createdOn", { date: shortDate(selected.createdAt) })}
                        </DialogDescription>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        asChild
                        className="shrink-0 rounded-lg bg-sky-50 px-3.5 text-sky-700 shadow-none hover:bg-sky-100 hover:text-sky-800"
                      >
                        <a href={`tel:${selected.phone}`}>
                          <Phone className="mr-1.5 h-3.5 w-3.5" />
                          {t("leads.call")}
                        </a>
                      </Button>
                    </div>
                  </DialogHeader>

                  <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                    {t("leads.detailsSection")}
                  </p>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <DetailFieldCard
                      label={t("leads.fieldSource")}
                      value={sourceLabel(selected.source)}
                    />
                    <DetailFieldCard
                      label={t("leads.fieldValue")}
                      value={money(leadCourseValue(selected))}
                    />
                    <DetailFieldCard
                      label={t("groups.subject")}
                      value={
                        selectedSubject
                          ? locale === "uz"
                            ? selectedSubject.nameUz
                            : locale === "ru"
                              ? selectedSubject.nameRu
                              : selectedSubject.nameEn
                          : "—"
                      }
                    />
                    <DetailFieldCard
                      label={t("leads.fieldParent")}
                      value={
                        selected.parentName
                          ? `${selected.parentName}${selected.parentPhone ? ` · ${selected.parentPhone}` : ""}`
                          : "—"
                      }
                    />
                    <DetailFieldCard
                      className="sm:col-span-2"
                      label={t("leads.fieldPhone")}
                      value={selected.phone}
                    />
                    {selected.lossReason ? (
                      <DetailFieldCard
                        className="sm:col-span-2"
                        label={t("leads.lossTitle")}
                        value={lossLabel(selected.lossReason)}
                      />
                    ) : null}
                    <DetailFieldCard
                      className="sm:col-span-2"
                      label={t("leads.fieldNotes")}
                      value={selected.notes || "—"}
                    />
                  </div>

                  <div className="mt-7">
                    <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                      {t("leads.activityTimeline")}
                    </p>
                    <div className="rounded-xl bg-slate-100 px-4 py-4">
                      <ol className="relative space-y-4 border-l border-slate-200 pl-4">
                        {[...(selected.stageHistory || [])].reverse().map((h, idx) => {
                          const to = stageById.get(h.toStageId)
                          const stageName = to ? stageLabel(to, locale) : h.toStageId
                          return (
                            <li key={`${h.toStageId}-${idx}`} className="relative">
                              <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-[3px] ring-slate-100" />
                              <p className="text-sm font-semibold text-slate-900">
                                {h.note === "created"
                                  ? stageName
                                  : t("leads.stageMoved", { stage: stageName })}
                              </p>
                              <p className="mt-0.5 text-xs text-slate-400">
                                {formatRelativeTime(h.at)}
                                {h.changedByName ? ` · ${h.changedByName}` : ""}
                              </p>
                            </li>
                          )
                        })}
                        {[...(selected.comments || [])]
                          .slice()
                          .reverse()
                          .slice(0, 5)
                          .map((c) => (
                            <li key={c.id} className="relative">
                              <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-sky-400 ring-[3px] ring-slate-50" />
                              <p className="text-sm font-semibold text-slate-900">{c.text}</p>
                              <p className="mt-0.5 text-xs text-slate-400">
                                {c.authorName} · {formatRelativeTime(c.createdAt)}
                              </p>
                            </li>
                          ))}
                      </ol>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col overflow-y-auto px-5 pb-6 pt-2">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900">{t("leads.linkedContact")}</p>
                    <a
                      href={`tel:${selected.phone}`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:text-sky-700"
                    >
                      {t("leads.view")}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>

                  <div className="mb-5 flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3">
                    <AvatarBubble
                      name={selectedAssignee?.name ?? selected.name}
                      url={selectedAssignee?.avatarUrl}
                      size="md"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {selected.name}
                      </p>
                      <p className="truncate text-xs text-slate-400">{selected.phone}</p>
                    </div>
                    <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      {t("leads.contactBadge")}
                    </span>
                  </div>

                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                    {t("leads.generalInfo")}
                  </p>
                  <div className="mb-5 space-y-0.5">
                    <InfoRow
                      label={t("leads.filterAssignee")}
                      value={selectedAssignee?.name ?? t("leads.unassigned")}
                    />
                    <InfoRow label={t("leads.fieldPhone")} value={selected.phone} />
                    <InfoRow
                      label={t("leads.fieldParent")}
                      value={selected.parentName || "—"}
                    />
                    <InfoRow
                      label={t("groups.subject")}
                      value={
                        selectedSubject
                          ? locale === "uz"
                            ? selectedSubject.nameUz
                            : locale === "ru"
                              ? selectedSubject.nameRu
                              : selectedSubject.nameEn
                          : "—"
                      }
                    />
                  </div>

                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                    {t("leads.otherInfo")}
                  </p>
                  <div className="mb-5 space-y-0.5">
                    <InfoRow
                      label={t("leads.fieldSource")}
                      value={sourceLabel(selected.source)}
                    />
                    <InfoRow
                      label={t("leads.fieldCreated")}
                      value={shortDate(selected.createdAt)}
                    />
                    <InfoRow
                      label={t("leads.fieldUpdated")}
                      value={formatRelativeTime(selected.updatedAt)}
                    />
                    <InfoRow
                      label={t("leads.fieldNotes")}
                      value={selected.notes || "—"}
                    />
                  </div>

                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                    {t("leads.comments")}
                  </p>
                  <div className="mb-3 max-h-40 flex-1 space-y-2 overflow-y-auto">
                    {(selected.comments || []).length === 0 ? (
                      <p className="text-xs text-slate-400">{t("leads.noComments")}</p>
                    ) : (
                      selected.comments.map((c) => (
                        <div
                          key={c.id}
                          className="rounded-xl border border-slate-200 bg-white px-3 py-2"
                        >
                          <p className="text-sm text-slate-800">{c.text}</p>
                          <p className="mt-1 text-[11px] text-slate-400">
                            {c.authorName} · {formatRelativeTime(c.createdAt)}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="mt-auto flex gap-2">
                    <Input
                      ref={commentInputRef}
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      placeholder={t("leads.commentPlaceholder")}
                      className="h-9 rounded-lg border-slate-200 bg-white"
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && commentText.trim()) void submitComment()
                      }}
                    />
                    <Button
                      type="button"
                      loading={saving}
                      disabled={!commentText.trim()}
                      className="h-9 rounded-lg bg-sky-600 px-3 hover:bg-sky-700"
                      onClick={() => void submitComment()}
                    >
                      {t("common.add")}
                    </Button>
                  </div>
                </div>
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}

function DetailFieldCard({
  label,
  value,
  className,
}: {
  label: string
  value: string
  className?: string
}) {
  return (
    <div className={cn("rounded-xl border border-slate-200 bg-white px-3.5 py-3", className)}>
      <p className="text-[11px] text-slate-400">{label}</p>
      <p className="mt-1 text-sm font-medium text-slate-900">{value}</p>
    </div>
  )
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1.5 text-sm">
      <span className="shrink-0 text-slate-400">{label}</span>
      <span className="text-right font-medium text-slate-800">{value}</span>
    </div>
  )
}
