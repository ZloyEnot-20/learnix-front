"use client"

import { useCallback, useEffect, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { buildLeadsHref } from "@/lib/leads-url"

/** Allows root Toaster (outside admin chrome) to open the full lead modal on /admin/leads. */
let externalOpenLead: ((leadId: string) => void) | null = null

export function openLeadFromToast(leadId: string) {
  externalOpenLead?.(leadId)
}

export function LeadOpenProvider({ children }: { children: ReactNode }) {
  const router = useRouter()
  const { locale } = useI18n()

  const openLead = useCallback(
    (id: string) => {
      if (!id) return
      router.push(buildLeadsHref(id, locale), { scroll: false })
    },
    [locale, router],
  )

  useEffect(() => {
    externalOpenLead = openLead
    return () => {
      if (externalOpenLead === openLead) externalOpenLead = null
    }
  }, [openLead])

  return <>{children}</>
}
