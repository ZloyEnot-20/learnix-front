"use client"

import { useEffect, type ReactNode } from "react"
import { usePathname, useRouter } from "next/navigation"
import { useAuth, canAccessAdmin, isAdminRole } from "@/lib/auth-context"
import { Badge } from "@/components/ui/badge"
import {
  Users,
  LayoutDashboard,
  ClipboardList,
  GraduationCap,
  Wallet,
  UserSquare,
  ShieldAlert,
  Home,
  Bell,
  MessageSquare,
  Send,
  UserCog,
  ScrollText,
  CreditCard,
  BarChart3,
  Settings,
  Contact,
  Receipt,
  Landmark,
  Building2,
} from "lucide-react"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { stripLocaleFromPath } from "@/lib/i18n/path-locale"
import { ADMIN_GATED_SECTIONS, canAccessSection } from "@/lib/rbac"
import { AdminShell, type NavSection } from "@/components/admin/admin-shell"
import {
  AdminDataProvider,
  useAdminData,
} from "@/lib/admin-data-context"
import { AdminAlertsPoller } from "@/components/admin/admin-alerts-poller"
import LeadsBoard from "@/components/admin/leads-board"
import AdminTeachersSection from "@/components/admin/admin-teachers-section"
import { LeadOpenProvider } from "@/lib/lead-open-context"
import { StatusScreen } from "@/components/status-screen"
import { selectableGroups } from "@/lib/entry-test-group"
import { syncOrgClockFromHealth } from "@/lib/org-time"

/** Section ids for routing; display titles/subtitles come from `section.*` i18n keys. */
export const SECTION_TITLES: Record<string, { title: string; subtitle: string }> = {
  dashboard: { title: "", subtitle: "" },
  users: { title: "", subtitle: "" },
  teachers: { title: "", subtitle: "" },
  "homework-review": { title: "", subtitle: "" },
  notifications: { title: "", subtitle: "" },
  alerts: { title: "", subtitle: "" },
  groups: { title: "", subtitle: "" },
  students: { title: "", subtitle: "" },
  staff: { title: "", subtitle: "" },
  audit: { title: "", subtitle: "" },
  tests: { title: "", subtitle: "" },
  homework: { title: "", subtitle: "" },
  stats: { title: "", subtitle: "" },
  control: { title: "", subtitle: "" },
  entry: { title: "", subtitle: "" },
  leads: { title: "", subtitle: "" },
  exercises: { title: "", subtitle: "" },
  lessons: { title: "", subtitle: "" },
  bot: { title: "", subtitle: "" },
  finance: { title: "", subtitle: "" },
  expenses: { title: "", subtitle: "" },
  cash: { title: "", subtitle: "" },
  billing: { title: "", subtitle: "" },
  settings: { title: "", subtitle: "" },
  branches: { title: "", subtitle: "" },
}

export const SECTION_IDS = Object.keys(SECTION_TITLES)

/** @deprecated Prefer ADMIN_GATED_SECTIONS + canAccessSection from `@/lib/rbac`. */
export const ADMIN_ONLY_SECTIONS = ADMIN_GATED_SECTIONS

/** Removed from nav (duplicates / coming-soon duplicates). Deep links redirect to dashboard. */
export const NAV_HIDDEN_SECTIONS = new Set([
  "users",
  "homework-review",
  "entry",
  "tests",
  "control",
  "lessons",
  "subjects",
  "cash",
])

export function sectionFromPath(
  pathname: string,
  access?: {
    isOrgAdmin: boolean
    permissions?: string[] | null
    legacyPermissions?: string[] | null
  },
): string {
  const parts = stripLocaleFromPath(pathname).split("/").filter(Boolean)
  // ["admin"] or ["admin", "groups", ...]
  const segment = parts[0] === "admin" ? parts[1] : undefined
  if (!segment || !SECTION_IDS.includes(segment)) return "dashboard"
  if (segment === "manage") return "dashboard"
  if (NAV_HIDDEN_SECTIONS.has(segment)) return "dashboard"
  // Keep the URL segment even without access — the page shows «access denied».
  void access
  return segment
}

function AdminChromeInner({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth()
  const { t, localizePath } = useI18n()
  const { students, groups, homeworkCount, alertsUnread, ensureLists } = useAdminData()
  const router = useRouter()
  const pathname = usePathname()
  const appPath = stripLocaleFromPath(pathname)
  const orgAdmin = user ? isAdminRole(user.type) : false
  const isTeacher = user?.type === "teacher"
  const sectionAccess = {
    isOrgAdmin: orgAdmin,
    permissions: user?.permissions,
    legacyPermissions: user?.legacyPermissions,
    teachesEnglish: user?.teachesEnglish === true,
  }
  const canPollAlerts =
    orgAdmin || canAccessSection("alerts", sectionAccess) || canAccessSection("leads", sectionAccess)
  const activeTab = sectionFromPath(pathname, sectionAccess)

  useEffect(() => {
    const keys: Array<"students" | "groups" | "homeworkCount" | "alertsUnread"> = [
      "students",
      "groups",
      "homeworkCount",
    ]
    if (canPollAlerts) keys.push("alertsUnread")
    void ensureLists(keys)
  }, [ensureLists, canPollAlerts])

  useEffect(() => {
    void syncOrgClockFromHealth().catch(() => {})
    const id = window.setInterval(() => {
      void syncOrgClockFromHealth().catch(() => {})
    }, 60_000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    if (!user) return
    if (appPath === "/admin/speech") {
      router.replace(localizePath("/admin/settings"))
      return
    }
    if (appPath === "/admin/manage") {
      router.replace(localizePath("/admin"))
      return
    }
    const segment = appPath.split("/").filter(Boolean)[1]
    if (segment && !SECTION_IDS.includes(segment)) {
      router.replace(localizePath("/admin"))
      return
    }
    if (segment && NAV_HIDDEN_SECTIONS.has(segment)) {
      router.replace(localizePath("/admin"))
    }
  }, [appPath, localizePath, user, router])

  if (!user) return null

  const selectTab = (id: string) =>
    router.push(
      localizePath(id === "dashboard" ? "/admin" : `/admin/${id}`),
      { scroll: false },
    )

  const navLabel = (id: string, fallback: string) => {
    const key = `nav.${id}`
    const translated = t(key)
    return translated === key ? fallback : translated
  }

  const allowSection = (id: string) => canAccessSection(id, sectionAccess)

  const filterItems = <T extends { id: string }>(items: T[]) =>
    items.filter((item) => !NAV_HIDDEN_SECTIONS.has(item.id) && allowSection(item.id))

  const sections: NavSection[] = (
    orgAdmin
      ? [
          {
            id: "general",
            label: t("nav.general"),
            items: filterItems([
              { id: "dashboard", label: navLabel("dashboard", "dashboard"), icon: LayoutDashboard },
              {
                id: "alerts",
                label: navLabel("alerts", "alerts"),
                icon: Bell,
                badge: alertsUnread > 0 ? `+${alertsUnread}` : undefined,
                badgeVariant: "accent",
                ariaLabel:
                  alertsUnread > 0
                    ? t("alerts.navAriaUnread", { n: alertsUnread })
                    : undefined,
              },
            ]),
          },
          {
            id: "crm",
            label: t("nav.crm"),
            items: filterItems([
              { id: "leads", label: navLabel("leads", "leads"), icon: Contact },
            ]),
          },
          {
            id: "people",
            label: t("nav.people"),
            items: filterItems([
              { id: "teachers", label: navLabel("teachers", "teachers"), icon: GraduationCap },
              { id: "groups", label: navLabel("groups", "groups"), icon: Users },
              { id: "students", label: navLabel("students", "students"), icon: UserSquare, badge: students.length },
            ]),
          },
          {
            id: "teaching",
            label: t("nav.teaching"),
            items: filterItems([
              {
                id: "homework",
                label: navLabel("homework", "homework"),
                icon: ClipboardList,
                badge: homeworkCount,
              },
              { id: "stats", label: navLabel("stats", "stats"), icon: BarChart3 },
              { id: "exercises", label: navLabel("exercises", "exercises"), icon: GraduationCap },
            ]),
          },
          {
            id: "communication",
            label: t("nav.communication"),
            items: filterItems([
              {
                id: "notifications",
                label: navLabel("notifications", "notifications"),
                icon: MessageSquare,
              },
              { id: "bot", label: navLabel("bot", "bot"), icon: Send },
            ]),
          },
          {
            id: "money",
            label: t("nav.money"),
            items: filterItems([
              { id: "finance", label: navLabel("finance", "finance"), icon: Wallet },
              { id: "expenses", label: navLabel("expenses", "expenses"), icon: Receipt },
              { id: "cash", label: navLabel("cash", "cash"), icon: Landmark },
            ]),
          },
          {
            id: "administration",
            label: t("nav.administration"),
            items: filterItems([
              { id: "settings", label: navLabel("settings", "settings"), icon: Settings },
              { id: "branches", label: navLabel("branches", "branches"), icon: Building2 },
              { id: "billing", label: navLabel("billing", "billing"), icon: CreditCard },
              { id: "staff", label: navLabel("staff", "staff"), icon: UserCog },
              { id: "audit", label: navLabel("audit", "audit"), icon: ScrollText },
            ]),
          },
        ]
      : [
          {
            id: "general",
            label: t("nav.general"),
            items: filterItems([
              { id: "dashboard", label: navLabel("dashboard", "dashboard"), icon: LayoutDashboard },
              {
                id: "alerts",
                label: navLabel("alerts", "alerts"),
                icon: Bell,
                badge: alertsUnread > 0 ? `+${alertsUnread}` : undefined,
                badgeVariant: "accent",
                ariaLabel:
                  alertsUnread > 0
                    ? t("alerts.navAriaUnread", { n: alertsUnread })
                    : undefined,
              },
            ]),
          },
          {
            id: "crm",
            label: t("nav.crm"),
            items: filterItems([
              { id: "leads", label: navLabel("leads", "leads"), icon: Contact },
            ]),
          },
          {
            id: "people",
            label: t("nav.people"),
            items: filterItems([
              { id: "groups", label: navLabel("groups", "groups"), icon: Users },
              {
                id: "students",
                label: navLabel("students", "students"),
                icon: UserSquare,
                badge: students.length,
              },
            ]),
          },
          {
            id: "teaching",
            label: t("nav.teaching"),
            items: filterItems([
              {
                id: "homework",
                label: navLabel("homework", "homework"),
                icon: ClipboardList,
                badge: homeworkCount,
              },
              { id: "stats", label: navLabel("stats", "stats"), icon: BarChart3 },
              { id: "exercises", label: navLabel("exercises", "exercises"), icon: GraduationCap },
            ]),
          },
          {
            id: "communication",
            label: t("nav.communication"),
            items: filterItems([
              {
                id: "notifications",
                label: navLabel("notifications", "notifications"),
                icon: MessageSquare,
              },
              { id: "bot", label: navLabel("bot", "bot"), icon: Send },
            ]),
          },
          {
            id: "money",
            label: t("nav.money"),
            items: filterItems([
              { id: "finance", label: navLabel("finance", "finance"), icon: Wallet },
              { id: "expenses", label: navLabel("expenses", "expenses"), icon: Receipt },
              { id: "cash", label: navLabel("cash", "cash"), icon: Landmark },
            ]),
          },
          {
            id: "administration",
            label: t("nav.administration"),
            items: filterItems([
              { id: "settings", label: navLabel("settings", "settings"), icon: Settings },
              { id: "branches", label: navLabel("branches", "branches"), icon: Building2 },
              { id: "staff", label: navLabel("staff", "staff"), icon: UserCog },
              { id: "audit", label: navLabel("audit", "audit"), icon: ScrollText },
            ]),
          },
        ]
  ).filter((section) => section.items.length > 0)

  const manageableGroupCount = selectableGroups(groups).length
  const i18nTitle = t(`section.${activeTab}.title`)
  const i18nSubtitle =
    activeTab === "groups"
      ? t("groups.count", { n: manageableGroupCount })
      : isTeacher && activeTab === "dashboard"
        ? t("section.dashboard.teacherSubtitle")
        : isTeacher && activeTab === "finance"
          ? t("section.finance.teacherSubtitle")
          : t(`section.${activeTab}.subtitle`)
  const pageMeta = {
    title: i18nTitle.startsWith("section.") ? navLabel(activeTab, activeTab) : i18nTitle,
    subtitle: i18nSubtitle.startsWith("section.") ? "" : i18nSubtitle,
  }

  return (
    <AdminShell
      title={pageMeta.title}
      subtitle={pageMeta.subtitle}
      sections={sections}
      active={activeTab}
      onSelect={selectTab}
      user={{ name: user.name, email: user.email }}
      headerExtras={
        <Badge variant="secondary" className="hidden text-[11px] md:inline-flex">
          {t("chrome.headerCounts", {
            groups: manageableGroupCount,
            students: students.length,
          })}
        </Badge>
      }
      showOrgNewsBanner
      flushBottom={
        activeTab === "leads" || activeTab === "alerts" || activeTab === "expenses"
      }
      onLogout={logout}
    >
      <AdminAlertsPoller enabled={canPollAlerts} />
      {/* Keep entity boards in layout chrome so /admin/:section ↔ /admin/:section/:id does not remount them. */}
      {activeTab === "leads" && canAccessSection("leads", sectionAccess) ? (
        <LeadsBoard />
      ) : activeTab === "teachers" ? (
        <AdminTeachersSection />
      ) : (
        children
      )}
    </AdminShell>
  )
}

/** Persistent admin chrome — lives in layout so nav does not remount on section change. */
export function AdminChrome({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth()
  const { t } = useI18n()
  const router = useRouter()

  useEffect(() => {
    if (!isLoading && !user) {
      router.replace("/login")
    }
  }, [isLoading, user, router])

  if (isLoading || !user) {
    return (
      <div className="flex min-h-screen" aria-busy="true">
        <div className="hidden w-64 shrink-0 border-r border-slate-200 bg-white p-4 lg:block">
          <div className="h-8 w-28 animate-pulse rounded-md bg-slate-200" />
          <div className="mt-8 space-y-3">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-9 w-full animate-pulse rounded-lg bg-slate-100" />
            ))}
          </div>
        </div>
        <div className="flex flex-1 flex-col">
          <div className="flex h-14 items-center gap-3 border-b border-slate-200 px-4 lg:px-6">
            <div className="h-8 w-8 animate-pulse rounded-lg bg-slate-200 lg:hidden" />
            <div className="h-5 w-40 animate-pulse rounded-md bg-slate-200" />
          </div>
          <div className="flex-1 space-y-4 p-4 lg:p-6">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-20 animate-pulse rounded-2xl bg-slate-100" />
              ))}
            </div>
            <div className="h-64 animate-pulse rounded-2xl bg-slate-100" />
          </div>
        </div>
      </div>
    )
  }

  if (!canAccessAdmin(user.type)) {
    return (
      <StatusScreen
        code="403"
        icon={<ShieldAlert className="h-7 w-7" />}
        title={t("common.accessDenied")}
        description={t("common.accessDeniedAdmin")}
        actions={[
          { label: t("common.goToDashboard"), href: "/dashboard", icon: <Home className="h-4 w-4" /> },
        ]}
      />
    )
  }

  return (
    <AdminDataProvider>
      <LeadOpenProvider>
        <AdminChromeInner>{children}</AdminChromeInner>
      </LeadOpenProvider>
    </AdminDataProvider>
  )
}
