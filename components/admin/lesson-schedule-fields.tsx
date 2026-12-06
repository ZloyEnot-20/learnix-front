"use client"

import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { normalizeTimeInput, WEEKDAY_BADGE_CLASSES, WEEKDAY_OPTIONS } from "@/lib/lesson-schedule"
import { useI18n } from "@/lib/i18n/i18n-provider"

export interface LessonScheduleFormValues {
  lessonWeekdays: number[]
  lessonStartTime: string
  lessonEndTime: string
}

interface LessonScheduleFieldsProps {
  value: LessonScheduleFormValues
  onChange: (next: LessonScheduleFormValues) => void
  idPrefix?: string
}

export function LessonScheduleFields({ value, onChange, idPrefix = "schedule" }: LessonScheduleFieldsProps) {
  const { t } = useI18n()
  const weekdayLabel = (day: number) => {
    const keys = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const
    return t(`attendance.weekday.${keys[day] ?? "sun"}`)
  }
  const toggleDay = (day: number) => {
    const next = value.lessonWeekdays.includes(day)
      ? value.lessonWeekdays.filter((d) => d !== day)
      : [...value.lessonWeekdays, day]
    onChange({ ...value, lessonWeekdays: next })
  }

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3">
      <div className="space-y-1.5">
        <Label>{t("schedule.lessonDays")}</Label>
        <div className="flex flex-wrap gap-1.5">
          {WEEKDAY_OPTIONS.map(({ value: day }) => {
            const active = value.lessonWeekdays.includes(day)
            return (
              <button
                key={day}
                type="button"
                onClick={() => toggleDay(day)}
                className={cn(
                  "rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors",
                  active
                    ? WEEKDAY_BADGE_CLASSES[day]
                    : "border-slate-200 bg-white text-slate-600 hover:border-slate-300",
                )}
              >
                {weekdayLabel(day)}
              </button>
            )
          })}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-start`}>{t("schedule.from")}</Label>
          <Input
            id={`${idPrefix}-start`}
            type="time"
            value={value.lessonStartTime}
            onChange={(e) =>
              onChange({ ...value, lessonStartTime: normalizeTimeInput(e.target.value) })
            }
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-end`}>{t("schedule.to")}</Label>
          <Input
            id={`${idPrefix}-end`}
            type="time"
            value={value.lessonEndTime}
            onChange={(e) =>
              onChange({ ...value, lessonEndTime: normalizeTimeInput(e.target.value) })
            }
          />
        </div>
      </div>
    </div>
  )
}

export function validateLessonScheduleForm(value: LessonScheduleFormValues): string | null {
  if (value.lessonWeekdays.length === 0) return "schedule.err.needDay"
  if (!value.lessonStartTime || !value.lessonEndTime) return "schedule.err.needTime"
  if (value.lessonStartTime >= value.lessonEndTime) return "schedule.err.endAfterStart"
  return null
}

/** Fresh schedule fields for the create-group dialog — no days pre-selected. */
export function createEmptyLessonSchedule(): LessonScheduleFormValues {
  return {
    lessonWeekdays: [],
    lessonStartTime: "10:00",
    lessonEndTime: "12:00",
  }
}

/** Defaults when editing a group that has no schedule saved yet. */
export const DEFAULT_LESSON_SCHEDULE: LessonScheduleFormValues = {
  lessonWeekdays: [],
  lessonStartTime: "10:00",
  lessonEndTime: "12:00",
}
