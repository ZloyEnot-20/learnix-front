"use client"

import { useEffect, useRef } from "react"
import { useRouter } from "next/navigation"
import { Clock } from "lucide-react"
import { adminApi, type AdminAlert, type AdminAlertType } from "@/lib/api"
import { useAdminData } from "@/lib/admin-data-context"
import { openLeadFromToast } from "@/lib/lead-open-context"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { useToast } from "@/hooks/use-toast"

const POLL_MS = 20_000

const TYPE_LABEL_KEYS: Record<AdminAlertType, string> = {
  registration: "alerts.type.registration",
  homework: "alerts.type.homework",
  complaint: "alerts.type.complaint",
  payment: "alerts.type.payment",
  review_delay: "alerts.type.review_delay",
  lead_new: "alerts.type.lead_new",
  lead_followup: "alerts.type.lead_followup",
  system: "alerts.type.system",
}

function alertHref(alert: AdminAlert): string | null {
  const raw = alert.data?.href
  return typeof raw === "string" && raw.startsWith("/") ? raw : null
}

/**
 * Polls admin alerts while the chrome is open: updates the nav badge and
 * surfaces newly appeared unread alerts as toasts.
 */
function alertLeadId(alert: AdminAlert): string | null {
  const raw = alert.data?.leadId
  return typeof raw === "string" && raw.length > 0 ? raw : null
}

export function AdminAlertsPoller({ enabled }: { enabled: boolean }) {
  const { toast } = useToast()
  const { t } = useI18n()
  const router = useRouter()
  const { setAlertsUnread } = useAdminData()
  const seenIdsRef = useRef<Set<string> | null>(null)
  const inFlightRef = useRef(false)

  useEffect(() => {
    if (!enabled) return

    let cancelled = false

    const poll = async () => {
      if (cancelled || inFlightRef.current) return
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return
      }
      inFlightRef.current = true
      try {
        const rows = await adminApi.alerts()
        if (cancelled) return

        const unread = rows.filter((a) => !a.read)
        setAlertsUnread(unread.length)

        const seen = seenIdsRef.current
        if (!seen) {
          seenIdsRef.current = new Set(rows.map((a) => a.id))
          return
        }

        const fresh = unread
          .filter((a) => !seen.has(a.id))
          .sort(
            (a, b) =>
              new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
          )
        for (const a of rows) seen.add(a.id)
        if (fresh.length === 0) return

        const newest = fresh[0]
        const href = alertHref(newest) ?? "/admin/alerts"
        const leadId = alertLeadId(newest)
        const isLeadAlert = newest.type === "lead_followup" || newest.type === "lead_new"
        toast({
          title:
            fresh.length === 1
              ? t(TYPE_LABEL_KEYS[newest.type] ?? "section.alerts.title")
              : t("alerts.toast.newCount", { n: fresh.length }),
          description: newest.message,
          variant: isLeadAlert ? "info" : "warning",
          duration: isLeadAlert ? Number.POSITIVE_INFINITY : undefined,
          icon: isLeadAlert ? (
            <Clock size={16} color="#475569" strokeWidth={2.25} />
          ) : undefined,
          actionLabel: t("alerts.toast.open"),
          onAction: () => {
            if (isLeadAlert && leadId) {
              openLeadFromToast(leadId)
              return
            }
            router.push(href)
          },
        })
      } catch {
        /* keep previous badge; retry on next interval */
      } finally {
        inFlightRef.current = false
      }
    }

    void poll()
    const intervalId = window.setInterval(() => {
      void poll()
    }, POLL_MS)

    const onVisible = () => {
      if (document.visibilityState === "visible") void poll()
    }
    document.addEventListener("visibilitychange", onVisible)

    return () => {
      cancelled = true
      window.clearInterval(intervalId)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [enabled, router, setAlertsUnread, t, toast])

  return null
}
