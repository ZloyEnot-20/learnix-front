export function can(
  permissions: string[] | undefined | null,
  module: string,
  action: string,
  needScope: "own" | "all" = "all",
): boolean {
  if (!permissions?.length) return false
  const allKey = `${module}.${action}`
  const ownKey = `${module}.${action}:own`
  if (permissions.includes(allKey) || permissions.includes(`${module}.${action}:all`)) {
    return true
  }
  if (needScope === "own" && permissions.includes(ownKey)) return true
  return false
}

export function canViewModule(permissions: string[] | undefined | null, module: string): boolean {
  return can(permissions, module, "view", "own") || can(permissions, module, "view", "all")
}

/** Map admin section ids to RBAC modules. */
export const SECTION_MODULE: Record<string, string | null> = {
  dashboard: null,
  users: "students",
  teachers: "staff",
  groups: "groups",
  students: "students",
  entry: "leads",
  leads: "leads",
  "homework-review": "homework",
  homework: "homework",
  stats: "homework",
  exercises: "homework",
  tests: "homework",
  control: "homework",
  lessons: "groups",
  /** Gated via legacy grant — not via students.* (teachers already have students.view:own). */
  notifications: null,
  alerts: "settings",
  bot: "settings",
  finance: "payments",
  expenses: "expenses",
  cash: "payments",
  billing: "settings",
  settings: "settings",
  branches: "settings",
  staff: "staff",
  audit: "staff",
}

/** Sections that stay admin-type-only unless an explicit legacy grant unlocks them. */
export const ADMIN_GATED_SECTIONS = new Set([
  "users",
  "notifications",
  "alerts",
  "staff",
  "audit",
  "billing",
  "settings",
  "branches",
])

/** English-only product surfaces (LX-34). */
export const ENGLISH_GATED_SECTIONS = new Set([
  "exercises",
  "stats",
  "entry",
  "control",
  "lessons",
  "tests",
])

/** Legacy extra grants that unlock admin-gated sections for non-admin staff. */
const ADMIN_SECTION_LEGACY_GRANTS: Record<string, string[]> = {
  notifications: ["notifications.manage"],
  alerts: ["settings.view_all", "bot.manage"],
  settings: ["settings.view_all", "bot.manage"],
  branches: ["settings.view_all"],
  staff: ["staff.view_all"],
  audit: ["audit.view_all", "staff.view_all"],
}

function hasLegacyGrant(legacyPermissions: string[] | undefined | null, keys: string[]): boolean {
  if (!legacyPermissions?.length) return false
  return keys.some((key) => legacyPermissions.includes(key))
}

/**
 * Whether a staff user may open an admin section.
 * Uses resolved RBAC `permissions` plus legacy grants for admin-gated areas.
 */
export function canAccessSection(
  sectionId: string,
  opts: {
    isOrgAdmin: boolean
    permissions?: string[] | null
    legacyPermissions?: string[] | null
    teachesEnglish?: boolean | null
  },
): boolean {
  const { isOrgAdmin, permissions, legacyPermissions, teachesEnglish } = opts

  if (ENGLISH_GATED_SECTIONS.has(sectionId) && teachesEnglish !== true) {
    return false
  }

  if (ADMIN_GATED_SECTIONS.has(sectionId)) {
    if (isOrgAdmin) {
      // fall through to module check below
    } else if (sectionId === "alerts" && canViewModule(permissions, "leads")) {
      return true
    } else {
      const grants = ADMIN_SECTION_LEGACY_GRANTS[sectionId]
      if (!grants) return false
      if (!hasLegacyGrant(legacyPermissions, grants)) {
        // Also accept resolved RBAC for settings/staff-backed sections.
        if (sectionId === "settings" || sectionId === "alerts" || sectionId === "branches") {
          if (!canViewModule(permissions, "settings")) return false
        } else if (sectionId === "staff" || sectionId === "audit") {
          if (!canViewModule(permissions, "staff")) return false
        } else {
          return false
        }
      }
    }
  }

  if (sectionId === "notifications") {
    return isOrgAdmin || hasLegacyGrant(legacyPermissions, ADMIN_SECTION_LEGACY_GRANTS.notifications)
  }

  const module = SECTION_MODULE[sectionId]
  if (!module) return true
  if (!permissions?.length) return false
  return canViewModule(permissions, module)
}
