"use client"

import { useEffect, useState, type ReactNode } from "react"
import { usePathname, useRouter } from "next/navigation"
import { useAuth, canAccessAdmin, isAdminRole } from "@/lib/auth-context"
import { Badge } from "@/components/ui/badge"
import {
  Users,
  LayoutDashboard,
  ShieldCheck,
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
} from "lucide-react"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { subjectsApi } from "@/lib/api"
import { canViewModule, SECTION_MODULE } from "@/lib/rbac"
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
  billing: { title: "", subtitle: "" },
  settings: { title: "", subtitle: "" },
  roles: { title: "", subtitle: "" },
}

export const SECTION_IDS = Object.keys(SECTION_TITLES)

export const ADMIN_ONLY_SECTIONS = new Set([
  "users",
  "notifications",
  "alerts",
  "staff",
  "audit",
  "billing",
  "settings",
  "roles",
])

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

export function sectionFromPath(pathname: string, isAdmin: boolean): string {
  const parts = pathname.split("/").filter(Boolean)
  // ["admin"] or ["admin", "groups", ...]
  const segment = parts[0] === "admin" ? parts[1] : undefined
  if (!segment || !SECTION_IDS.includes(segment)) return "dashboard"
  if (segment === "manage") return "dashboard"
  if (NAV_HIDDEN_SECTIONS.has(segment)) return "dashboard"
  if (ADMIN_ONLY_SECTIONS.has(segment) && !isAdmin) return "dashboard"
  return segment
}

function roleBadge(roleOrType: string, t: (key: string) => string) {
  const key = roleOrType.toLowerCase()
  if (key === "teacher" || key.includes("учител") || key.includes("o'qituv")) {
    return {
      label: roleOrType === "teacher" ? t("role.teacher") : roleOrType,
      icon: GraduationCap,
      className: "border-violet-200 bg-violet-50 text-violet-700",
    }
  }
  if (key === "super_admin") {
    return {
      label: t("role.superAdmin"),
      icon: ShieldCheck,
      className: "border-amber-200 bg-amber-50 text-amber-700",
    }
  }
  return {
    label: roleOrType === "admin" ? t("role.admin") : roleOrType,
    icon: ShieldCheck,
    className: "border-rose-200 bg-rose-50 text-rose-700",
  }
}

function AdminChromeInner({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth()
  const { t } = useI18n()
  const { students, groups, homeworkCount, ensureLists } = useAdminData()
  const router = useRouter()
  const pathname = usePathname()
  const orgAdmin = user ? isAdminRole(user.type) : false
  const isTeacher = user?.type === "teacher"
  const activeTab = sectionFromPath(pathname, orgAdmin)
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
    if (segment && ADMIN_ONLY_SECTIONS.has(segment) && !isAdminRole(user.type)) {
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
    const module = SECTION_MODULE[id]
    if (!module) return true
    const perms = user.permissions
    if (!perms?.length) return true
    return canViewModule(perms, module)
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
              { id: "alerts", label: navLabel("alerts", "alerts"), icon: Bell },
              { id: "bot", label: navLabel("bot", "bot"), icon: Send },
            ]),
          },
          {
            label: t("nav.money"),
            items: filterItems([{ id: "finance", label: navLabel("finance", "finance"), icon: Wallet }]),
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
            items: filterItems([{ id: "bot", label: navLabel("bot", "bot"), icon: Send }]),
          },
          {
            label: t("nav.money"),
            items: filterItems([{ id: "finance", label: navLabel("finance", "finance"), icon: Wallet }]),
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
      role={roleBadge(user.role?.name ?? user.type, t)}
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
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-12 w-12 animate-pulse rounded-full bg-muted" />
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
