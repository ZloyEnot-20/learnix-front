"use client"

import { useCallback, useEffect, useState } from "react"
import { orgApi, speechApi } from "@/lib/api"
import { Card, CardContent } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Separator } from "@/components/ui/separator"
import {
  Camera,
  CheckCircle2,
  Mic,
  ShieldAlert,
  Sparkles,
  XCircle,
  CalendarClock,
  Wallet,
  Target,
  AlertTriangle,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { useI18n } from "@/lib/i18n/i18n-provider"
import RoomsSettingsPanel from "@/components/admin/rooms-settings-panel"
import SubjectsSettingsPanel from "@/components/admin/subjects-settings-panel"

function SettingsGroupLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="px-1 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wide text-slate-400 first:pt-0">
      {children}
    </p>
  )
}

function SettingsRow({
  icon,
  iconClassName,
  title,
  description,
  htmlFor,
  control,
}: {
  icon: React.ReactNode
  iconClassName?: string
  title: string
  description?: string
  htmlFor?: string
  control: React.ReactNode
}) {
  return (
    <div className="flex items-center gap-3 py-2.5">
      <div
        className={cn(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500",
          iconClassName,
        )}
      >
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <Label htmlFor={htmlFor} className="text-sm font-medium text-slate-900">
          {title}
        </Label>
        {description ? (
          <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{description}</p>
        ) : null}
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  )
}

function OrgSettingsSkeleton() {
  return (
    <div className="mx-auto max-w-2xl">
      <Card className="gap-0 py-0 shadow-none">
        <CardContent className="px-4 py-3">
          <Skeleton className="mb-3 h-3 w-20" />
          {[0, 1, 2].map((i) => (
            <div key={i}>
              {i > 0 ? (
                <>
                  <Separator className="my-2" />
                  <Skeleton className="mb-2 h-3 w-24" />
                </>
              ) : null}
              <div className="flex items-center gap-3 py-2.5">
                <Skeleton className="h-8 w-8 rounded-lg" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-36" />
                  <Skeleton className="h-3 w-52" />
                </div>
                <Skeleton className="h-5 w-9 rounded-full" />
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}

export default function OrgSettingsSection() {
  const { t } = useI18n()
  const [allowScreenshots, setAllowScreenshots] = useState(false)
  const [entryTestAutocomplete, setEntryTestAutocomplete] = useState(false)
  const [failHomeworkOnAppExit, setFailHomeworkOnAppExit] = useState(true)
  const [billingDueDay, setBillingDueDay] = useState(5)
  const [prorateInvoices, setProrateInvoices] = useState(false)
  const [conductedTarget, setConductedTarget] = useState(90)
  const [conductedCritical, setConductedCritical] = useState(80)
  const [speechWorking, setSpeechWorking] = useState<boolean | null>(null)
  const [loading, setLoading] = useState(true)
  const [savingKey, setSavingKey] = useState<
    | "allowScreenshots"
    | "entryTestAutocomplete"
    | "failHomeworkOnAppExit"
    | "billingDueDay"
    | "prorateInvoices"
    | "conductedLessonsTarget"
    | "conductedLessonsCritical"
    | null
  >(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setError(null)
      const [settings, speechStatus] = await Promise.all([
        orgApi.settings(),
        speechApi.status().catch(() => null),
      ])
      setAllowScreenshots(settings.allowScreenshots === true)
      setEntryTestAutocomplete(settings.entryTestAutocomplete === true)
      setFailHomeworkOnAppExit(settings.failHomeworkOnAppExit !== false)
      setBillingDueDay(settings.billingDueDay ?? 5)
      setProrateInvoices(settings.prorateInvoices === true)
      setConductedTarget(settings.conductedLessonsTarget ?? 90)
      setConductedCritical(settings.conductedLessonsCritical ?? 80)
      setSpeechWorking(
        speechStatus ? Boolean(speechStatus.online && speechStatus.loaded) : false,
      )
    } catch {
      setError(t("settings.error.load"))
    } finally {
      setLoading(false)
    }
  }, [t])

  useEffect(() => {
    void load()
  }, [load])

  const handleAllowScreenshotsToggle = async (checked: boolean) => {
    const previous = allowScreenshots
    setAllowScreenshots(checked)
    setSavingKey("allowScreenshots")
    setError(null)
    try {
      const updated = await orgApi.updateSettings({ allowScreenshots: checked })
      applySettings(updated)
    } catch {
      setAllowScreenshots(previous)
      setError(t("settings.error.save"))
    } finally {
      setSavingKey(null)
    }
  }

  const applySettings = (updated: Awaited<ReturnType<typeof orgApi.settings>>) => {
    setAllowScreenshots(updated.allowScreenshots === true)
    setEntryTestAutocomplete(updated.entryTestAutocomplete === true)
    setFailHomeworkOnAppExit(updated.failHomeworkOnAppExit !== false)
    setBillingDueDay(updated.billingDueDay ?? 5)
    setProrateInvoices(updated.prorateInvoices === true)
    setConductedTarget(updated.conductedLessonsTarget ?? 90)
    setConductedCritical(updated.conductedLessonsCritical ?? 80)
  }

  const handleEntryTestAutocompleteToggle = async (checked: boolean) => {
    const previous = entryTestAutocomplete
    setEntryTestAutocomplete(checked)
    setSavingKey("entryTestAutocomplete")
    setError(null)
    try {
      const updated = await orgApi.updateSettings({ entryTestAutocomplete: checked })
      applySettings(updated)
    } catch {
      setEntryTestAutocomplete(previous)
      setError(t("settings.error.save"))
    } finally {
      setSavingKey(null)
    }
  }

  const handleFailHomeworkOnAppExitToggle = async (checked: boolean) => {
    const previous = failHomeworkOnAppExit
    setFailHomeworkOnAppExit(checked)
    setSavingKey("failHomeworkOnAppExit")
    setError(null)
    try {
      const updated = await orgApi.updateSettings({ failHomeworkOnAppExit: checked })
      applySettings(updated)
    } catch {
      setFailHomeworkOnAppExit(previous)
      setError(t("settings.error.save"))
    } finally {
      setSavingKey(null)
    }
  }

  const handleBillingDueDayChange = async (raw: string) => {
    const day = Math.min(28, Math.max(1, Number(raw) || 5))
    const previous = billingDueDay
    setBillingDueDay(day)
    setSavingKey("billingDueDay")
    setError(null)
    try {
      const updated = await orgApi.updateSettings({ billingDueDay: day })
      applySettings(updated)
    } catch {
      setBillingDueDay(previous)
      setError(t("settings.error.save"))
    } finally {
      setSavingKey(null)
    }
  }

  const handleProrateToggle = async (checked: boolean) => {
    const previous = prorateInvoices
    setProrateInvoices(checked)
    setSavingKey("prorateInvoices")
    setError(null)
    try {
      const updated = await orgApi.updateSettings({ prorateInvoices: checked })
      applySettings(updated)
    } catch {
      setProrateInvoices(previous)
      setError(t("settings.error.save"))
    } finally {
      setSavingKey(null)
    }
  }

  const handleConductedTargetChange = async (raw: string) => {
    const day = Math.min(100, Math.max(1, Number(raw) || 90))
    const previous = conductedTarget
    setConductedTarget(day)
    setSavingKey("conductedLessonsTarget")
    setError(null)
    try {
      const updated = await orgApi.updateSettings({ conductedLessonsTarget: day })
      applySettings(updated)
    } catch {
      setConductedTarget(previous)
      setError(t("settings.error.save"))
    } finally {
      setSavingKey(null)
    }
  }

  const handleConductedCriticalChange = async (raw: string) => {
    const day = Math.min(99, Math.max(0, Number(raw) || 80))
    const previous = conductedCritical
    setConductedCritical(day)
    setSavingKey("conductedLessonsCritical")
    setError(null)
    try {
      const updated = await orgApi.updateSettings({ conductedLessonsCritical: day })
      applySettings(updated)
    } catch {
      setConductedCritical(previous)
      setError(t("settings.error.save"))
    } finally {
      setSavingKey(null)
    }
  }

  if (loading) {
    return <OrgSettingsSkeleton />
  }

  const speechOk = speechWorking === true

  return (
    <div className="mx-auto max-w-2xl space-y-3">
      {error ? (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      ) : null}

      <SubjectsSettingsPanel />
      <RoomsSettingsPanel />

      <Card className="gap-0 py-0 shadow-none">
        <CardContent className="px-4 py-3">
          <SettingsGroupLabel>{t("settings.group.lessons")}</SettingsGroupLabel>
          <SettingsRow
            icon={<Target className="h-4 w-4" />}
            title={t("settings.conductedTarget")}
            description={t("settings.conductedTargetDesc")}
            htmlFor="conducted-target"
            control={
              <Input
                id="conducted-target"
                type="number"
                min={1}
                max={100}
                value={conductedTarget}
                disabled={savingKey !== null}
                onChange={(e) => void handleConductedTargetChange(e.target.value)}
                className="h-8 w-16"
              />
            }
          />
          <Separator className="my-2" />
          <SettingsRow
            icon={<AlertTriangle className="h-4 w-4" />}
            title={t("settings.conductedCritical")}
            description={t("settings.conductedCriticalDesc")}
            htmlFor="conducted-critical"
            control={
              <Input
                id="conducted-critical"
                type="number"
                min={0}
                max={99}
                value={conductedCritical}
                disabled={savingKey !== null}
                onChange={(e) => void handleConductedCriticalChange(e.target.value)}
                className="h-8 w-16"
              />
            }
          />
        </CardContent>
      </Card>

      <Card className="gap-0 py-0 shadow-none">
        <CardContent className="px-4 py-3">
          <SettingsGroupLabel>{t("settings.group.billing")}</SettingsGroupLabel>
          <SettingsRow
            icon={<CalendarClock className="h-4 w-4" />}
            title={t("settings.billingDueDay")}
            description={t("settings.billingDueDayDesc")}
            htmlFor="billing-due-day"
            control={
              <Input
                id="billing-due-day"
                type="number"
                min={1}
                max={28}
                value={billingDueDay}
                disabled={savingKey !== null}
                onChange={(e) => void handleBillingDueDayChange(e.target.value)}
                className="h-8 w-16"
              />
            }
          />
          <Separator className="my-2" />
          <SettingsRow
            icon={<Wallet className="h-4 w-4" />}
            title={t("settings.prorateInvoices")}
            description={t("settings.prorateInvoicesDesc")}
            htmlFor="prorate-invoices"
            control={
              <Switch
                id="prorate-invoices"
                checked={prorateInvoices}
                disabled={savingKey !== null}
                onCheckedChange={(checked) => void handleProrateToggle(checked)}
              />
            }
          />
        </CardContent>
      </Card>

      <Card className="gap-0 py-0 shadow-none">
        <CardContent className="px-4 py-3">
          <SettingsGroupLabel>{t("settings.group.mobile")}</SettingsGroupLabel>
          <SettingsRow
            icon={<Camera className="h-4 w-4" />}
            title={t("settings.allowScreenshots")}
            description={t("settings.allowScreenshotsDesc")}
            htmlFor="allow-screenshots"
            control={
              <Switch
                id="allow-screenshots"
                checked={allowScreenshots}
                disabled={savingKey !== null}
                onCheckedChange={(checked) => void handleAllowScreenshotsToggle(checked)}
              />
            }
          />

          <Separator className="my-2" />

          <SettingsRow
            icon={<ShieldAlert className="h-4 w-4 text-rose-600" />}
            iconClassName="bg-rose-50"
            title={t("settings.failOnExit")}
            description={t("settings.failOnExitDesc")}
            htmlFor="fail-homework-on-app-exit"
            control={
              <Switch
                id="fail-homework-on-app-exit"
                checked={failHomeworkOnAppExit}
                disabled={savingKey !== null}
                onCheckedChange={(checked) => void handleFailHomeworkOnAppExitToggle(checked)}
              />
            }
          />

          <Separator className="my-2" />

          <SettingsGroupLabel>{t("settings.group.entryTest")}</SettingsGroupLabel>
          <SettingsRow
            icon={<Sparkles className="h-4 w-4 text-amber-600" />}
            iconClassName="bg-amber-50"
            title={t("settings.autocomplete")}
            description={t("settings.autocompleteDesc")}
            htmlFor="entry-test-autocomplete"
            control={
              <Switch
                id="entry-test-autocomplete"
                checked={entryTestAutocomplete}
                disabled={savingKey !== null}
                onCheckedChange={(checked) => void handleEntryTestAutocompleteToggle(checked)}
              />
            }
          />

          <Separator className="my-2" />

          <SettingsGroupLabel>{t("settings.group.speech")}</SettingsGroupLabel>
          <SettingsRow
            icon={<Mic className="h-4 w-4" />}
            title={t("settings.whisper")}
            description={t("settings.whisperDesc")}
            control={
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium",
                  speechOk
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-rose-50 text-rose-700",
                )}
              >
                {speechOk ? (
                  <CheckCircle2 className="h-3 w-3" />
                ) : (
                  <XCircle className="h-3 w-3" />
                )}
                {speechOk ? t("common.online") : t("common.offline")}
              </span>
            }
          />
        </CardContent>
      </Card>
    </div>
  )
}
