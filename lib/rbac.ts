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
  notifications: "students",
  alerts: "settings",
  bot: "settings",
  finance: "payments",
  billing: "settings",
  settings: "settings",
  staff: "staff",
  audit: "staff",
  roles: "staff",
}
