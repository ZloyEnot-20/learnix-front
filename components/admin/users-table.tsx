"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { useI18n } from "@/lib/i18n/i18n-provider"

interface User {
  email: string
  name?: string
  createdAt?: string
}

interface UsersTableProps {
  users: User[]
}

export default function UsersTable({ users }: UsersTableProps) {
  const { t } = useI18n()

  if (users.length === 0) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-muted-foreground">
          {t("users.tableEmpty")}
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("users.tableTitle")}</CardTitle>
        <CardDescription>{t("users.tableTotal", { n: users.length })}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b">
                <th className="text-left py-3 px-4 font-medium">{t("users.colEmail")}</th>
                <th className="text-left py-3 px-4 font-medium">{t("users.fieldName")}</th>
                <th className="text-left py-3 px-4 font-medium">{t("users.colRegistered")}</th>
                <th className="text-left py-3 px-4 font-medium">{t("common.status")}</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user, index) => (
                <tr key={index} className="border-b hover:bg-muted/50">
                  <td className="py-3 px-4">{user.email}</td>
                  <td className="py-3 px-4">{user.name || "—"}</td>
                  <td className="py-3 px-4">
                    {user.createdAt ? new Date(user.createdAt).toLocaleDateString() : "—"}
                  </td>
                  <td className="py-3 px-4">
                    <Badge className="bg-green-100 text-green-800">{t("users.statusActive")}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  )
}
