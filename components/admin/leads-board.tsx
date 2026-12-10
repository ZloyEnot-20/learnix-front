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
  KeyboardSensor,
  MeasuringStrategy,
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
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
  type AnimateLayoutChanges,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import {
  Calendar,
  Check,
  ChevronDown,
  Clock,
  ExternalLink,
  GripVertical,
  LayoutGrid,
  List,
  ListFilter,
  Banknote,
  MessageSquareText,
  MoreVertical,
  Paperclip,
  Palette,
  Phone,
  Plus,
  Search,
  Settings,
  Trash2,
  UserPlus,
  X,
} from "lucide-react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useAuth, isAdminType } from "@/lib/auth-context"
import { STAFF_PERMISSIONS } from "@/lib/staff-permissions"
import { buildLeadsHref, parseLeadIdFromLocation } from "@/lib/leads-url"
import { stripLocaleFromPath } from "@/lib/i18n/path-locale"
import {
  getOrgNowMs,
  orgLocalToUtcMs,
  orgTodayDateString,
  orgWallParts,
} from "@/lib/org-time"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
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
import { AppDatePicker } from "@/components/ui/app-date-picker"
import { AppDateRangePicker } from "@/components/ui/app-date-range-picker"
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
  leadDisplayName,
  leadsApi,
  subjectsApi,
  type Lead,
  type LeadAssignee,
  type LeadFollowUp,
  type LeadLossReason,
  type LeadPriority,
  type LeadSource,
  type LeadStage,
  type Subject,
} from "@/lib/api"
import { cn } from "@/lib/utils"
import { Skeleton } from "@/components/ui/skeleton"

const LEAD_COLUMN_PAGE_SIZE = 10

type StagePageState = {
  total: number
  nextOffset: number
  hasMore: boolean
  loadingMore: boolean
}

function emptyStagePages(stageIds: string[]): Record<string, StagePageState> {
  const out: Record<string, StagePageState> = {}
  for (const id of stageIds) {
    out[id] = { total: 0, nextOffset: 0, hasMore: false, loadingMore: false }
  }
  return out
}

function bumpStageTotal(
  pages: Record<string, StagePageState>,
  stageId: string | null | undefined,
  delta: number,
): Record<string, StagePageState> {
  if (!stageId || !pages[stageId] || delta === 0) return pages
  const cur = pages[stageId]
  const total = Math.max(0, cur.total + delta)
  return {
    ...pages,
    [stageId]: {
      ...cur,
      total,
      hasMore: cur.nextOffset < total,
    },
  }
}

function toDatetimeLocalValue(ms: number) {
  const pad = (n: number) => String(n).padStart(2, "0")
  const p = orgWallParts(ms)
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`
}

function defaultFollowUpDue() {
  const p = orgWallParts(getOrgNowMs() + 60 * 60 * 1000)
  return toDatetimeLocalValue(
    orgLocalToUtcMs({
      year: p.year,
      month: p.month,
      day: p.day,
      hour: p.hour,
      minute: 0,
    }),
  )
}

function followUpPreset(kind: "1h" | "tomorrow" | "3d") {
  if (kind === "1h") return defaultFollowUpDue()
  const today = orgTodayDateString()
  const [y, m, d] = today.split("-").map(Number)
  const dayOffset = kind === "tomorrow" ? 1 : 3
  const end = new Date(Date.UTC(y, m - 1, d + dayOffset))
  return toDatetimeLocalValue(
    orgLocalToUtcMs({
      year: end.getUTCFullYear(),
      month: end.getUTCMonth() + 1,
      day: end.getUTCDate(),
      hour: 10,
      minute: 0,
    }),
  )
}

function activeFollowUps(lead: Lead | null | undefined): LeadFollowUp[] {
  if (!lead?.followUps?.length) return []
  return lead.followUps
    .filter((f) => !f.cancelledAt)
    .slice()
    .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime())
}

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
  easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
  sideEffects: defaultDropAnimationSideEffects({
    styles: {
      active: { opacity: "0.35" },
    },
  }),
}

const LEAD_DND_MEASURING = {
  // Remeasure while dragging so overflowed columns stay hittable (LX-245).
  droppable: { strategy: MeasuringStrategy.WhileDragging },
} as const

/** Skip dnd-kit layout FLIP while dragging — major source of jank with dense columns. */
const disableSortableLayoutAnimation: AnimateLayoutChanges = () => false

/** Fixed kanban column width — board scrolls as one surface; columns stretch to tallest. */
const LEAD_COLUMN_WIDTH_PX = 260
const LEAD_COLUMN_BG = "#f3f4f6"
const LEAD_COLUMN_CLASS =
  "lead-column flex min-h-full w-[260px] min-w-[260px] shrink-0 flex-col self-stretch rounded-t-2xl"

const DEFAULT_STAGE_HEX: Record<string, string> = {
  new: "#94a3b8",
  to_contact: "#6366f1",
  contacted: "#0ea5e9",
  trial: "#fbbf24",
  paid: "#10b981",
  lost: "#f43f5e",
}

const PROTECTED_STAGE_KEYS = new Set(["new"])

function userCanReassignLeads(user: {
  type: string
  permissions?: string[] | null
  legacyPermissions?: string[] | null
} | null): boolean {
  if (!user) return false
  if (isAdminType(user.type as "super_admin" | "admin" | "teacher" | "student")) return true
  const grants = [...(user.permissions ?? []), ...(user.legacyPermissions ?? [])]
  return grants.includes(STAFF_PERMISSIONS.LEADS_REASSIGN)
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

const LEAD_PRIORITIES: LeadPriority[] = ["low", "medium", "high"]

/** Same visual language as stage status: solid color dot + label. */
const PRIORITY_DOT: Record<LeadPriority, string> = {
  low: "#94a3b8",
  medium: "#f59e0b",
  high: "#f43f5e",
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
  return `${dd}/${mm}/${yyyy}`
}

const LeadCardVisual = memo(function LeadCardVisual({
  name,
  subtitle,
  valueLabel,
  dateLabel,
  commentCount,
  priority = "medium",
  assigneeName,
  assigneeAvatarUrl,
  variant = "idle",
  reserveDragHandle = false,
  showAssignToMe = false,
  assignPending = false,
  onAssignToMe,
}: {
  name: string
  subtitle?: string | null
  valueLabel: string
  dateLabel: string
  commentCount: number
  priority?: LeadPriority | null
  assigneeName?: string | null
  assigneeAvatarUrl?: string | null
  variant?: "idle" | "dragging" | "placeholder"
  /** Leave room for the absolute drag grip (sortable cards only). */
  reserveDragHandle?: boolean
  showAssignToMe?: boolean
  assignPending?: boolean
  onAssignToMe?: () => void
}) {
  const { t } = useI18n()
  const currentPriority: LeadPriority =
    priority && LEAD_PRIORITIES.includes(priority) ? priority : "medium"

  return (
    <div
      className={cn(
        "lead-card w-full select-none rounded-2xl border p-4 text-left",
        variant === "dragging" && "lead-card--dragging",
        variant === "placeholder" && "lead-card--placeholder",
        variant === "idle" &&
          "lead-card--idle border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_1px_3px_rgba(15,23,42,0.06)]",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="inline-flex max-w-[55%] items-center gap-2 text-[12px] font-medium text-slate-800">
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full"
            style={{ backgroundColor: PRIORITY_DOT[currentPriority] }}
            aria-hidden
          />
          <span className="truncate">{t(`leads.priority.${currentPriority}`)}</span>
        </span>

        <span
          className="inline-flex max-w-[45%] shrink-0 items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-emerald-700 ring-1 ring-inset ring-emerald-100"
          title={t("leads.fieldValue")}
        >
          <Banknote className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden />
          <span className="truncate">{valueLabel}</span>
        </span>
      </div>

      <p className="mt-3 line-clamp-2 text-[14px] font-semibold leading-5 tracking-tight text-slate-900">
        {name}
      </p>
      {subtitle ? (
        <p className="mt-1 line-clamp-2 text-[12px] leading-4 text-slate-500">{subtitle}</p>
      ) : null}

      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="inline-flex min-w-0 items-center gap-1.5 text-[12px] tabular-nums text-slate-700">
          <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-800" strokeWidth={1.75} aria-hidden />
          <span className="truncate">{dateLabel}</span>
        </span>
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-slate-700">
            <Paperclip className="h-3 w-3 text-slate-800" strokeWidth={1.75} aria-hidden />
            0
          </span>
          <span
            className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-slate-700"
            title={t("leads.commentsCount")}
          >
            <MessageSquareText className="h-3 w-3 text-slate-800" strokeWidth={1.75} aria-hidden />
            {commentCount}
          </span>
        </div>
      </div>

      <div
        className={cn(
          "mt-3 flex items-center gap-2 border-t border-slate-100 pt-2.5",
          reserveDragHandle && "pr-7",
        )}
      >
        {showAssignToMe ? (
          <button
            type="button"
            disabled={assignPending || !onAssignToMe}
            className="inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-sky-50 px-2.5 text-[12px] font-semibold text-sky-700 ring-1 ring-inset ring-sky-100 transition hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-60"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              onAssignToMe?.()
            }}
          >
            <UserPlus className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
            <span className="truncate">
              {assignPending ? t("common.loading") : t("leads.assignToMe")}
            </span>
          </button>
        ) : (
          <>
            <AvatarBubble name={assigneeName} url={assigneeAvatarUrl} />
            <span className="min-w-0 truncate text-[12px] font-medium text-slate-700">
              {assigneeName?.trim() || t("leads.unassigned")}
            </span>
          </>
        )}
      </div>
    </div>
  )
})

const SortableLeadCard = memo(function SortableLeadCard({
  leadId,
  stageId,
  name,
  subtitle,
  valueLabel,
  dateLabel,
  commentCount,
  priority,
  assigneeName,
  assigneeAvatarUrl,
  draggable = true,
  showAssignToMe = false,
  assignPending = false,
  onAssignToMe,
  onOpen,
}: {
  leadId: string
  stageId: string
  name: string
  subtitle?: string | null
  valueLabel: string
  dateLabel: string
  commentCount: number
  priority?: LeadPriority | null
  assigneeName?: string | null
  assigneeAvatarUrl?: string | null
  /** New-stage leads stay pinned until assigned — no drag handle. */
  draggable?: boolean
  showAssignToMe?: boolean
  assignPending?: boolean
  onAssignToMe?: (leadId: string) => void
  onOpen: (id: string) => void
}) {
  const { t } = useI18n()
  const { attributes, listeners, setNodeRef, transform, isDragging } = useSortable({
    id: leadId,
    data: { type: "lead", stageId },
    disabled: !draggable,
    animateLayoutChanges: disableSortableLayoutAnimation,
  })

  const handleOpen = useCallback(() => {
    onOpen(leadId)
  }, [onOpen, leadId])

  const handleAssign = useCallback(() => {
    onAssignToMe?.(leadId)
  }, [onAssignToMe, leadId])

  const style = useMemo(
    () => ({
      // While dragging, keep the slot fixed — only DragOverlay follows the pointer.
      transform: isDragging ? undefined : CSS.Translate.toString(transform),
      // No CSS transition while sorting — transitions fight transforms and stutter.
      transition: undefined,
    }),
    [transform, isDragging],
  )

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn("relative cursor-pointer", isDragging && "z-10")}
      onClick={handleOpen}
    >
      {!isDragging ? (
        <>
          <LeadCardVisual
            name={name}
            subtitle={subtitle}
            valueLabel={valueLabel}
            dateLabel={dateLabel}
            commentCount={commentCount}
            priority={priority}
            assigneeName={assigneeName}
            assigneeAvatarUrl={assigneeAvatarUrl}
            variant="idle"
            reserveDragHandle={draggable}
            showAssignToMe={showAssignToMe}
            assignPending={assignPending}
            onAssignToMe={showAssignToMe ? handleAssign : undefined}
          />
          {draggable ? (
            <button
              type="button"
              className="absolute bottom-3 right-3 inline-flex h-7 w-7 cursor-grab touch-none items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 active:cursor-grabbing"
              aria-label={t("control.aria.dragReorder", { label: name })}
              onClick={(e) => e.stopPropagation()}
              {...attributes}
              {...listeners}
            >
              <GripVertical className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
            </button>
          ) : null}
        </>
      ) : (
        <div className="lead-card lead-card--placeholder h-[10.5rem] w-full rounded-2xl border border-dashed border-slate-300 bg-slate-50/80" />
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
  paused = false,
}: {
  scrollRef: RefObject<HTMLDivElement | null>
  columnCounts: number[]
  stageKeys: string[]
  label: string
  hint: string
  /** Remount scroll listeners when the board DOM node swaps (e.g. edit mode). */
  remountKey: string | number | boolean
  /** Skip scroll/resize sync while a card is dragged (auto-scroll would thrash React). */
  paused?: boolean
}) {
  const trackRef = useRef<HTMLDivElement>(null)
  const draggingRef = useRef(false)
  const pausedRef = useRef(paused)
  pausedRef.current = paused
  const [metrics, setMetrics] = useState({
    scrollLeft: 0,
    clientWidth: 0,
    scrollWidth: 0,
  })

  const syncMetrics = useCallback(() => {
    if (pausedRef.current) return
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

  useEffect(() => {
    if (!paused) syncMetrics()
  }, [paused, syncMetrics])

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
  onDark = false,
}: {
  columnColor: string
  onChange: (color: string) => void
  onDark?: boolean
}) {
  const { t } = useI18n()
  const appliedColor = columnColor.toLowerCase()
  const selectedSwatch = vibrantSwatchForColumnColor(appliedColor)

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "relative inline-flex h-7 w-7 items-center justify-center rounded-md transition",
            onDark
              ? "text-white hover:bg-white/15 hover:text-white"
              : "text-slate-600 hover:bg-white hover:text-slate-900",
          )}
          aria-label={t("leads.stageColor")}
          title={t("leads.stageColor")}
        >
          <Palette className="h-3.5 w-3.5" strokeWidth={2} aria-hidden />
          <span
            className="absolute bottom-1 right-1 h-1.5 w-1.5 rounded-full ring-1 ring-white/90"
            style={{ backgroundColor: selectedSwatch }}
            aria-hidden
          />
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

function LeadCardSkeleton() {
  return (
    <div className="lead-card w-full rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_1px_3px_rgba(15,23,42,0.06)]">
      <div className="flex items-start justify-between gap-2">
        <Skeleton className="h-4 w-16 rounded-md" />
        <Skeleton className="h-4 w-14 rounded-md" />
      </div>
      <Skeleton className="mt-3 h-4 w-4/5" />
      <Skeleton className="mt-1.5 h-3 w-3/5" />
      <div className="mt-3 flex items-center justify-between gap-2">
        <Skeleton className="h-3.5 w-20" />
        <div className="flex gap-1.5">
          <Skeleton className="h-5 w-10 rounded-md" />
          <Skeleton className="h-5 w-10 rounded-md" />
        </div>
      </div>
      <div className="mt-3 flex items-center gap-2 border-t border-slate-100 pt-2.5">
        <Skeleton className="h-6 w-6 rounded-full" />
        <Skeleton className="h-3 w-24" />
      </div>
    </div>
  )
}

function LeadsKanbanSkeleton() {
  const boardRef = useRef<HTMLDivElement>(null)
  const [columns, setColumns] = useState(5)
  const cardsPerColumn = [3, 2, 4, 2, 3, 3]

  useEffect(() => {
    const el = boardRef.current
    if (!el) return
    const gap = 16
    const sync = () => {
      const width = el.clientWidth
      const count = Math.max(1, Math.floor((width + gap) / (LEAD_COLUMN_WIDTH_PX + gap)))
      setColumns(count)
    }
    sync()
    const ro = new ResizeObserver(sync)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" aria-busy="true" aria-label="Loading">
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Skeleton className="h-10 w-10 rounded-xl" />
        <Skeleton className="h-10 min-w-[12rem] flex-1 rounded-xl sm:max-w-xs" />
        <Skeleton className="ml-auto h-10 w-28 rounded-xl" />
        <Skeleton className="h-10 w-20 rounded-xl" />
        <Skeleton className="h-10 w-10 rounded-xl" />
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <div ref={boardRef} className="leads-kanban-scroll h-full w-full overflow-hidden">
          <div className="flex min-h-full w-full items-stretch gap-4">
            {Array.from({ length: columns }).map((_, colIdx) => {
              const cardCount = cardsPerColumn[colIdx % cardsPerColumn.length]
              return (
                <div
                  key={colIdx}
                  className="lead-column flex min-h-full min-w-0 flex-1 flex-col self-stretch rounded-t-2xl bg-[#f3f4f6]"
                >
                  <div className="sticky top-0 z-10 shrink-0 rounded-t-2xl bg-[#f3f4f6] px-2.5 pb-2 pt-2.5">
                    <div className="flex items-center gap-1.5">
                      <Skeleton className="h-4 w-24" />
                      <Skeleton className="h-5 w-6 rounded-full" />
                      <Skeleton className="ml-auto h-7 w-7 rounded-md" />
                    </div>
                    <Skeleton className="mt-2 h-3 w-16" />
                  </div>
                  <div className="flex flex-col gap-2.5 px-2.5 pb-3">
                    {Array.from({ length: cardCount }).map((_, cardIdx) => (
                      <LeadCardSkeleton key={cardIdx} />
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}

function ColumnLoadMoreSentinel({
  enabled,
  loading,
  onLoadMore,
  rootRef,
}: {
  enabled: boolean
  loading: boolean
  onLoadMore: () => void
  rootRef: RefObject<HTMLDivElement | null>
}) {
  const sentinelRef = useRef<HTMLDivElement>(null)
  const onLoadMoreRef = useRef(onLoadMore)
  onLoadMoreRef.current = onLoadMore

  useEffect(() => {
    if (!enabled) return
    const node = sentinelRef.current
    const root = rootRef.current
    if (!node || !root) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          onLoadMoreRef.current()
        }
      },
      { root, rootMargin: "160px 0px", threshold: 0 },
    )
    io.observe(node)
    return () => io.disconnect()
  }, [enabled, loading, rootRef])

  if (!enabled && !loading) return null

  return (
    <div ref={sentinelRef} className="flex flex-col gap-2.5 py-0.5" aria-hidden={!loading}>
      {loading ? (
        <>
          <LeadCardSkeleton />
          <LeadCardSkeleton />
        </>
      ) : (
        <div className="h-6" />
      )}
    </div>
  )
}

function ListLoadMoreSentinel({
  enabled,
  loading,
  onLoadMore,
}: {
  enabled: boolean
  loading: boolean
  onLoadMore: () => void
}) {
  const sentinelRef = useRef<HTMLDivElement>(null)
  const onLoadMoreRef = useRef(onLoadMore)
  onLoadMoreRef.current = onLoadMore

  useEffect(() => {
    if (!enabled) return
    const node = sentinelRef.current
    if (!node) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          onLoadMoreRef.current()
        }
      },
      { root: null, rootMargin: "240px 0px", threshold: 0 },
    )
    io.observe(node)
    return () => io.disconnect()
  }, [enabled, loading])

  if (!enabled && !loading) return null

  return (
    <div ref={sentinelRef} className="space-y-2 px-4 py-4">
      {loading ? (
        <>
          <Skeleton className="h-10 w-full rounded-lg" />
          <Skeleton className="h-10 w-full rounded-lg" />
        </>
      ) : (
        <div className="h-8" />
      )}
    </div>
  )
}

const StageColumn = memo(function StageColumn({
  stage,
  title,
  count,
  valueLabel,
  itemIds,
  onAdd,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
  scrollRootRef,
  children,
}: {
  stage: LeadStage
  title: string
  count: number
  valueLabel: string
  itemIds: string[]
  onAdd: (stageId: string) => void
  hasMore?: boolean
  loadingMore?: boolean
  onLoadMore?: () => void
  scrollRootRef?: RefObject<HTMLDivElement | null>
  children: ReactNode
}) {
  const { t } = useI18n()
  const columnBg = stageColumnColor(stage)
  const headerOnDark = isDarkHex(columnBg)
  const { setNodeRef, isOver } = useDroppable({
    id: stage.id,
    data: { type: "column", stageId: stage.id },
  })
  const handleAdd = useCallback(() => {
    onAdd(stage.id)
  }, [onAdd, stage.id])
  const handleLoadMore = useCallback(() => {
    onLoadMore?.()
  }, [onLoadMore])
  return (
    <div
      ref={setNodeRef}
      className={cn(LEAD_COLUMN_CLASS, isOver && "lead-column--over")}
      style={{ backgroundColor: columnBg }}
    >
      <div
        className="sticky top-0 z-10 shrink-0 rounded-t-2xl px-2.5 pb-2 pt-2.5"
        style={{ backgroundColor: columnBg }}
      >
        <div className="flex items-center gap-1.5">
          <p
            className={cn(
              "min-w-0 truncate text-[13px] font-semibold tracking-tight",
              headerOnDark ? "text-white" : "text-slate-900",
            )}
          >
            {title}
          </p>
          <span
            className={cn(
              "inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums",
              headerOnDark ? "bg-white/20 text-white" : "bg-sky-50 text-sky-700",
            )}
          >
            {count}
          </span>
          <button
            type="button"
            onClick={handleAdd}
            className={cn(
              "ml-auto inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md transition",
              headerOnDark
                ? "text-sky-200 hover:bg-white/15 hover:text-white"
                : "text-sky-600 hover:bg-sky-50 hover:text-sky-700",
            )}
            aria-label={t("common.add")}
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
        <p
          className={cn(
            "mt-1 text-[11px] font-medium tabular-nums tracking-tight",
            headerOnDark ? "text-white/75" : "text-slate-500",
          )}
        >
          {valueLabel}
        </p>
      </div>
      <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
        <div className="flex flex-col gap-2.5 px-2.5 pb-3">
          {children}
          {scrollRootRef ? (
            <ColumnLoadMoreSentinel
              enabled={hasMore && !loadingMore}
              loading={loadingMore}
              onLoadMore={handleLoadMore}
              rootRef={scrollRootRef}
            />
          ) : null}
        </div>
      </SortableContext>
    </div>
  )
})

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
            <StageColorPicker
              columnColor={columnBg}
              onChange={handleColorChange}
              onDark={headerOnDark}
            />
            <button
              type="button"
              disabled={!canDelete}
              onClick={onDelete}
              aria-label={t("leads.deleteStage")}
              title={
                canDelete
                  ? t("leads.deleteStage")
                  : PROTECTED_STAGE_KEYS.has(stage.key)
                    ? t("leads.deleteStageProtected")
                    : t("leads.deleteStageLast")
              }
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
  const { t, locale, formatMoney, formatRelativeTime, formatDateTime } = useI18n()
  const { toast } = useToast()
  const { user } = useAuth()
  const { groups } = useAdminData()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const appPath = stripLocaleFromPath(pathname)
  const canReassign = userCanReassignLeads(user)
  const [loading, setLoading] = useState(true)
  const [view, setView] = useState<ViewMode>("pipeline")
  const [stagesEditMode, setStagesEditMode] = useState(false)
  const [stages, setStages] = useState<LeadStage[]>([])
  const [leads, setLeads] = useState<Lead[]>([])
  const [stagePages, setStagePages] = useState<Record<string, StagePageState>>({})
  const stagePagesRef = useRef(stagePages)
  stagePagesRef.current = stagePages
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [assignees, setAssignees] = useState<LeadAssignee[]>([])
  const [sourceFilter, setSourceFilter] = useState("all")
  const [assigneeFilter, setAssigneeFilter] = useState("all")
  const [createdFrom, setCreatedFrom] = useState("")
  const [createdTo, setCreatedTo] = useState("")
  const [search, setSearch] = useState("")
  const [activeId, setActiveId] = useState<string | null>(null)
  const [activeWidth, setActiveWidth] = useState<number | null>(null)
  const [columnItems, setColumnItems] = useState<Record<string, string[]>>({})
  const columnItemsRef = useRef(columnItems)
  const dragSnapshotRef = useRef<Record<string, string[]> | null>(null)
  /** Blocks cross-column onDragOver thrash until layout settles (dnd-kit multi-container). */
  const recentlyMovedRef = useRef(false)
  const openedLeadFromQueryRef = useRef<string | null>(null)
  const [assigningId, setAssigningId] = useState<string | null>(null)
  const loadMoreInFlightRef = useRef<Set<string>>(new Set())

  const commitColumnItems = useCallback((next: Record<string, string[]>): boolean => {
    if (columnsEqual(columnItemsRef.current, next)) return false
    columnItemsRef.current = next
    setColumnItems(next)
    return true
  }, [])
  const [selected, setSelected] = useState<Lead | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [createStageId, setCreateStageId] = useState<string | null>(null)
  const [lossOpen, setLossOpen] = useState<{
    leadId: string
    stageId: string
    fromStageId?: string
  } | null>(null)
  const [lossReason, setLossReason] = useState<LeadLossReason>("other")
  const [lossComment, setLossComment] = useState("")
  const [stageDeleteId, setStageDeleteId] = useState<string | null>(null)
  const [commentText, setCommentText] = useState("")
  const [followUpOpen, setFollowUpOpen] = useState(false)
  const [followUpText, setFollowUpText] = useState("")
  const [followUpDue, setFollowUpDue] = useState(defaultFollowUpDue)
  const [saving, setSaving] = useState(false)
  const [nowMs, setNowMs] = useState(() => getOrgNowMs())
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
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const stageIdSet = useMemo(() => new Set(stages.map((s) => s.id)), [stages])
  const newStageId = useMemo(() => stages.find((s) => s.key === "new")?.id ?? null, [stages])
  const newStageIdRef = useRef(newStageId)
  newStageIdRef.current = newStageId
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

  const filterQuery = useMemo(
    () => ({
      source: sourceFilter === "all" ? undefined : sourceFilter,
      assigneeId: assigneeFilter === "all" ? undefined : assigneeFilter,
      from: createdFrom || undefined,
      to: createdTo || undefined,
      q: search.trim() || undefined,
    }),
    [assigneeFilter, createdFrom, createdTo, search, sourceFilter],
  )

  const load = useCallback(async () => {
    setLoading(true)
    loadMoreInFlightRef.current.clear()
    try {
      const query: Record<string, string | undefined> = {
        ...filterQuery,
        limit: String(LEAD_COLUMN_PAGE_SIZE),
      }
      const [board, subj, asg] = await Promise.all([
        leadsApi.board(query),
        subjectsApi.list(),
        leadsApi.assignees(),
      ])
      const merged: Lead[] = []
      const pages = emptyStagePages(board.stages.map((s) => s.id))
      for (const stage of board.stages) {
        const col = board.columns[stage.id]
        if (!col) continue
        for (const lead of col.items) merged.push(lead)
        pages[stage.id] = {
          total: col.total,
          nextOffset: col.items.length,
          hasMore: col.hasMore,
          loadingMore: false,
        }
      }
      setStages(board.stages)
      setLeads(merged)
      setStagePages(pages)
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
  }, [filterQuery, t, toast])

  const loadMoreForStage = useCallback(
    async (stageId: string) => {
      const page = stagePagesRef.current[stageId]
      if (!page?.hasMore || page.loadingMore) return
      if (loadMoreInFlightRef.current.has(stageId)) return
      loadMoreInFlightRef.current.add(stageId)
      setStagePages((prev) => {
        const cur = prev[stageId]
        if (!cur) return prev
        return { ...prev, [stageId]: { ...cur, loadingMore: true } }
      })
      try {
        const result = await leadsApi.listPage({
          ...filterQuery,
          stageId,
          limit: String(LEAD_COLUMN_PAGE_SIZE),
          offset: String(page.nextOffset),
        })
        setLeads((rows) => {
          const seen = new Set(rows.map((l) => l.id))
          const extra = result.items.filter((l) => !seen.has(l.id))
          if (extra.length === 0) return rows
          return [...rows, ...extra]
        })
        setStagePages((prev) => {
          const cur = prev[stageId]
          if (!cur) return prev
          const nextOffset = result.offset + result.items.length
          return {
            ...prev,
            [stageId]: {
              total: result.total,
              nextOffset,
              hasMore: result.hasMore,
              loadingMore: false,
            },
          }
        })
      } catch (err) {
        setStagePages((prev) => {
          const cur = prev[stageId]
          if (!cur) return prev
          return { ...prev, [stageId]: { ...cur, loadingMore: false } }
        })
        toast({
          title: t("leads.loadError"),
          description: err instanceof Error ? err.message : t("common.retry"),
          variant: "destructive",
        })
      } finally {
        loadMoreInFlightRef.current.delete(stageId)
      }
    },
    [filterQuery, t, toast],
  )

  const loadMoreVisibleStages = useCallback(async () => {
    const ids = stages
      .map((s) => s.id)
      .filter((id) => {
        const page = stagePagesRef.current[id]
        return Boolean(page?.hasMore && !page.loadingMore)
      })
    if (ids.length === 0) return
    await Promise.all(ids.map((id) => loadMoreForStage(id)))
  }, [loadMoreForStage, stages])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!selected || activeFollowUps(selected).length === 0) return
    setNowMs(getOrgNowMs())
    const id = window.setInterval(() => setNowMs(getOrgNowMs()), 15_000)
    return () => window.clearInterval(id)
  }, [selected])

  const syncLeadsUrl = useCallback(
    (leadId: string | null) => {
      const next = buildLeadsHref(leadId, locale)
      const currentLead = parseLeadIdFromLocation(pathname, searchParams)
      const currentPath = stripLocaleFromPath(pathname).replace(/\/$/, "")
      const nextPath = stripLocaleFromPath(next).replace(/\/$/, "")
      if (currentPath === nextPath && currentLead === leadId && !searchParams.toString()) return
      router.replace(next, { scroll: false })
    },
    [locale, pathname, router, searchParams],
  )

  useEffect(() => {
    if (loading) return
    if (!appPath.startsWith("/admin/leads")) return
    const leadId = parseLeadIdFromLocation(pathname, searchParams)
    if (!leadId) {
      if (!selected && openedLeadFromQueryRef.current) {
        openedLeadFromQueryRef.current = null
      }
      return
    }
    if (selected?.id === leadId) {
      openedLeadFromQueryRef.current = leadId
      return
    }
    if (openedLeadFromQueryRef.current === leadId) return

    let cancelled = false
    const openFromUrl = async () => {
      const existing = leads.find((l) => l.id === leadId)
      try {
        const lead = existing ?? (await leadsApi.get(leadId))
        if (cancelled) return
        openedLeadFromQueryRef.current = leadId
        setSelected(lead)
        setLeads((rows) => {
          if (rows.some((l) => l.id === lead.id)) {
            return rows.map((l) => (l.id === lead.id ? lead : l))
          }
          return [lead, ...rows]
        })
        // Normalize legacy `?leadId=` links to `/{locale}/admin/leads/:id`.
        syncLeadsUrl(lead.id)
      } catch (err) {
        if (cancelled) return
        openedLeadFromQueryRef.current = leadId
        toast({
          title: t("leads.loadError"),
          description: err instanceof Error ? err.message : t("common.retry"),
          variant: "destructive",
        })
        syncLeadsUrl(null)
      }
    }
    void openFromUrl()
    return () => {
      cancelled = true
    }
  }, [appPath, loading, leads, pathname, searchParams, selected?.id, syncLeadsUrl, t, toast])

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

  const totalLeadCount = useMemo(() => {
    const totals = Object.values(stagePages)
    if (totals.length === 0) return leads.length
    return totals.reduce((sum, page) => sum + page.total, 0)
  }, [leads.length, stagePages])

  const minimapColumnCounts = useMemo(
    () => stages.map((s) => byStage.get(s.id)?.length ?? 0),
    [stages, byStage],
  )

  const minimapStageKeys = useMemo(() => stages.map((s) => s.id), [stages])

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

  const cardSubtitle = useCallback(
    (lead: Lead) => {
      const notes = lead.notes?.trim()
      if (notes) return notes
      const subj = subjectLabel(lead.subjectId)
      if (subj) return `${sourceLabel(lead.source)} · ${subj}`
      return sourceLabel(lead.source)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [subjects, locale, t],
  )

  const openLead = useCallback(
    (id: string) => {
      const lead = leadById.get(id)
      if (!lead) return
      openedLeadFromQueryRef.current = id
      setSelected(lead)
      syncLeadsUrl(id)
    },
    [leadById, syncLeadsUrl],
  )

  const closeLead = useCallback(() => {
    // Keep openedLeadFromQueryRef set until the URL drops the lead id.
    // Clearing it here races router.replace and the URL effect re-opens the card.
    setSelected(null)
    syncLeadsUrl(null)
  }, [syncLeadsUrl])

  const openCreate = useCallback(
    (stageId?: string) => {
      setCreateStageId(stageId ?? stages.find((s) => s.key === "new")?.id ?? null)
      setCreateOpen(true)
    },
    [stages],
  )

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
    const target = stages.find((s) => s.id === stageDeleteId)
    if (target && PROTECTED_STAGE_KEYS.has(target.key)) {
      toast({ title: t("leads.deleteStageProtected"), variant: "destructive" })
      setStageDeleteId(null)
      return
    }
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
  }, [load, stageDeleteId, stages, t, toast])

  const stagePendingDelete = stageDeleteId
    ? stages.find((s) => s.id === stageDeleteId) ?? null
    : null
  const stagePendingDeleteCount = stageDeleteId
    ? stagePages[stageDeleteId]?.total ?? (byStage.get(stageDeleteId) ?? []).length
    : 0

  const columnTotal = useCallback(
    (stageId: string, loadedCount: number) => stagePages[stageId]?.total ?? loadedCount,
    [stagePages],
  )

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

  const applyMove = async (
    leadId: string,
    stageId: string,
    reason?: LeadLossReason,
    fromStageIdHint?: string | null,
    note?: string,
  ) => {
    const prev = leads
    const prevPages = stagePagesRef.current
    const fromStageId = fromStageIdHint ?? prev.find((l) => l.id === leadId)?.stageId
    setLeads((rows) => rows.map((l) => (l.id === leadId ? { ...l, stageId } : l)))
    if (fromStageId && fromStageId !== stageId) {
      setStagePages((pages) =>
        bumpStageTotal(bumpStageTotal(pages, fromStageId, -1), stageId, 1),
      )
    }
    try {
      const updated = await leadsApi.move(leadId, {
        stageId,
        lossReason: reason,
        note: note?.trim() || undefined,
      })
      setLeads((rows) => rows.map((l) => (l.id === updated.id ? updated : l)))
      if (selected?.id === updated.id) setSelected(updated)
      return true
    } catch (err) {
      setLeads(prev)
      setStagePages(prevPages)
      toast({
        title: t("leads.moveError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
      return false
    }
  }

  const requestStageChange = (leadId: string, stageId: string) => {
    if (!leadId || !stageId) return
    const lead = leadById.get(leadId) ?? (selected?.id === leadId ? selected : null)
    if (!lead || lead.stageId === stageId) return
    const stage = stageById.get(stageId)
    if (stage && PROTECTED_STAGE_KEYS.has(stage.key)) {
      toast({ title: t("leads.cannotMoveToNew"), variant: "destructive" })
      return
    }
    if (stage?.isLost) {
      setLossOpen({ leadId, stageId, fromStageId: lead.stageId })
      setLossReason("other")
      setLossComment("")
      return
    }
    void applyMove(leadId, stageId, undefined, lead.stageId).then((ok) => {
      if (ok) toast({ title: t("leads.statusChanged") })
    })
  }

  const assignLeadToMe = useCallback(
    async (leadId: string) => {
      if (!leadId || assigningId) return
      setAssigningId(leadId)
      const prevStageId = leadById.get(leadId)?.stageId
      try {
        const updated = await leadsApi.assignToMe(leadId)
        setLeads((rows) => rows.map((l) => (l.id === updated.id ? updated : l)))
        if (prevStageId && prevStageId !== updated.stageId) {
          setStagePages((pages) =>
            bumpStageTotal(bumpStageTotal(pages, prevStageId, -1), updated.stageId, 1),
          )
        }
        if (selected?.id === updated.id) setSelected(updated)
        toast({ title: t("leads.assignedToMe") })
      } catch (err) {
        toast({
          title: t("leads.assignError"),
          description: err instanceof Error ? err.message : t("common.retry"),
          variant: "destructive",
        })
      } finally {
        setAssigningId(null)
      }
    },
    [assigningId, leadById, selected?.id, t, toast],
  )

  const reassignLead = useCallback(
    async (leadId: string, assigneeId: string | null) => {
      const lead = leadById.get(leadId) ?? (selected?.id === leadId ? selected : null)
      if (!lead) return
      const prev = lead.assigneeId
      if ((prev || null) === (assigneeId || null)) return
      if (prev && assigneeId !== user?.id && !canReassign) {
        toast({ title: t("leads.reassignForbidden"), variant: "destructive" })
        return
      }
      setLeads((rows) =>
        rows.map((l) => (l.id === leadId ? { ...l, assigneeId } : l)),
      )
      if (selected?.id === leadId) {
        setSelected((cur) => (cur ? { ...cur, assigneeId } : cur))
      }
      try {
        const updated = await leadsApi.update(leadId, { assigneeId })
        setLeads((rows) => rows.map((l) => (l.id === updated.id ? updated : l)))
        if (selected?.id === leadId) setSelected(updated)
        toast({ title: t("leads.assigneeUpdated") })
      } catch (err) {
        setLeads((rows) =>
          rows.map((l) => (l.id === leadId ? { ...l, assigneeId: prev } : l)),
        )
        if (selected?.id === leadId) {
          setSelected((cur) => (cur ? { ...cur, assigneeId: prev } : cur))
        }
        toast({
          title: t("leads.assignError"),
          description: err instanceof Error ? err.message : t("common.retry"),
          variant: "destructive",
        })
      }
    },
    [canReassign, leadById, selected, t, toast, user?.id],
  )

  const setLeadPriority = useCallback(
    async (leadId: string, priority: LeadPriority) => {
      const lead = leadById.get(leadId) ?? (selected?.id === leadId ? selected : null)
      if (!lead || (lead.priority || "medium") === priority) return
      const prev = lead.priority || "medium"
      setLeads((rows) =>
        rows.map((l) => (l.id === leadId ? { ...l, priority } : l)),
      )
      if (selected?.id === leadId) {
        setSelected((cur) => (cur ? { ...cur, priority } : cur))
      }
      try {
        const updated = await leadsApi.update(leadId, { priority })
        setLeads((rows) => rows.map((l) => (l.id === updated.id ? updated : l)))
        if (selected?.id === leadId) setSelected(updated)
      } catch (err) {
        setLeads((rows) =>
          rows.map((l) => (l.id === leadId ? { ...l, priority: prev } : l)),
        )
        if (selected?.id === leadId) {
          setSelected((cur) => (cur ? { ...cur, priority: prev } : cur))
        }
        toast({
          title: t("leads.saveError"),
          description: err instanceof Error ? err.message : t("common.retry"),
          variant: "destructive",
        })
      }
    },
    [leadById, selected, t, toast],
  )

  const submitFollowUp = async () => {
    if (!selected || !followUpText.trim() || !followUpDue) return
    const due = new Date(followUpDue)
    if (Number.isNaN(due.getTime()) || due.getTime() <= getOrgNowMs()) {
      toast({ title: t("leads.followUpError"), variant: "destructive" })
      return
    }
    setSaving(true)
    try {
      const updated = await leadsApi.createFollowUp(selected.id, {
        text: followUpText.trim(),
        dueAt: due.toISOString(),
      })
      setSelected(updated)
      setLeads((rows) => rows.map((l) => (l.id === updated.id ? updated : l)))
      setFollowUpOpen(false)
      setFollowUpText("")
      setFollowUpDue(defaultFollowUpDue())
      toast({ title: t("leads.followUpSaved") })
    } catch (err) {
      toast({
        title: t("leads.followUpError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setSaving(false)
    }
  }

  const cancelFollowUp = async (followUpId: string) => {
    if (!selected) return
    setSaving(true)
    try {
      const updated = await leadsApi.cancelFollowUp(selected.id, followUpId)
      setSelected(updated)
      setLeads((rows) => rows.map((l) => (l.id === updated.id ? updated : l)))
    } catch (err) {
      toast({
        title: t("leads.followUpCancelError"),
        description: err instanceof Error ? err.message : t("common.retry"),
        variant: "destructive",
      })
    } finally {
      setSaving(false)
    }
  }

  const onDragStart = (e: DragStartEvent) => {
    const id = String(e.active.id)
    recentlyMovedRef.current = false
    lastOverIdRef.current = id
    const w = e.active.rect.current.initial?.width
    // Single paint for overlay + is-dragging CSS class.
    setActiveId(id)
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

    // Cannot move leads back into the protected "New" column.
    const blockedNewId = newStageIdRef.current
    if (blockedNewId && overCol === blockedNewId) return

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
    if (stage && PROTECTED_STAGE_KEYS.has(stage.key) && originStageId !== targetStageId) {
      restoreDragSnapshot()
      toast({ title: t("leads.cannotMoveToNew"), variant: "destructive" })
      return
    }
    if (stage?.isLost) {
      setLossOpen({ leadId, stageId: targetStageId, fromStageId: originStageId })
      setLossReason("other")
      setLossComment("")
      return
    }

    dragSnapshotRef.current = null
    await applyMove(leadId, targetStageId, undefined, originStageId)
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
      setStagePages((pages) => bumpStageTotal(pages, final.stageId, 1))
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

  if (loading && stages.length === 0) return <LeadsKanbanSkeleton />

  const selectedStage = selected ? stageById.get(selected.stageId) : null
  const selectedAssignee = selected?.assigneeId ? assigneeById.get(selected.assigneeId) : null
  const selectedSubject = selected?.subjectId
    ? subjects.find((s) => s.id === selected.subjectId)
    : null
  const selectedPriority: LeadPriority =
    selected?.priority && LEAD_PRIORITIES.includes(selected.priority)
      ? selected.priority
      : "medium"
  const filtersActive =
    sourceFilter !== "all" || assigneeFilter !== "all" || Boolean(createdFrom || createdTo)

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
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                {t("leads.filterCreated")}
              </p>
              <AppDateRangePicker
                from={createdFrom}
                to={createdTo}
                aria-label={t("leads.filterCreated")}
                placeholder={`${t("leads.filterCreatedFrom")} – ${t("leads.filterCreatedTo")}`}
                onChange={({ from, to }) => {
                  setCreatedFrom(from)
                  setCreatedTo(to)
                }}
              />
              {createdFrom || createdTo ? (
                <button
                  type="button"
                  className="text-[11px] font-medium text-slate-500 transition hover:text-slate-800"
                  onClick={() => {
                    setCreatedFrom("")
                    setCreatedTo("")
                  }}
                >
                  {t("leads.clearCreatedFilter")}
                </button>
              ) : null}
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
            <span className="text-slate-600">{t("leads.count", { n: totalLeadCount })}</span>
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
              key="leads-stages-edit"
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
                          count={columnTotal(stage.id, columnLeads.length)}
                          valueLabel={money(colValue)}
                          canDelete={stages.length > 1 && !PROTECTED_STAGE_KEYS.has(stage.key)}
                          onRename={(next) => void renameStageTitle(stage.id, next)}
                          onColorChange={(color) => setStageColor(stage.id, color)}
                          onDelete={() => setStageDeleteId(stage.id)}
                        >
                          {columnLeads.slice(0, 3).map((lead) => {
                            const asg = lead.assigneeId ? assigneeById.get(lead.assigneeId) : null
                            const isNewColumn = stage.key === "new"
                            return (
                              <LeadCardVisual
                                key={lead.id}
                                name={leadDisplayName(lead)}
                                subtitle={cardSubtitle(lead)}
                                valueLabel={money(leadCourseValue(lead))}
                                dateLabel={shortDate(lead.createdAt)}
                                commentCount={lead.comments?.length ?? 0}
                                priority={lead.priority || "medium"}
                                assigneeName={asg?.name}
                                assigneeAvatarUrl={asg?.avatarUrl}
                                variant="idle"
                                showAssignToMe={isNewColumn}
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
              key="leads-board"
              sensors={sensors}
              collisionDetection={leadCollisionDetection}
              measuring={LEAD_DND_MEASURING}
              autoScroll={{ threshold: { x: 0.12, y: 0.2 }, acceleration: 6 }}
              onDragStart={onDragStart}
              onDragOver={onDragOver}
              onDragCancel={onDragCancel}
              onDragEnd={(e) => void onDragEnd(e)}
            >
              <div
                ref={boardScrollRef}
                className={cn(
                  "leads-kanban-scroll h-full w-full overflow-auto",
                  activeId && "is-dragging",
                )}
              >
                <div className="flex min-h-full items-stretch gap-4">
                  {stages.map((stage) => {
                    const columnLeads = byStage.get(stage.id) ?? []
                    const itemIds = columnItems[stage.id] ?? []
                    const colValue = columnLeads.reduce((s, l) => s + leadCourseValue(l), 0)
                    const page = stagePages[stage.id]
                    return (
                      <StageColumn
                        key={stage.id}
                        stage={stage}
                        title={stageLabel(stage, locale)}
                        count={columnTotal(stage.id, columnLeads.length)}
                        valueLabel={money(colValue)}
                        itemIds={itemIds}
                        onAdd={openCreate}
                        hasMore={Boolean(page?.hasMore)}
                        loadingMore={Boolean(page?.loadingMore)}
                        onLoadMore={() => void loadMoreForStage(stage.id)}
                        scrollRootRef={boardScrollRef}
                      >
                        {columnLeads.map((lead) => {
                          const asg = lead.assigneeId ? assigneeById.get(lead.assigneeId) : null
                          const isNewColumn = stage.key === "new"
                          return (
                            <SortableLeadCard
                              key={lead.id}
                              leadId={lead.id}
                              stageId={stage.id}
                              name={leadDisplayName(lead)}
                              subtitle={cardSubtitle(lead)}
                              valueLabel={money(leadCourseValue(lead))}
                              dateLabel={shortDate(lead.createdAt)}
                              commentCount={lead.comments?.length ?? 0}
                              priority={lead.priority || "medium"}
                              assigneeName={asg?.name}
                              assigneeAvatarUrl={asg?.avatarUrl}
                              draggable={!isNewColumn}
                              showAssignToMe={isNewColumn}
                              assignPending={assigningId === lead.id}
                              onAssignToMe={assignLeadToMe}
                              onOpen={openLead}
                            />
                          )
                        })}
                      </StageColumn>
                    )
                  })}
                </div>
              </div>
              <DragOverlay dropAnimation={LEAD_DROP_ANIMATION} adjustScale={false}>
                {activeLead ? (
                  <div
                    className="pointer-events-none cursor-grabbing will-change-transform"
                    style={activeWidth ? { width: activeWidth } : undefined}
                  >
                    <LeadCardVisual
                      name={leadDisplayName(activeLead)}
                      subtitle={cardSubtitle(activeLead)}
                      valueLabel={money(leadCourseValue(activeLead))}
                      dateLabel={shortDate(activeLead.createdAt)}
                      commentCount={activeLead.comments?.length ?? 0}
                      priority={activeLead.priority || "medium"}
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
                      variant="dragging"
                      reserveDragHandle
                    />
                  </div>
                ) : null}
              </DragOverlay>
            </DndContext>
          )}

          <LeadsKanbanMinimap
            scrollRef={boardScrollRef}
            columnCounts={minimapColumnCounts}
            stageKeys={minimapStageKeys}
            label={t("leads.minimapLabel")}
            hint={t("leads.minimapHint")}
            remountKey={stagesEditMode ? "edit" : "board"}
            paused={Boolean(activeId)}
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
                    onClick={() => openLead(lead.id)}
                  >
                    <TableCell className="font-medium text-slate-900">
                      {leadDisplayName(lead)}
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
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            className="inline-flex h-8 max-w-full items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-700 shadow-sm hover:bg-slate-50"
                            aria-label={t("leads.changeStatus")}
                          >
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{
                                backgroundColor: st ? stageAccentColor(st) : "#cbd5e1",
                              }}
                              aria-hidden
                            />
                            <span className="truncate">
                              {st ? stageLabel(st, locale) : "—"}
                            </span>
                            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="w-56">
                          {stages.map((stage) => {
                            const active = stage.id === lead.stageId
                            const blockedReturn =
                              PROTECTED_STAGE_KEYS.has(stage.key) && !active
                            return (
                              <DropdownMenuItem
                                key={stage.id}
                                className="cursor-pointer gap-2"
                                disabled={active || saving || blockedReturn}
                                onSelect={() => requestStageChange(lead.id, stage.id)}
                              >
                                <span
                                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                                  style={{ backgroundColor: stageAccentColor(stage) }}
                                  aria-hidden
                                />
                                <span className="flex-1 truncate">
                                  {stageLabel(stage, locale)}
                                </span>
                                {active ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
                                ) : null}
                              </DropdownMenuItem>
                            )
                          })}
                        </DropdownMenuContent>
                      </DropdownMenu>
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
              {Object.values(stagePages).some((p) => p.hasMore || p.loadingMore) ? (
                <TableRow>
                  <TableCell colSpan={6} className="p-0">
                    <ListLoadMoreSentinel
                      enabled={Object.values(stagePages).some((p) => p.hasMore && !p.loadingMore)}
                      loading={Object.values(stagePages).some((p) => p.loadingMore)}
                      onLoadMore={() => void loadMoreVisibleStages()}
                    />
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
            setLossComment("")
          }
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("leads.lossTitle")}</DialogTitle>
            <DialogDescription>{t("leads.lossHint")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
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
            <div className="space-y-1.5">
              <Label htmlFor="lead-loss-comment">{t("leads.lossComment")}</Label>
              <Textarea
                id="lead-loss-comment"
                value={lossComment}
                onChange={(e) => setLossComment(e.target.value)}
                placeholder={t("leads.lossCommentPlaceholder")}
                rows={3}
                maxLength={2000}
                required
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                restoreDragSnapshot()
                setLossOpen(null)
                setLossComment("")
              }}
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              disabled={!lossComment.trim() || saving}
              loading={saving}
              onClick={() => {
                if (!lossOpen) return
                const note = lossComment.trim()
                if (!note) {
                  toast({
                    title: t("leads.lossCommentRequired"),
                    variant: "destructive",
                  })
                  return
                }
                dragSnapshotRef.current = null
                setSaving(true)
                void applyMove(
                  lossOpen.leadId,
                  lossOpen.stageId,
                  lossReason,
                  lossOpen.fromStageId,
                  note,
                ).then((ok) => {
                  setSaving(false)
                  if (ok) {
                    setLossOpen(null)
                    setLossComment("")
                    toast({ title: t("leads.statusChanged") })
                  }
                })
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

      <Dialog
        open={followUpOpen}
        onOpenChange={(open) => {
          if (!open && !saving) setFollowUpOpen(false)
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("leads.followUpTitle")}</DialogTitle>
            <DialogDescription>{t("leads.followUpHint")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="lead-followup-comment">{t("leads.followUpComment")}</Label>
              <Textarea
                id="lead-followup-comment"
                value={followUpText}
                onChange={(e) => setFollowUpText(e.target.value)}
                placeholder={t("leads.followUpCommentPlaceholder")}
                className="min-h-[96px] rounded-lg border-slate-200"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lead-followup-due">{t("leads.followUpWhen")}</Label>
              <AppDatePicker
                id="lead-followup-due"
                granularity="minute"
                value={followUpDue}
                onChange={setFollowUpDue}
                aria-label={t("leads.followUpWhen")}
                className="h-10"
              />
              <div className="flex flex-wrap gap-1.5 pt-1">
                {(
                  [
                    ["1h", "leads.followUpPreset1h"],
                    ["tomorrow", "leads.followUpPresetTomorrow"],
                    ["3d", "leads.followUpPreset3d"],
                  ] as const
                ).map(([kind, key]) => (
                  <button
                    key={kind}
                    type="button"
                    className="cursor-pointer rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:border-teal-300 hover:bg-teal-50 hover:text-teal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                    onClick={() => setFollowUpDue(followUpPreset(kind))}
                  >
                    {t(key)}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => setFollowUpOpen(false)}
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              loading={saving}
              disabled={!followUpText.trim() || !followUpDue}
              className="bg-teal-600 hover:bg-teal-700"
              onClick={() => void submitFollowUp()}
            >
              {t("leads.followUpSave")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Detail — CRM reference split layout */}
      <Dialog open={!!selected} onOpenChange={(o) => !o && closeLead()}>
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
                        <DialogTitle className="text-[22px] font-bold tracking-tight text-slate-900">
                          {leadDisplayName(selected)}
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
                          <Phone className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                          {t("leads.call")}
                        </a>
                      </Button>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            className={cn(
                              "inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 shadow-sm transition duration-150",
                              "hover:border-slate-300 hover:bg-slate-50",
                              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-1",
                            )}
                            aria-label={t("leads.changeStatus")}
                          >
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{
                                backgroundColor: selectedStage
                                  ? stageAccentColor(selectedStage)
                                  : "#94a3b8",
                              }}
                              aria-hidden
                            />
                            <span className="max-w-[10rem] truncate">
                              {selectedStage
                                ? stageLabel(selectedStage, locale)
                                : t("leads.fieldStage")}
                            </span>
                            <ChevronDown className="h-3.5 w-3.5 text-slate-400" aria-hidden />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="w-56">
                          <DropdownMenuLabel className="text-xs font-medium text-slate-500">
                            {t("leads.changeStatusHint")}
                          </DropdownMenuLabel>
                          <DropdownMenuSeparator />
                          {stages.map((stage) => {
                            const active = stage.id === selected.stageId
                            const blockedReturn =
                              PROTECTED_STAGE_KEYS.has(stage.key) && !active
                            return (
                              <DropdownMenuItem
                                key={stage.id}
                                className="cursor-pointer gap-2"
                                disabled={active || saving || blockedReturn}
                                onSelect={() => requestStageChange(selected.id, stage.id)}
                              >
                                <span
                                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                                  style={{ backgroundColor: stageAccentColor(stage) }}
                                  aria-hidden
                                />
                                <span className="flex-1 truncate">
                                  {stageLabel(stage, locale)}
                                </span>
                                {active ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
                                ) : null}
                              </DropdownMenuItem>
                            )
                          })}
                        </DropdownMenuContent>
                      </DropdownMenu>

                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            className={cn(
                              "inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 shadow-sm transition duration-150",
                              "hover:border-slate-300 hover:bg-slate-50",
                              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-1",
                            )}
                            aria-label={t("leads.priority")}
                          >
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: PRIORITY_DOT[selectedPriority] }}
                              aria-hidden
                            />
                            <span className="max-w-[10rem] truncate">
                              {t(`leads.priority.${selectedPriority}`)}
                            </span>
                            <ChevronDown className="h-3.5 w-3.5 text-slate-400" aria-hidden />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="w-56">
                          <DropdownMenuLabel className="text-xs font-medium text-slate-500">
                            {t("leads.priority")}
                          </DropdownMenuLabel>
                          <DropdownMenuSeparator />
                          {LEAD_PRIORITIES.map((p) => {
                            const active = p === selectedPriority
                            return (
                              <DropdownMenuItem
                                key={p}
                                className="cursor-pointer gap-2"
                                disabled={active || saving}
                                onSelect={() => void setLeadPriority(selected.id, p)}
                              >
                                <span
                                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                                  style={{ backgroundColor: PRIORITY_DOT[p] }}
                                  aria-hidden
                                />
                                <span className="flex-1 truncate">
                                  {t(`leads.priority.${p}`)}
                                </span>
                                {active ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
                                ) : null}
                              </DropdownMenuItem>
                            )
                          })}
                        </DropdownMenuContent>
                      </DropdownMenu>

                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-9 cursor-pointer rounded-lg border-teal-200 bg-teal-50 px-3 text-teal-800 shadow-none hover:bg-teal-100 hover:text-teal-900"
                        onClick={() => {
                          setFollowUpText("")
                          setFollowUpDue(defaultFollowUpDue())
                          setFollowUpOpen(true)
                        }}
                      >
                        <Clock className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                        {t("leads.followUp")}
                      </Button>
                    </div>
                  </DialogHeader>

                  <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-700">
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

                  {activeFollowUps(selected).length > 0 ? (
                    <div className="mt-6">
                      <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-700">
                        {t("leads.followUpPending")}
                      </p>
                      <div className="space-y-2">
                        {activeFollowUps(selected).map((fu) => {
                          const overdue = new Date(fu.dueAt).getTime() <= nowMs
                          return (
                            <div
                              key={fu.id}
                              className={cn(
                                "flex items-start gap-3 rounded-xl border px-3.5 py-3",
                                overdue
                                  ? "border-amber-200 bg-amber-50/80"
                                  : "border-teal-100 bg-teal-50/60",
                              )}
                            >
                              <Clock
                                className={cn(
                                  "mt-0.5 h-4 w-4 shrink-0",
                                  overdue ? "text-amber-700" : "text-teal-700",
                                )}
                                aria-hidden
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium text-slate-900">{fu.text}</p>
                                <p className="mt-0.5 text-xs text-slate-500">
                                  {t("leads.followUpDue", { date: formatDateTime(fu.dueAt) })}
                                  {fu.createdByName ? ` · ${fu.createdByName}` : ""}
                                </p>
                              </div>
                              {!overdue ? (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="h-8 shrink-0 cursor-pointer px-2 text-xs text-slate-500 hover:text-slate-800"
                                  disabled={saving}
                                  onClick={() => void cancelFollowUp(fu.id)}
                                >
                                  {t("leads.followUpCancel")}
                                </Button>
                              ) : null}
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  ) : null}

                  <div className="mt-7">
                    <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-700">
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

                  <div className="mb-5 flex items-center gap-3">
                    <AvatarBubble name={selected.name} url={null} size="md" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {leadDisplayName(selected)}
                      </p>
                      <p className="truncate text-xs text-slate-400">{selected.phone}</p>
                    </div>
                    <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      {t("leads.contactBadge")}
                    </span>
                  </div>

                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-900">
                    {t("leads.filterAssignee")}
                  </p>
                  <div className="mb-5">
                    <div className="flex items-center gap-3">
                      <AvatarBubble
                        name={selectedAssignee?.name ?? null}
                        url={selectedAssignee?.avatarUrl}
                        size="md"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {selectedAssignee?.name ?? t("leads.unassigned")}
                        </p>
                        <p className="truncate text-xs text-slate-400">
                          {selected.assigneeId
                            ? t("leads.assigneeHint")
                            : t("leads.assignHint")}
                        </p>
                      </div>
                      {canReassign ? (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              disabled={saving || Boolean(assigningId)}
                              className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                              aria-label={t("leads.reassign")}
                              title={t("leads.reassign")}
                            >
                              <MoreVertical className="h-4 w-4" aria-hidden />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-64">
                            <DropdownMenuLabel className="text-xs font-medium text-slate-500">
                              {t("leads.reassign")}
                            </DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              className="cursor-pointer gap-2"
                              disabled={!selected.assigneeId || saving}
                              onSelect={() => void reassignLead(selected.id, null)}
                            >
                              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[10px] font-semibold text-slate-500">
                                —
                              </span>
                              <span className="flex-1 truncate">{t("leads.unassigned")}</span>
                              {!selected.assigneeId ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
                              ) : null}
                            </DropdownMenuItem>
                            {assignees.map((a) => {
                              const active = a.id === selected.assigneeId
                              return (
                                <DropdownMenuItem
                                  key={a.id}
                                  className="cursor-pointer gap-2"
                                  disabled={active || saving}
                                  onSelect={() => void reassignLead(selected.id, a.id)}
                                >
                                  <AvatarBubble name={a.name} url={a.avatarUrl} />
                                  <span className="flex-1 truncate">{a.name}</span>
                                  {active ? (
                                    <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
                                  ) : null}
                                </DropdownMenuItem>
                              )
                            })}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : null}
                    </div>

                    {selectedStage?.key === "new" &&
                    selected.assigneeId !== user?.id &&
                    (!selected.assigneeId || canReassign) ? (
                      <button
                        type="button"
                        disabled={Boolean(assigningId) || saving}
                        className={cn(
                          "mt-3 inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 text-sm font-medium text-sky-800 transition",
                          "hover:border-sky-300 hover:bg-sky-100",
                          "disabled:cursor-not-allowed disabled:opacity-60",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-1",
                        )}
                        onClick={() => void assignLeadToMe(selected.id)}
                      >
                        <UserPlus className="h-3.5 w-3.5" aria-hidden />
                        {assigningId === selected.id
                          ? t("common.loading")
                          : t("leads.assignToMe")}
                      </button>
                    ) : null}
                  </div>

                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-900">
                    {t("leads.generalInfo")}
                  </p>
                  <div className="mb-5 space-y-0.5">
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

                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-900">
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

                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-900">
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
    <div className={cn("rounded-xl bg-white px-3.5 py-3", className)}>
      <p className="text-[11px] font-medium text-slate-900">{label}</p>
      <p className="mt-1 text-sm font-medium text-slate-500">{value}</p>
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
