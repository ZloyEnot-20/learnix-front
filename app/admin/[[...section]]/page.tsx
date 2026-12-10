"use client"

import { useEffect, useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import { useAuth, isAdminRole } from "@/lib/auth-context"
import { Badge } from "@/components/ui/badge"
import { BookOpen, Clock, Layers } from "lucide-react"
import TestsList from "@/components/admin/tests-list"
import GroupsManager from "@/components/admin/groups-manager"
import StudentsManager from "@/components/admin/students-manager"
import HomeworkManager from "@/components/admin/homework-manager"
import EntryTestManager from "@/components/admin/entry-test-manager"
import ExercisesSection from "@/components/admin/exercises-section"
import TelegramBotSection from "@/components/admin/telegram-bot-section"
import FinanceManager from "@/components/admin/finance-manager"
import ExpensesManager from "@/components/admin/expenses-manager"
import CashRegister from "@/components/admin/cash-register"
import UsersManager from "@/components/admin/users-manager"
import AuditSection from "@/components/admin/audit-section"
import OrgBillingSection from "@/components/admin/org-billing-section"
import OrgSettingsSection from "@/components/admin/org-settings-section"
import BranchesManager from "@/components/admin/branches-manager"
import OverviewDashboard from "@/components/admin/overview-dashboard"
import { useI18n } from "@/lib/i18n/i18n-provider"
import AdminUsersSection from "@/components/admin/admin-users-section"
import AdminHomeworkReviewSection from "@/components/admin/admin-homework-review-section"
import AdminPushNotificationsSection from "@/components/admin/admin-push-notifications-section"
import AdminAlertsSection from "@/components/admin/admin-alerts-section"
import ExerciseStatsSection from "@/components/admin/exercise-stats-section"
import { invalidateHomeworkCount } from "@/lib/admin-cache"
import { useAdminData, type AdminListKey } from "@/lib/admin-data-context"
import { Card, CardContent } from "@/components/ui/card"
import { can, canAccessSection } from "@/lib/rbac"
import { sectionFromPath } from "@/components/admin/admin-chrome"

const SECTION_LIST_NEEDS: Record<string, AdminListKey[]> = {
  dashboard: ["students", "groups", "homeworkCount"],
  users: ["students", "groups"],
  teachers: ["students", "groups"],
  "homework-review": ["students", "groups", "homeworkCount"],
  notifications: ["students", "groups"],
  groups: ["students", "groups"],
  students: ["students", "groups"],
  homework: ["students", "groups", "homeworkCount"],
  entry: ["students"],
  exercises: ["groups"],
  finance: ["students", "groups"],
  expenses: [],
  cash: [],
  bot: ["students"],
}

const SECTIONS_NEED_EXERCISES = new Set(["homework", "exercises", "homework-review"])

function ProgressTestSoon() {
  const { t } = useI18n()
  return (
    <Card className="overflow-hidden">
      <div className="border-b border-slate-100 bg-gradient-to-br from-slate-50 to-white px-6 py-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-white shadow-sm">
              <Layers className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-semibold text-slate-900">{t("section.control.title")}</h2>
                <Badge
                  variant="secondary"
                  className="text-[10px] font-semibold uppercase tracking-wide"
                >
                  {t("common.soon")}
                </Badge>
              </div>
              <p className="mt-1 max-w-xl text-sm text-slate-500">{t("soon.progressBlurb")}</p>
            </div>
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-500">
            <Clock className="h-3.5 w-3.5" />
            {t("common.comingSoon")}
          </div>
        </div>
      </div>
      <CardContent className="p-6">
        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/80 px-4 py-8 text-center">
          <p className="text-sm font-medium text-slate-700">{t("common.notAvailableYet")}</p>
          <p className="mt-1 text-xs text-slate-400">{t("section.control.subtitle")}</p>
        </div>
      </CardContent>
    </Card>
  )
}

function LiveLessonsSoon() {
  const { t } = useI18n()
  return (
    <Card className="overflow-hidden">
      <div className="border-b border-slate-100 bg-gradient-to-br from-slate-50 to-white px-6 py-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-white shadow-sm">
              <BookOpen className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-semibold text-slate-900">{t("section.lessons.title")}</h2>
                <Badge
                  variant="secondary"
                  className="text-[10px] font-semibold uppercase tracking-wide"
                >
                  {t("common.soon")}
                </Badge>
              </div>
              <p className="mt-1 max-w-xl text-sm text-slate-500">{t("soon.lessonsBlurb")}</p>
            </div>
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-500">
            <Clock className="h-3.5 w-3.5" />
            {t("common.comingSoon")}
          </div>
        </div>
      </div>
      <CardContent className="p-6">
        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/80 px-4 py-8 text-center">
          <p className="text-sm font-medium text-slate-700">{t("common.notAvailableYet")}</p>
          <p className="mt-1 text-xs text-slate-400">{t("section.lessons.subtitle")}</p>
        </div>
      </CardContent>
    </Card>
  )
}

export default function AdminSectionPage() {
  const { user } = useAuth()
  const { t, localizePath } = useI18n()
  const { ensureLists, ensureExercisesCatalog } = useAdminData()
  const router = useRouter()
  const pathname = usePathname()
  const orgAdmin = user ? isAdminRole(user.type) : false
  const isTeacher = user?.type === "teacher"
  const sectionAccess = {
    isOrgAdmin: orgAdmin,
    permissions: user?.permissions,
    legacyPermissions: user?.legacyPermissions,
    teachesEnglish: user?.teachesEnglish === true,
  }
  const activeTab = sectionFromPath(pathname, sectionAccess)
  const [refreshKey, setRefreshKey] = useState(0)

  const selectTab = (id: string) =>
    router.push(
      localizePath(id === "dashboard" ? "/admin" : `/admin/${id}`),
      { scroll: false },
    )

  useEffect(() => {
    const keys = SECTION_LIST_NEEDS[activeTab]
    // Use cache/TTL — do not force-refresh on every Groups tab entry (rate-limit storm).
    if (keys?.length) void ensureLists(keys)
    if (SECTIONS_NEED_EXERCISES.has(activeTab)) void ensureExercisesCatalog()
  }, [activeTab, ensureLists, ensureExercisesCatalog])

  const bump = () => {
    invalidateHomeworkCount()
    void ensureLists(["students", "groups", "homeworkCount"], true)
    setRefreshKey((k) => k + 1)
  }

  if (!user) return null

  const allowSection = (id: string) => canAccessSection(id, sectionAccess)
  const perms = user.permissions
  const canGroupsCreate = can(perms, "groups", "create", "own") || can(perms, "groups", "create")
  const canGroupsUpdate = can(perms, "groups", "update", "own") || can(perms, "groups", "update")
  const canGroupsDelete = can(perms, "groups", "delete", "own") || can(perms, "groups", "delete")
  const canStudentsCreate =
    can(perms, "students", "create", "own") || can(perms, "students", "create")
  const canHomeworkCreate =
    can(perms, "homework", "create", "own") || can(perms, "homework", "create")
  const canExpensesCreate =
    can(perms, "expenses", "create", "own") || can(perms, "expenses", "create")
  const canExpensesUpdate =
    can(perms, "expenses", "update", "own") || can(perms, "expenses", "update")
  const canExpensesDelete =
    can(perms, "expenses", "delete", "own") || can(perms, "expenses", "delete")
  const canPaymentsCreate =
    can(perms, "payments", "create", "own") || can(perms, "payments", "create")
  const canPaymentsUpdate =
    can(perms, "payments", "update", "own") || can(perms, "payments", "update")
  const canPaymentsDelete =
    can(perms, "payments", "delete", "own") || can(perms, "payments", "delete")

  if (!allowSection(activeTab)) {
    return (
      <Card>
        <CardContent className="space-y-2 p-8 text-center">
          <p className="text-lg font-semibold">{t("common.accessDenied")}</p>
          <p className="text-sm text-muted-foreground">{t("common.accessDeniedHint")}</p>
        </CardContent>
      </Card>
    )
  }

  return (
    <>
      {activeTab === "dashboard" && (
        <OverviewDashboard
          refreshKey={refreshKey}
          onSelectTab={selectTab}
          accent={isTeacher ? "violet" : "rose"}
          variant={orgAdmin ? "admin" : isTeacher ? "teacher" : "admin"}
        />
      )}

      {activeTab === "users" && allowSection("users") && <AdminUsersSection onChanged={bump} />}
      {/* Teachers section is mounted in AdminChrome so /admin/teachers/:id does not remount it. */}
      {activeTab === "homework-review" && <AdminHomeworkReviewSection onChanged={bump} />}
      {activeTab === "notifications" && allowSection("notifications") && (
        <AdminPushNotificationsSection />
      )}
      {activeTab === "alerts" && allowSection("alerts") && <AdminAlertsSection />}

      {activeTab === "groups" && (
        <GroupsManager
          canCreate={canGroupsCreate}
          canUpdate={canGroupsUpdate}
          canDelete={canGroupsDelete}
          onChanged={bump}
        />
      )}
      {activeTab === "students" && (
        <StudentsManager canCreate={canStudentsCreate} onChanged={bump} />
      )}
      {activeTab === "staff" && allowSection("staff") && (
        <UsersManager actorType={user.type} actorId={user.id} onChanged={bump} />
      )}
      {activeTab === "audit" && allowSection("audit") && <AuditSection />}
      {activeTab === "tests" && <TestsList />}
      {activeTab === "homework" && (
        <HomeworkManager
          createdByName={user.name}
          canCreate={canHomeworkCreate}
          onChanged={bump}
        />
      )}
      {activeTab === "stats" && <ExerciseStatsSection />}
      {activeTab === "control" && <ProgressTestSoon />}
      {activeTab === "entry" && <EntryTestManager createdByName={user.name} />}
      {activeTab === "exercises" && (
        <ExercisesSection createdByName={user.name} canAssign onHomeworkAssigned={bump} />
      )}
      {activeTab === "lessons" && <LiveLessonsSoon />}
      {activeTab === "bot" && <TelegramBotSection />}
      {activeTab === "finance" && <FinanceManager onChanged={bump} />}
      {activeTab === "expenses" && (
        <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
          <ExpensesManager
            canCreate={canExpensesCreate}
            canUpdate={canExpensesUpdate}
            canDelete={canExpensesDelete}
            canRecordIncome={canPaymentsCreate}
            canUpdateIncome={canPaymentsUpdate}
            canDeleteIncome={canPaymentsUpdate || canPaymentsDelete}
          />
        </div>
      )}
      {activeTab === "cash" && <CashRegister />}
      {activeTab === "billing" && allowSection("billing") && <OrgBillingSection />}
      {activeTab === "settings" && allowSection("settings") && <OrgSettingsSection />}
      {activeTab === "branches" && allowSection("branches") && <BranchesManager />}
    </>
  )
}
