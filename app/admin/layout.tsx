"use client"

import type { ReactNode } from "react"
import { AdminChrome } from "@/components/admin/admin-chrome"

/** Layout persists across /admin/* navigations — keeps sidebar scroll position. */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminChrome>{children}</AdminChrome>
}
