export const STAFF_PERMISSIONS = {
  STUDENTS_VIEW_ALL: "students.view_all",
  GROUPS_VIEW_ALL: "groups.view_all",
  HOMEWORK_VIEW_ALL: "homework.view_all",
  CONTROL_WORKS_VIEW_ALL: "control_works.view_all",
  PAYMENTS_VIEW_ALL: "payments.view_all",
  ENTRY_TESTS_VIEW_ALL: "entry_tests.view_all",
  LEADS_VIEW_ALL: "leads.view_all",
  LEADS_MANAGE: "leads.manage",
  LEADS_REASSIGN: "leads.reassign",
  ATTENDANCE_VIEW_ALL: "attendance.view_all",
  EXPENSES_VIEW_ALL: "expenses.view_all",
  EXPENSES_MANAGE: "expenses.manage",
  PAYROLL_VIEW_ALL: "payroll.view_all",
  SETTINGS_VIEW: "settings.view_all",
  BOT_MANAGE: "bot.manage",
  NOTIFICATIONS_SEND: "notifications.manage",
  STAFF_VIEW: "staff.view_all",
  AUDIT_VIEW: "audit.view_all",
  FINANCE_CREATE: "payments.manage",
} as const

export type StaffPermissionKey = (typeof STAFF_PERMISSIONS)[keyof typeof STAFF_PERMISSIONS]

export type StaffPermissionCategory =
  | "people"
  | "teaching"
  | "sales"
  | "finance"
  | "communication"
  | "admin"

export interface StaffPermissionDefinition {
  key: StaffPermissionKey
  category: StaffPermissionCategory
  label: string
  description: string
}

export const STAFF_PERMISSION_CATEGORIES: StaffPermissionCategory[] = [
  "people",
  "teaching",
  "sales",
  "finance",
  "communication",
  "admin",
]

export const STAFF_PERMISSION_CATALOG: StaffPermissionDefinition[] = [
  {
    key: STAFF_PERMISSIONS.STUDENTS_VIEW_ALL,
    category: "people",
    label: "View all students",
    description: "See every student in the organization, not only those in assigned groups.",
  },
  {
    key: STAFF_PERMISSIONS.GROUPS_VIEW_ALL,
    category: "people",
    label: "View all groups",
    description: "See and open every group, not only groups assigned to this teacher.",
  },
  {
    key: STAFF_PERMISSIONS.ATTENDANCE_VIEW_ALL,
    category: "teaching",
    label: "View all attendance",
    description: "See attendance for all groups, not only assigned ones.",
  },
  {
    key: STAFF_PERMISSIONS.HOMEWORK_VIEW_ALL,
    category: "teaching",
    label: "View all homework",
    description: "See homework for all groups, not only assigned ones.",
  },
  {
    key: STAFF_PERMISSIONS.CONTROL_WORKS_VIEW_ALL,
    category: "teaching",
    label: "View all progress tests",
    description: "See progress tests for all groups.",
  },
  {
    key: STAFF_PERMISSIONS.ENTRY_TESTS_VIEW_ALL,
    category: "teaching",
    label: "View all entry tests",
    description: "See entry / placement tests for all candidates.",
  },
  {
    key: STAFF_PERMISSIONS.LEADS_VIEW_ALL,
    category: "sales",
    label: "View leads pipeline",
    description: "Open the leads board and see candidates in the sales funnel.",
  },
  {
    key: STAFF_PERMISSIONS.LEADS_MANAGE,
    category: "sales",
    label: "Manage leads",
    description: "Create, move, and edit leads in the sales pipeline.",
  },
  {
    key: STAFF_PERMISSIONS.LEADS_REASSIGN,
    category: "sales",
    label: "Reassign leads",
    description: "Change the assignee on leads that already have an owner.",
  },
  {
    key: STAFF_PERMISSIONS.PAYMENTS_VIEW_ALL,
    category: "finance",
    label: "View all payments",
    description: "See payment records for all groups and students.",
  },
  {
    key: STAFF_PERMISSIONS.FINANCE_CREATE,
    category: "finance",
    label: "Manage payments",
    description: "Create and update payment records and cash operations.",
  },
  {
    key: STAFF_PERMISSIONS.EXPENSES_VIEW_ALL,
    category: "finance",
    label: "View expenses",
    description: "See organization expense records.",
  },
  {
    key: STAFF_PERMISSIONS.EXPENSES_MANAGE,
    category: "finance",
    label: "Manage expenses",
    description: "Create and edit organization expenses.",
  },
  {
    key: STAFF_PERMISSIONS.PAYROLL_VIEW_ALL,
    category: "finance",
    label: "View payroll",
    description: "See payroll information beyond own payouts.",
  },
  {
    key: STAFF_PERMISSIONS.NOTIFICATIONS_SEND,
    category: "communication",
    label: "Send notifications",
    description: "Send push notifications and announcements to students.",
  },
  {
    key: STAFF_PERMISSIONS.BOT_MANAGE,
    category: "communication",
    label: "Manage Telegram bot",
    description: "Manage bot invites, access codes, and subscribers.",
  },
  {
    key: STAFF_PERMISSIONS.SETTINGS_VIEW,
    category: "admin",
    label: "View settings",
    description: "Open organization settings (rooms, homework rules, etc.).",
  },
  {
    key: STAFF_PERMISSIONS.STAFF_VIEW,
    category: "admin",
    label: "View staff list",
    description: "See the staff directory in the admin panel.",
  },
  {
    key: STAFF_PERMISSIONS.AUDIT_VIEW,
    category: "admin",
    label: "View audit log",
    description: "Open organization activity / audit logs.",
  },
]

export function staffPermissionsByCategory() {
  return STAFF_PERMISSION_CATEGORIES.map((category) => ({
    category,
    items: STAFF_PERMISSION_CATALOG.filter((item) => item.category === category),
  })).filter((group) => group.items.length > 0)
}

export function permissionLabel(key: string): string {
  return STAFF_PERMISSION_CATALOG.find((p) => p.key === key)?.label ?? key
}

/** Simple yes/no extras that are not expressed as module CRUD cells. */
export const BINARY_STAFF_PERMISSIONS = [
  STAFF_PERMISSIONS.LEADS_REASSIGN,
  STAFF_PERMISSIONS.CONTROL_WORKS_VIEW_ALL,
  STAFF_PERMISSIONS.ENTRY_TESTS_VIEW_ALL,
  STAFF_PERMISSIONS.NOTIFICATIONS_SEND,
  STAFF_PERMISSIONS.BOT_MANAGE,
  STAFF_PERMISSIONS.AUDIT_VIEW,
] as const satisfies readonly StaffPermissionKey[]

const VIEW_ALL_TO_MODULE: Record<string, string> = {
  "students.view_all": "students",
  "groups.view_all": "groups",
  "homework.view_all": "homework",
  "payments.view_all": "payments",
  "leads.view_all": "leads",
  "attendance.view_all": "attendance",
  "expenses.view_all": "expenses",
  "payroll.view_all": "payroll",
  "settings.view_all": "settings",
  "staff.view_all": "staff",
}

const MANAGE_TO_MODULE: Record<string, string> = {
  "leads.manage": "leads",
  "payments.manage": "payments",
  "expenses.manage": "expenses",
}

const RBAC_ACTIONS = ["view", "create", "update", "delete"] as const

function isRbacStoredKey(key: string): boolean {
  const [base, scope] = key.split(":")
  if (scope && scope !== "own" && scope !== "all") return false
  const [module, action] = (base ?? "").split(".")
  if (!module || !action) return false
  return (RBAC_ACTIONS as readonly string[]).includes(action)
}

function permKey(module: string, action: string, scope: "own" | "all" = "all"): string {
  return scope === "all" ? `${module}.${action}` : `${module}.${action}:own`
}

/**
 * Split stored user extras into RBAC matrix keys + binary toggles.
 * Legacy view_all / manage keys are expanded into RBAC cells for editing.
 */
export function legacyExtrasToEditorState(stored: string[] | undefined | null): {
  rbac: string[]
  binary: Partial<Record<StaffPermissionKey, boolean>>
} {
  const rbac = new Set<string>()
  const binary: Partial<Record<StaffPermissionKey, boolean>> = {}
  for (const key of BINARY_STAFF_PERMISSIONS) binary[key] = false

  for (const raw of stored ?? []) {
    if (!raw) continue
    if ((BINARY_STAFF_PERMISSIONS as readonly string[]).includes(raw)) {
      binary[raw as StaffPermissionKey] = true
      continue
    }
    const viewModule = VIEW_ALL_TO_MODULE[raw]
    if (viewModule) {
      rbac.add(permKey(viewModule, "view", "all"))
      continue
    }
    const manageModule = MANAGE_TO_MODULE[raw]
    if (manageModule) {
      for (const action of RBAC_ACTIONS) rbac.add(permKey(manageModule, action, "all"))
      continue
    }
    if (isRbacStoredKey(raw)) {
      rbac.add(raw)
    }
  }

  return { rbac: [...rbac], binary }
}

/** Flatten editor state back into API-stored permission strings. */
export function editorStateToStoredPermissions(
  rbac: string[],
  binary: Partial<Record<StaffPermissionKey, boolean>>,
): string[] {
  const out = new Set<string>(rbac.filter(Boolean))
  for (const key of BINARY_STAFF_PERMISSIONS) {
    if (binary[key]) out.add(key)
  }
  return [...out]
}
