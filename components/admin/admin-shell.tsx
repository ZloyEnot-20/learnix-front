"use client"

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { ChevronDown, LogOut, Menu, PanelLeftClose, PanelLeftOpen } from "lucide-react"
import { OrgNewsBanner } from "@/components/admin/org-news-banner"
import { LanguageSwitcher } from "@/components/admin/language-switcher"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { cn } from "@/lib/utils"

const NAV_COLLAPSE_STORAGE_KEY = "learnix-admin-nav-collapsed"
const SIDEBAR_RAIL_STORAGE_KEY = "learnix-admin-sidebar-collapsed"
const NAV_SCROLL_STORAGE_KEY = "learnix-admin-nav-scroll"
const NAV_SECTION_ANIMATION_MS = 300
/** Survives Next.js remounts when /admin/[section] changes. */
let navScrollTopMemory = 0

function readNavScroll(): number {
  if (typeof window === "undefined") return navScrollTopMemory
  try {
    const raw = sessionStorage.getItem(NAV_SCROLL_STORAGE_KEY)
    if (raw != null) {
      const n = Number(raw)
      if (Number.isFinite(n) && n >= 0) {
        navScrollTopMemory = n
        return n
      }
    }
  } catch {
    // ignore
  }
  return navScrollTopMemory
}

function writeNavScroll(top: number) {
  navScrollTopMemory = top
  if (typeof window === "undefined") return
  try {
    sessionStorage.setItem(NAV_SCROLL_STORAGE_KEY, String(top))
  } catch {
    // ignore
  }
}

function readCollapsedSections(): Record<string, boolean> {
  if (typeof window === "undefined") return {}
  try {
    const raw = localStorage.getItem(NAV_COLLAPSE_STORAGE_KEY)
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {}
  } catch {
    return {}
  }
}

function readSidebarCollapsed(): boolean {
  if (typeof window === "undefined") return true
  try {
    const raw = localStorage.getItem(SIDEBAR_RAIL_STORAGE_KEY)
    // Default collapsed (icon rail) to match CRM reference.
    if (raw == null) return true
    return raw === "1"
  } catch {
    return true
  }
}

export interface NavItem {
  id: string
  label: string
  icon: React.ComponentType<{ className?: string }>
  badge?: string | number
  /** If set, clicking navigates to this URL instead of selecting a tab. */
  href?: string
}

export interface NavSection {
  label?: string
  items: NavItem[]
}

interface AdminShellProps {
  title: string
  subtitle?: string
  sections: NavSection[]
  active: string
  onSelect: (id: string) => void
  user: { name: string; email: string }
  headerExtras?: ReactNode
  /** Platform news / maintenance strip — mounted once inside the shell layout. */
  showOrgNewsBanner?: boolean
  /** Pipeline/kanban boards: no bottom padding so the board meets the viewport edge. */
  flushBottom?: boolean
  onLogout: () => void
  children: ReactNode
}

function navSectionKey(section: NavSection, idx: number): string {
  return section.label?.toLowerCase().replace(/\s+/g, "-") ?? `section-${idx}`
}

function NavTooltip({
  label,
  enabled,
  children,
}: {
  label: string
  enabled: boolean
  children: ReactNode
}) {
  if (!enabled) return <>{children}</>
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="right" sideOffset={10}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}

interface SideNavProps {
  sections: NavSection[]
  active: string
  collapsedSections: Record<string, boolean>
  onToggleSection: (key: string) => void
  onNavigate: (href: string | undefined, id: string) => void
  user: { name: string; email: string }
  onLogout: () => void
  scrollRef: React.RefObject<HTMLDivElement | null>
  compactHeader?: boolean
  /** Desktop icon-rail mode */
  rail?: boolean
}

function SideNav({
  sections,
  active,
  collapsedSections,
  onToggleSection,
  onNavigate,
  user,
  onLogout,
  scrollRef,
  compactHeader = false,
  rail = false,
}: SideNavProps) {
  const { t } = useI18n()

  return (
    // Fixed inner width so collapsing the aside only clips — no nav reflow / jank.
    <nav className="flex h-full w-64 flex-col bg-white">
      <div
        className={cn(
          "flex h-[4.25rem] shrink-0 items-center gap-2.5 px-3",
          compactHeader && "px-4",
        )}
      >
        <span
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground"
          aria-hidden
        >
          L
        </span>
        <span
          className={cn(
            "truncate text-lg font-bold tracking-tight text-slate-900 transition-opacity duration-200",
            rail ? "opacity-0" : "opacity-100",
          )}
        >
          Learnix
        </span>
      </div>

      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto overflow-x-hidden px-3 pb-4"
        onScroll={(e) => {
          writeNavScroll(e.currentTarget.scrollTop)
        }}
      >
        {sections.map((section, idx) => {
          const key = navSectionKey(section, idx)
          const isOpen = rail || !collapsedSections[key]
          const collapsible = !!section.label

          return (
            <div key={key} className={cn(idx > 0 && "mt-3")}>
              {collapsible ? (
                <div
                  className={cn(
                    "grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
                    rail ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100",
                  )}
                >
                  <div className="min-h-0 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => onToggleSection(key)}
                      aria-expanded={isOpen}
                      tabIndex={rail ? -1 : undefined}
                      className="mb-0.5 flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left transition-colors hover:bg-slate-50"
                    >
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        {section.label}
                      </span>
                      <ChevronDown
                        className={cn(
                          "h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-300 motion-reduce:transition-none",
                          isOpen && "rotate-180",
                        )}
                      />
                    </button>
                  </div>
                </div>
              ) : null}

              <CollapsibleNavItems open={!collapsible || isOpen}>
                {section.items.map((item) => {
                  const Icon = item.icon
                  const isActive = !item.href && active === item.id
                  return (
                    <NavTooltip key={item.id} label={item.label} enabled={rail}>
                      <button
                        type="button"
                        // Prevent focus scroll-into-view from jumping the nav list.
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => onNavigate(item.href, item.id)}
                        title={rail ? item.label : undefined}
                        aria-label={item.label}
                        className={cn(
                          "group relative flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors",
                          isActive
                            ? "bg-slate-900 text-white shadow-sm"
                            : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                        )}
                      >
                        <Icon
                          className={cn(
                            "h-4 w-4 shrink-0",
                            isActive ? "text-white" : "text-slate-400 group-hover:text-slate-700",
                          )}
                        />
                        <span
                          className={cn(
                            "flex-1 truncate text-left transition-opacity duration-200",
                            rail ? "opacity-0" : "opacity-100",
                          )}
                        >
                          {item.label}
                        </span>
                        {item.badge !== undefined && (
                          <span
                            className={cn(
                              "rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums transition-opacity duration-200",
                              isActive
                                ? "bg-white/15 text-white"
                                : "bg-slate-100 text-slate-600 group-hover:bg-slate-200",
                              rail ? "opacity-0" : "opacity-100",
                            )}
                          >
                            {item.badge}
                          </span>
                        )}
                      </button>
                    </NavTooltip>
                  )
                })}
              </CollapsibleNavItems>
            </div>
          )
        })}
      </div>

      <div className="border-t border-slate-200 px-3 py-3">
        <div
          className={cn(
            "flex items-center gap-3",
            rail && "flex-col justify-center gap-2",
          )}
        >
          <NavTooltip label={user.name} enabled={rail}>
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-blue-600 text-xs font-bold text-white"
              aria-hidden={rail ? undefined : true}
              title={rail ? user.name : undefined}
            >
              {initials(user.name)}
            </div>
          </NavTooltip>
          <div
            className={cn(
              "min-w-0 flex-1 transition-opacity duration-200",
              rail ? "pointer-events-none hidden opacity-0" : "opacity-100",
            )}
          >
            <p className="truncate text-sm font-semibold leading-tight text-slate-900">
              {user.name}
            </p>
            <p className="truncate text-xs leading-tight text-slate-500">{user.email}</p>
          </div>
          <NavTooltip label={t("common.logOut")} enabled={rail}>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("common.logOut")}
              onClick={onLogout}
              className="h-8 w-8 shrink-0 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </NavTooltip>
        </div>
      </div>
    </nav>
  )
}

export function AdminShell({
  title,
  subtitle,
  sections,
  active,
  onSelect,
  user,
  headerExtras,
  showOrgNewsBanner = false,
  flushBottom = false,
  onLogout,
  children,
}: AdminShellProps) {
  const { t } = useI18n()
  const router = useRouter()
  const desktopScrollRef = useRef<HTMLDivElement>(null)
  const mobileScrollRef = useRef<HTMLDivElement>(null)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [collapsedSections, setCollapsedSections] = useState(readCollapsedSections)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(readSidebarCollapsed)

  const applyScroll = (top = readNavScroll()) => {
    if (desktopScrollRef.current) desktopScrollRef.current.scrollTop = top
    if (mobileScrollRef.current) mobileScrollRef.current.scrollTop = top
  }

  const navigate = (href: string | undefined, id: string) => {
    const top =
      mobileScrollRef.current?.scrollTop ??
      desktopScrollRef.current?.scrollTop ??
      readNavScroll()
    writeNavScroll(top)

    if (href) router.push(href, { scroll: false })
    else onSelect(id)
    setMobileOpen(false)

    // Restore after route remount / paint (Next soft-nav can remount the page).
    requestAnimationFrame(() => {
      applyScroll(top)
      requestAnimationFrame(() => applyScroll(top))
    })
    window.setTimeout(() => applyScroll(top), 0)
    window.setTimeout(() => applyScroll(top), 50)
  }

  useEffect(() => {
    localStorage.setItem(NAV_COLLAPSE_STORAGE_KEY, JSON.stringify(collapsedSections))
  }, [collapsedSections])

  useEffect(() => {
    localStorage.setItem(SIDEBAR_RAIL_STORAGE_KEY, sidebarCollapsed ? "1" : "0")
  }, [sidebarCollapsed])

  useEffect(() => {
    sections.forEach((section, idx) => {
      const key = navSectionKey(section, idx)
      const hasActive = section.items.some((item) => !item.href && item.id === active)
      if (!hasActive) return
      setCollapsedSections((prev) => {
        if (!prev[key]) return prev
        const next = { ...prev }
        delete next[key]
        return next
      })
    })
  }, [active, sections])

  useLayoutEffect(() => {
    applyScroll()
  }, [active, collapsedSections, mobileOpen])

  useEffect(() => {
    applyScroll()
    const t1 = window.setTimeout(() => applyScroll(), 0)
    const t2 = window.setTimeout(() => applyScroll(), 80)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
    }
  }, [active])

  const toggleSection = (key: string) => {
    setCollapsedSections((prev) => {
      const next = { ...prev }
      if (next[key]) delete next[key]
      else next[key] = true
      return next
    })
  }

  const toggleRail = () => setSidebarCollapsed((v) => !v)

  return (
    <div className="min-h-screen bg-slate-50">
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 hidden border-r border-slate-200/80 bg-white will-change-[width] lg:block",
          "transition-[width] duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none",
          sidebarCollapsed ? "w-[4.25rem]" : "w-64",
        )}
      >
        {/* Clip nav reflow separately so the rail toggle can sit on the edge. */}
        <div className="h-full overflow-hidden">
          <SideNav
            sections={sections}
            active={active}
            collapsedSections={collapsedSections}
            onToggleSection={toggleSection}
            onNavigate={navigate}
            user={user}
            onLogout={onLogout}
            scrollRef={desktopScrollRef}
            rail={sidebarCollapsed}
          />
        </div>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={toggleRail}
              aria-label={
                sidebarCollapsed ? t("common.expandSidebar") : t("common.collapseSidebar")
              }
              aria-expanded={!sidebarCollapsed}
              className="absolute top-[1.375rem] right-0 z-40 flex h-6 w-6 translate-x-1/2 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-sm transition-colors hover:bg-slate-50 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-3.5 w-3.5" aria-hidden />
              ) : (
                <PanelLeftClose className="h-3.5 w-3.5" aria-hidden />
              )}
            </button>
          </TooltipTrigger>
          <TooltipContent side="right" sideOffset={8}>
            {sidebarCollapsed ? t("common.expandSidebar") : t("common.collapseSidebar")}
          </TooltipContent>
        </Tooltip>
      </aside>

      <div
        className={cn(
          "flex min-h-dvh flex-col transition-[padding] duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none",
          sidebarCollapsed ? "lg:pl-[4.25rem]" : "lg:pl-64",
          flushBottom && "h-dvh overflow-hidden",
        )}
      >
        {showOrgNewsBanner ? <OrgNewsBanner /> : null}
        <header className="sticky top-0 z-20 flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white/80 px-4 py-3 backdrop-blur lg:px-8">
          <div className="flex items-center gap-3">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  className="lg:hidden"
                  aria-label={t("common.openMenu")}
                >
                  <Menu className="h-4 w-4" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-72 p-0 sm:max-w-xs">
                <SideNav
                  sections={sections}
                  active={active}
                  collapsedSections={collapsedSections}
                  onToggleSection={toggleSection}
                  onNavigate={navigate}
                  user={user}
                  onLogout={onLogout}
                  scrollRef={mobileScrollRef}
                  compactHeader
                />
              </SheetContent>
            </Sheet>
            <div>
              <h1 className="text-lg font-bold text-slate-900 sm:text-xl">{title}</h1>
              {subtitle && (
                <p className="hidden text-xs text-slate-500 sm:block">{subtitle}</p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            {headerExtras}
          </div>
        </header>

        <main
          className={cn(
            "w-full flex-1 bg-white p-4 lg:p-8",
            flushBottom && "flex min-h-0 flex-col overflow-hidden pb-0 lg:pb-0",
          )}
        >
          {children}
        </main>
      </div>
    </div>
  )
}

function CollapsibleNavItems({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        "grid transition-[grid-template-rows,opacity] ease-in-out motion-reduce:transition-none",
        open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
      )}
      style={{ transitionDuration: `${NAV_SECTION_ANIMATION_MS}ms` }}
    >
      <div className="min-h-0 overflow-hidden">
        <div className="space-y-1 pt-0.5">{children}</div>
      </div>
    </div>
  )
}

function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase()
}
