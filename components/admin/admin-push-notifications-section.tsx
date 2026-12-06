"use client"

import { useEffect, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Bell, Eye, History, RefreshCw, Send } from "lucide-react"
import { adminApi, type AdminBroadcastRecord } from "@/lib/api"
import { useAdminData } from "@/lib/admin-data-context"
import { TableSkeleton } from "./skeletons"
import { cn } from "@/lib/utils"
import { useToast } from "@/hooks/use-toast"
import { selectableGroups } from "@/lib/entry-test-group"
import { useI18n } from "@/lib/i18n/i18n-provider"

export default function AdminPushNotificationsSection() {
  const { t } = useI18n()
  const { toast } = useToast()
  const { students, groups } = useAdminData()
  const filterGroups = selectableGroups(groups)
  const activeStudents = students.filter((s) => s.isActive !== false)

  const [audience, setAudience] = useState<"all" | "group" | "student">("all")
  const [audienceId, setAudienceId] = useState("")
  const [title, setTitle] = useState("")
  const [message, setMessage] = useState("")
  const [sending, setSending] = useState(false)
  const [showPreview, setShowPreview] = useState(false)
  const [history, setHistory] = useState<AdminBroadcastRecord[]>([])
  const [loadingHistory, setLoadingHistory] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  const loadHistory = async () => {
    try {
      const rows = await adminApi.broadcastHistory()
      setHistory(rows)
    } catch {
      setHistory([])
    } finally {
      setLoadingHistory(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    void loadHistory()
  }, [])

  const recipientCount = () => {
    if (audience === "all") return activeStudents.length
    if (audience === "group") {
      return activeStudents.filter((s) => s.groupId === audienceId).length
    }
    return audienceId ? 1 : 0
  }

  const audienceLabel = () => {
    if (audience === "all") return t("push.audienceLabel.all")
    if (audience === "group") {
      return filterGroups.find((g) => g.id === audienceId)?.name ?? t("push.audienceLabel.groupFallback")
    }
    return activeStudents.find((s) => s.id === audienceId)?.name ?? t("push.audienceLabel.studentFallback")
  }

  const send = async () => {
    const trimmedTitle = title.trim()
    const trimmedMessage = message.trim()
    if (!trimmedTitle || !trimmedMessage) {
      toast({
        title: t("push.toast.missingFields"),
        description: t("push.toast.missingFieldsDesc"),
        variant: "destructive",
      })
      return
    }
    if (audience !== "all" && !audienceId) {
      toast({
        title: t("push.toast.selectRecipient"),
        description: t("push.toast.selectRecipientDesc"),
        variant: "destructive",
      })
      return
    }

    setSending(true)
    try {
      await adminApi.broadcast({
        audience,
        audienceId: audience === "all" ? undefined : audienceId,
        title: trimmedTitle,
        message: trimmedMessage,
      })
      toast({
        title: t("push.toast.sent"),
        description: t("push.toast.sentDesc", { n: recipientCount() }),
      })
      setTitle("")
      setMessage("")
      setShowPreview(false)
      void loadHistory()
    } catch (err) {
      toast({
        title: t("push.toast.sendFailed"),
        description: err instanceof Error ? err.message : t("homework.common.pleaseTryAgain"),
        variant: "destructive",
      })
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Bell className="h-5 w-5" />
            {t("push.send.title")}
          </CardTitle>
          <CardDescription>{t("push.send.description")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>{t("push.audience")}</Label>
            <Select
              value={audience}
              onValueChange={(v) => {
                setAudience(v as typeof audience)
                setAudienceId("")
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("push.audience.allUsers")}</SelectItem>
                <SelectItem value="group">{t("push.audience.group")}</SelectItem>
                <SelectItem value="student">{t("push.audience.student")}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {audience === "group" && (
            <div className="space-y-2">
              <Label>{t("push.group")}</Label>
              <Select value={audienceId} onValueChange={setAudienceId}>
                <SelectTrigger>
                  <SelectValue placeholder={t("push.selectGroup")} />
                </SelectTrigger>
                <SelectContent>
                  {filterGroups.map((g) => (
                    <SelectItem key={g.id} value={g.id}>
                      {g.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {audience === "student" && (
            <div className="space-y-2">
              <Label>{t("push.student")}</Label>
              <Select value={audienceId} onValueChange={setAudienceId}>
                <SelectTrigger>
                  <SelectValue placeholder={t("push.selectStudent")} />
                </SelectTrigger>
                <SelectContent>
                  {activeStudents.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="push-title">{t("push.title")}</Label>
            <Input
              id="push-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={120}
              placeholder={t("push.titlePlaceholder")}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="push-message">{t("push.message")}</Label>
            <Textarea
              id="push-message"
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={1000}
              placeholder={t("push.messagePlaceholder")}
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setShowPreview(true)} disabled={!title.trim() || !message.trim()}>
              <Eye className="mr-2 h-4 w-4" />
              {t("push.preview")}
            </Button>
            <Button onClick={send} loading={sending}>
              <Send className="mr-2 h-4 w-4" />
              {t("push.sendTo", { n: recipientCount() })}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <History className="h-5 w-5" />
              {t("push.history.title")}
            </CardTitle>
            <CardDescription>{t("push.history.description")}</CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setRefreshing(true)
              void loadHistory()
            }}
            disabled={refreshing}
          >
            <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
          </Button>
        </CardHeader>
        <CardContent>
          {loadingHistory ? (
            <TableSkeleton rows={5} />
          ) : history.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">{t("push.history.empty")}</p>
          ) : (
            <div className="max-h-[520px] space-y-3 overflow-y-auto pr-1">
              {history.map((row) => (
                <div key={row.id} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-medium text-slate-900">{row.title}</p>
                      <p className="mt-1 text-sm text-slate-600">{row.message}</p>
                    </div>
                    <span className="shrink-0 text-[11px] text-slate-400">
                      {new Date(row.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-slate-500">
                    {t("push.history.meta", {
                      audience: row.audienceLabel ?? row.audience,
                      n: row.recipientCount,
                      name: row.sentByName,
                    })}
                  </p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={showPreview} onOpenChange={setShowPreview}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("push.preview.title")}</DialogTitle>
            <DialogDescription>
              {t("push.preview.desc", { audience: audienceLabel() })}
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {t("push.preview.brand")}
            </p>
            <p className="mt-2 font-semibold text-slate-900">{title}</p>
            <p className="mt-1 text-sm text-slate-600">{message}</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowPreview(false)}>
              {t("push.preview.back")}
            </Button>
            <Button onClick={send} loading={sending}>
              {t("push.preview.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
