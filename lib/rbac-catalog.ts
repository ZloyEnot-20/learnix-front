/** Frontend mirror of backend `constants/rbac.js` for role editor UI. */

export const RBAC_MODULES = [
  "leads",
  "students",
  "groups",
  "attendance",
  "homework",
  "payments",
  "expenses",
  "payroll",
  "staff",
  "settings",
] as const

export const RBAC_ACTIONS = ["view", "create", "update", "delete"] as const

export type RbacModule = (typeof RBAC_MODULES)[number]
export type RbacAction = (typeof RBAC_ACTIONS)[number]
export type RbacScope = "own" | "all" | "none"

export function permKey(module: string, action: string, scope: "own" | "all" = "all"): string {
  return scope === "all" ? `${module}.${action}` : `${module}.${action}:own`
}

/** Resolve cell state from a role permissions list. */
export function scopeFor(
  permissions: string[] | undefined | null,
  module: string,
  action: string,
): RbacScope {
  if (!permissions?.length) return "none"
  if (
    permissions.includes(`${module}.${action}`) ||
    permissions.includes(`${module}.${action}:all`)
  ) {
    return "all"
  }
  if (permissions.includes(`${module}.${action}:own`)) return "own"
  return "none"
}

export function setScope(
  permissions: string[],
  module: string,
  action: string,
  scope: RbacScope,
): string[] {
  const without = permissions.filter(
    (p) =>
      p !== `${module}.${action}` &&
      p !== `${module}.${action}:all` &&
      p !== `${module}.${action}:own`,
  )
  if (scope === "none") return without
  return [...without, permKey(module, action, scope === "own" ? "own" : "all")]
}
