"use client"

import { useEffect, useState, type ReactNode } from "react"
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
  Inbox,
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
} from "lucide-react"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { subjectsApi } from "@/lib/api"
import { ADMIN_GATED_SECTIONS, canAccessSection } from "@/lib/rbac"
import { AdminShell, type NavSection } from "@/components/admin/admin-shell"
import {
  AdminDataProvider,
  useAdminData,
} from "@/lib/admin-data-context"
import { StatusScreen } from "@/components/status-screen"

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
])

const ENGLISH_ONLY_SECTIONS = new Set(["exercises", "stats"])

export function sectionFromPath(
  pathname: string,
  access?: {
    isOrgAdmin: boolean
    permissions?: string[] | null
    legacyPermissions?: string[] | null
  },
): string {
  const parts = pathname.split("/").filter(Boolean)
  // ["admin"] or ["admin", "groups", ...]
  const segment = parts[0] === "admin" ? parts[1] : undefined
  if (!segment || !SECTION_IDS.includes(segment)) return "dashboard"
  if (segment === "manage") return "dashboard"
  if (NAV_HIDDEN_SECTIONS.has(segment)) return "dashboard"
  if (
    access &&
    !canAccessSection(segment, {
      isOrgAdmin: access.isOrgAdmin,
      permissions: access.permissions,
      legacyPermissions: access.legacyPermissions,
    })
  ) {
    return "dashboard"
  }
  return segment
}

function AdminChromeInner({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth()
  const { t } = useI18n()
  const { students, groups, homeworkCount, ensureLists } = useAdminData()
  const router = useRouter()
  const pathname = usePathname()
  const orgAdmin = user ? isAdminRole(user.type) : false
  const isTeacher = user?.type === "teacher"
  const sectionAccess = {
    isOrgAdmin: orgAdmin,
    permissions: user?.permissions,
    legacyPermissions: user?.legacyPermissions,
  }
  const activeTab = sectionFromPath(pathname, sectionAccess)
  const [hasEnglishGroups, setHasEnglishGroups] = useState(true)

  useEffect(() => {
    void ensureLists(["students", "groups", "homeworkCount"])
  }, [ensureLists])

  useEffect(() => {
    let cancelled = false
    subjectsApi
      .meta()
      .then((meta) => {
        if (!cancelled) setHasEnglishGroups(meta.hasEnglishGroups)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [groups.length])

  useEffect(() => {
    if (!user) return
    if (pathname === "/admin/speech") {
      router.replace("/admin/settings")
      return
    }
    if (pathname === "/admin/manage") {
      router.replace("/admin")
      return
    }
    const segment = pathname.split("/").filter(Boolean)[1]
    if (segment && !SECTION_IDS.includes(segment)) {
      router.replace("/admin")
      return
    }
    if (segment && NAV_HIDDEN_SECTIONS.has(segment)) {
      router.replace("/admin")
      return
    }
    if (
      segment &&
      !canAccessSection(segment, {
        isOrgAdmin: isAdminRole(user.type),
        permissions: user.permissions,
        legacyPermissions: user.legacyPermissions,
      })
    ) {
      router.replace("/admin")
    }
  }, [pathname, user, router])

  if (!user) return null

  const selectTab = (id: string) =>
    router.push(id === "dashboard" ? "/admin" : `/admin/${id}`, { scroll: false })

  const navLabel = (id: string, fallback: string) => {
    const key = `nav.${id}`
    const translated = t(key)
    return translated === key ? fallback : translated
  }

  const allowSection = (id: string) => {
    if (!hasEnglishGroups && ENGLISH_ONLY_SECTIONS.has(id)) return false
    return canAccessSection(id, sectionAccess)
  }

  const filterItems = <T extends { id: string }>(items: T[]) =>
    items.filter((item) => allowSection(item.id))

  const sections: NavSection[] = (
    orgAdmin
      ? [
          {
            label: t("nav.general"),
            items: filterItems([
              { id: "dashboard", label: navLabel("dashboard", "dashboard"), icon: LayoutDashboard },
            ]),
          },
          {
            label: t("nav.people"),
            items: filterItems([
              { id: "teachers", label: navLabel("teachers", "teachers"), icon: GraduationCap },
              { id: "groups", label: navLabel("groups", "groups"), icon: Users, badge: groups.length },
              { id: "students", label: navLabel("students", "students"), icon: UserSquare, badge: students.length },
              { id: "leads", label: navLabel("leads", "leads"), icon: Contact },
            ]),
          },
          {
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
            label: t("nav.communication"),
            items: filterItems([
              {
                id: "notifications",
                label: navLabel("notifications", "notifications"),
                icon: MessageSquare,
              },
              { id: "alerts", label: navLabel("alerts", "alerts"), icon: Inbox },
              { id: "bot", label: navLabel("bot", "bot"), icon: Send },
            ]),
          },
          {
            label: t("nav.money"),
            items: filterItems([
              { id: "finance", label: navLabel("finance", "finance"), icon: Wallet },
              { id: "expenses", label: navLabel("expenses", "expenses"), icon: Receipt },
              { id: "cash", label: navLabel("cash", "cash"), icon: Landmark },
            ]),
          },
          {
            label: t("nav.administration"),
            items: filterItems([
              { id: "settings", label: navLabel("settings", "settings"), icon: Settings },
              { id: "billing", label: navLabel("billing", "billing"), icon: CreditCard },
              { id: "staff", label: navLabel("staff", "staff"), icon: UserCog },
              { id: "audit", label: navLabel("audit", "audit"), icon: ScrollText },
            ]),
          },
        ]
      : [
          {
            label: t("nav.general"),
            items: filterItems([
              { id: "dashboard", label: navLabel("dashboard", "dashboard"), icon: LayoutDashboard },
            ]),
          },
          {
            label: t("nav.people"),
            items: filterItems([
              { id: "groups", label: navLabel("groups", "groups"), icon: Users, badge: groups.length },
              {
                id: "students",
                label: navLabel("students", "students"),
                icon: UserSquare,
                badge: students.length,
              },
              { id: "leads", label: navLabel("leads", "leads"), icon: Contact },
            ]),
          },
          {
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
            label: t("nav.communication"),
            items: filterItems([
              {
                id: "notifications",
                label: navLabel("notifications", "notifications"),
                icon: MessageSquare,
              },
              { id: "alerts", label: navLabel("alerts", "alerts"), icon: Inbox },
              { id: "bot", label: navLabel("bot", "bot"), icon: Send },
            ]),
          },
          {
            label: t("nav.money"),
            items: filterItems([
              { id: "finance", label: navLabel("finance", "finance"), icon: Wallet },
              { id: "expenses", label: navLabel("expenses", "expenses"), icon: Receipt },
              { id: "cash", label: navLabel("cash", "cash"), icon: Landmark },
            ]),
          },
          {
            label: t("nav.administration"),
            items: filterItems([
              { id: "settings", label: navLabel("settings", "settings"), icon: Settings },
              { id: "staff", label: navLabel("staff", "staff"), icon: UserCog },
              { id: "audit", label: navLabel("audit", "audit"), icon: ScrollText },
            ]),
          },
        ]
  ).filter((section) => section.items.length > 0)

  const i18nTitle = t(`section.${activeTab}.title`)
  const i18nSubtitle =
    isTeacher && activeTab === "dashboard"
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
          {t("chrome.headerCounts", { groups: groups.length, students: students.length })}
        </Badge>
      }
      showOrgNewsBanner
      flushBottom={activeTab === "leads" || activeTab === "alerts"}
      onLogout={logout}
    >
      {children}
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
      <AdminChromeInner>{children}</AdminChromeInner>
    </AdminDataProvider>
  )
}
