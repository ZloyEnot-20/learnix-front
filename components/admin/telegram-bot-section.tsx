"use client"

import { useEffect, useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  Check,
  ChevronsUpDown,
  Copy,
  KeyRound,
  MessageSquare,
  RefreshCw,
  Send,
  Ticket,
  Trash2,
  Users,
  X,
} from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import { cn } from "@/lib/utils"
import {
  botApi,
  studentsApi,
  type BotInvite,
  type BotSubscriber,
  type ParentBotMessage,
  type StudentClaim,
} from "@/lib/api"
import type { Student } from "@/lib/admin-storage"
import { useAdminData } from "@/lib/admin-data-context"
import { useI18n } from "@/lib/i18n/i18n-provider"
import { Skeleton } from "@/components/ui/skeleton"

const DEFAULT_TTL_HOURS = 72

function StudentCombobox({
  id,
  students,
  groupNameById,
  value,
  onChange,
}: {
  id: string
  students: Student[]
  groupNameById: Map<string, string>
  value: string
  onChange: (id: string) => void
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const selected = students.find((s) => s.id === value)

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{t("bot.student")}</Label>
      <div className="relative">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button
              id={id}
              type="button"
              role="combobox"
              aria-expanded={open}
              disabled={students.length === 0}
              className={cn(
                "relative flex h-11 w-full cursor-pointer items-center gap-2 border bg-white px-3 text-left text-sm transition-colors",
                "hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900",
                "disabled:cursor-not-allowed disabled:opacity-60",
                selected ? "pr-16" : "pr-9",
                open ? "border-slate-900" : "border-slate-200",
              )}
            >
              <span className="min-w-0 flex-1 truncate">
                {selected ? (
                  <span className="font-medium text-slate-900">{selected.name}</span>
                ) : (
                  <span className="text-slate-500">
                    {students.length === 0 ? t("bot.noStudents") : t("bot.searchStudent")}
                  </span>
                )}
              </span>
              <ChevronsUpDown
                className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            className="w-[var(--radix-popover-trigger-width)] p-0"
            onOpenAutoFocus={(e) => e.preventDefault()}
          >
            <Command>
              <CommandInput placeholder={t("bot.searchStudentPlaceholder")} />
              <CommandList>
                <CommandEmpty>{t("bot.studentNotFound")}</CommandEmpty>
                <CommandGroup>
                  {students.map((s) => {
                    const groupName = s.groupId ? groupNameById.get(s.groupId) : null
                    return (
                      <CommandItem
                        key={s.id}
                        value={`${s.name} ${s.login} ${groupName ?? ""}`}
                        onSelect={() => {
                          onChange(s.id === value ? "" : s.id)
                          setOpen(false)
                        }}
                        className="cursor-pointer"
                      >
                        <span className="min-w-0 flex-1 truncate">
                          <span className="font-medium">{s.name}</span>
                          <span className="ml-2 text-xs text-slate-500">
                            {s.login}
                            {groupName ? ` · ${groupName}` : ""}
                          </span>
                        </span>
                        <Check
                          className={cn(
                            "h-4 w-4 shrink-0",
                            value === s.id ? "opacity-100" : "opacity-0",
                          )}
                          aria-hidden="true"
                        />
                      </CommandItem>
                    )
                  })}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
        {selected ? (
          <button
            type="button"
            aria-label={t("bot.clearStudent")}
            className="absolute right-9 top-1/2 z-10 -translate-y-1/2 cursor-pointer p-1 text-slate-400 hover:text-slate-700"
            onClick={() => onChange("")}
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>
    </div>
  )
}

function CodeRow({
  code,
  meta,
  onCopy,
  onRemove,
  copyLabel,
  removeLabel,
}: {
  code: string
  meta?: string
  onCopy: () => void
  onRemove?: () => void
  copyLabel: string
  removeLabel?: string
}) {
  return (
    <div className="flex items-center gap-2 py-2">
      <div className="inline-flex items-center gap-1">
        <code className="bg-slate-900 px-2.5 py-1 font-mono text-sm font-semibold tracking-widest text-white">
          {code}
        </code>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0 cursor-pointer text-slate-500 hover:text-slate-900"
          onClick={onCopy}
          aria-label={copyLabel}
        >
          <Copy className="h-4 w-4" />
        </Button>
      </div>
      {meta ? (
        <span className="min-w-0 flex-1 truncate text-xs text-slate-500">{meta}</span>
      ) : (
        <span className="flex-1" />
      )}
      {onRemove ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8 cursor-pointer text-slate-400 hover:text-rose-600"
          onClick={onRemove}
          aria-label={removeLabel}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      ) : null}
    </div>
  )
}

function PanelSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true">
      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-28 w-full" />
    </div>
  )
}

export default function TelegramBotSection() {
  const { toast } = useToast()
  const { t, formatRelativeTime } = useI18n()
  const { students, groups } = useAdminData()

  // Left: codes
  const [codeStudentId, setCodeStudentId] = useState("")
  const [invites, setInvites] = useState<BotInvite[]>([])
  const [claims, setClaims] = useState<StudentClaim[]>([])
  const [codesLoading, setCodesLoading] = useState(false)
  const [creating, setCreating] = useState(false)
  const [regenerating, setRegenerating] = useState(false)
  const [pendingRevoke, setPendingRevoke] = useState<BotInvite | null>(null)

  // Right: parent chat
  const [msgStudentId, setMsgStudentId] = useState("")
  const [subscribers, setSubscribers] = useState<BotSubscriber[]>([])
  const [messages, setMessages] = useState<ParentBotMessage[]>([])
  const [msgLoading, setMsgLoading] = useState(false)
  const [title, setTitle] = useState("")
  const [body, setBody] = useState("")
  const [sending, setSending] = useState(false)
  const [pendingRemove, setPendingRemove] = useState<BotSubscriber | null>(null)

  const sortedStudents = useMemo(
    () =>
      [...students].sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
      ),
    [students],
  )

  const groupNameById = useMemo(
    () => new Map(groups.map((g) => [g.id, g.name])),
    [groups],
  )

  const activeClaim = useMemo(
    () => claims.find((c) => c.status === "active") ?? null,
    [claims],
  )

  const activeInvites = useMemo(
    () => invites.filter((i) => i.status === "active"),
    [invites],
  )

  const parentsConnected = subscribers.length > 0

  const refreshCodes = async (sid: string) => {
    if (!sid) {
      setInvites([])
      setClaims([])
      return
    }
    setCodesLoading(true)
    try {
      const [inv, cls] = await Promise.all([
        botApi.listInvites(sid),
        botApi.listClaims(sid),
      ])
      setInvites(inv)
      setClaims(cls)
    } catch (err) {
      toast({
        title: t("bot.loadError"),
        description: err instanceof Error ? err.message : t("bot.tryAgain"),
        variant: "destructive",
      })
    } finally {
      setCodesLoading(false)
    }
  }

  const refreshMessages = async (sid: string) => {
    if (!sid) {
      setSubscribers([])
      setMessages([])
      return
    }
    setMsgLoading(true)
    try {
      // Load independently: history endpoint is newer and must not block parents list.
      const subsResult = await botApi.listSubscribers(sid).catch((err: unknown) => {
        toast({
          title: t("bot.loadError"),
          description: err instanceof Error ? err.message : t("bot.tryAgain"),
          variant: "destructive",
        })
        return [] as BotSubscriber[]
      })
      setSubscribers(subsResult)

      const history = await botApi.listParentMessages(sid).catch(() => [] as ParentBotMessage[])
      setMessages(history)
    } finally {
      setMsgLoading(false)
    }
  }

  useEffect(() => {
    void refreshCodes(codeStudentId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codeStudentId])

  useEffect(() => {
    void refreshMessages(msgStudentId)
    setTitle("")
    setBody("")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [msgStudentId])

  const createInvite = async () => {
    if (!codeStudentId) {
      toast({ title: t("bot.pickStudentFirst"), variant: "destructive" })
      return
    }
    setCreating(true)
    try {
      const invite = await botApi.createInvite(codeStudentId, DEFAULT_TTL_HOURS)
      setInvites((prev) => [invite, ...prev])
      toast({
        title: t("bot.inviteCreated"),
        description: t("bot.inviteCreatedHint", { code: invite.code }),
      })
    } catch (err) {
      toast({
        title: t("bot.inviteCreateError"),
        description: err instanceof Error ? err.message : t("bot.tryAgain"),
        variant: "destructive",
      })
    } finally {
      setCreating(false)
    }
  }

  const regenerateClaim = async () => {
    if (!codeStudentId) {
      toast({ title: t("bot.pickStudentFirst"), variant: "destructive" })
      return
    }
    setRegenerating(true)
    try {
      const res = await studentsApi.regenerateClaim(codeStudentId)
      await refreshCodes(codeStudentId)
      toast({
        title: t("bot.claimCreated"),
        description: t("bot.claimCreatedHint", { code: res.code }),
      })
    } catch (err) {
      toast({
        title: t("bot.claimCreateError"),
        description: err instanceof Error ? err.message : t("bot.tryAgain"),
        variant: "destructive",
      })
    } finally {
      setRegenerating(false)
    }
  }

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code)
      toast({ title: t("bot.codeCopied") })
    } catch {
      toast({ title: t("bot.copyError"), variant: "destructive" })
    }
  }

  const sendParentMessage = async () => {
    if (!msgStudentId) {
      toast({ title: t("bot.pickStudentFirst"), variant: "destructive" })
      return
    }
    if (!parentsConnected) {
      toast({ title: t("bot.noParentsToMessage"), variant: "destructive" })
      return
    }
    const trimmedTitle = title.trim()
    const trimmedBody = body.trim()
    if (!trimmedTitle || !trimmedBody) {
      toast({ title: t("bot.messageFieldsRequired"), variant: "destructive" })
      return
    }
    setSending(true)
    try {
      const row = await botApi.sendParentMessage({
        studentId: msgStudentId,
        title: trimmedTitle,
        message: trimmedBody,
      })
      setMessages((prev) => [row, ...prev])
      setTitle("")
      setBody("")
      toast({ title: t("bot.messageSent") })
    } catch (err) {
      toast({
        title: t("bot.messageSendError"),
        description: err instanceof Error ? err.message : t("bot.tryAgain"),
        variant: "destructive",
      })
    } finally {
      setSending(false)
    }
  }

  const confirmRevoke = async () => {
    if (!pendingRevoke) return
    const id = pendingRevoke.id
    setPendingRevoke(null)
    try {
      await botApi.revokeInvite(id)
      setInvites((prev) => prev.filter((i) => i.id !== id))
      toast({ title: t("bot.inviteRevoked") })
    } catch (err) {
      toast({
        title: t("bot.revokeError"),
        description: err instanceof Error ? err.message : t("bot.tryAgain"),
        variant: "destructive",
      })
    }
  }

  const confirmRemove = async () => {
    if (!pendingRemove) return
    const id = pendingRemove.id
    setPendingRemove(null)
    try {
      await botApi.removeSubscriber(id)
      setSubscribers((prev) => prev.filter((s) => s.id !== id))
      toast({ title: t("bot.subscriberRemoved") })
    } catch (err) {
      toast({
        title: t("bot.removeError"),
        description: err instanceof Error ? err.message : t("bot.tryAgain"),
        variant: "destructive",
      })
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
      {/* LEFT — codes */}
      <section className="space-y-4 border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">{t("bot.codesPanelTitle")}</h2>
            <p className="mt-0.5 text-xs text-slate-500">{t("bot.codesPanelSubtitle")}</p>
          </div>
          {codeStudentId ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="cursor-pointer"
              onClick={() => void refreshCodes(codeStudentId)}
              disabled={codesLoading}
              aria-label={t("bot.refresh")}
            >
              <RefreshCw
                className={cn("h-4 w-4", codesLoading && "animate-spin")}
                aria-hidden="true"
              />
            </Button>
          ) : null}
        </div>

        <StudentCombobox
          id="bot-code-student"
          students={sortedStudents}
          groupNameById={groupNameById}
          value={codeStudentId}
          onChange={setCodeStudentId}
        />

        {!codeStudentId ? (
          <p className="border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500">
            {t("bot.pickStudentHint")}
          </p>
        ) : codesLoading && claims.length === 0 && invites.length === 0 ? (
          <PanelSkeleton />
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200">
            <div className="space-y-3 p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900">
                    {t("bot.studentCodeCardTitle")}
                  </p>
                  <p className="text-xs text-slate-500">{t("bot.studentCodeShort")}</p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  className="shrink-0 cursor-pointer gap-1.5"
                  onClick={regenerateClaim}
                  loading={regenerating}
                >
                  <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                  {activeClaim ? t("bot.regenerateStudentCode") : t("bot.generateStudentCode")}
                </Button>
              </div>
              {activeClaim ? (
                <CodeRow
                  code={activeClaim.code}
                  meta={t("bot.expiresAt", { time: formatRelativeTime(activeClaim.expiresAt) })}
                  onCopy={() => void copyCode(activeClaim.code)}
                  copyLabel={t("bot.copyCode")}
                />
              ) : (
                <p className="text-xs text-slate-400">{t("bot.claimsEmptyHint")}</p>
              )}
            </div>

            <div className="space-y-3 p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900">
                    {t("bot.parentCodeCardTitle")}
                  </p>
                  <p className="text-xs text-slate-500">{t("bot.parentCodeShort")}</p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="shrink-0 cursor-pointer gap-1.5"
                  onClick={createInvite}
                  loading={creating}
                >
                  <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("bot.generateParentCode")}
                </Button>
              </div>
              {activeInvites.length === 0 ? (
                <p className="text-xs text-slate-400">{t("bot.invitesEmptyHint")}</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {activeInvites.map((inv) => (
                    <li key={inv.id}>
                      <CodeRow
                        code={inv.code}
                        meta={t("bot.expiresAt", {
                          time: formatRelativeTime(inv.expiresAt),
                        })}
                        onCopy={() => void copyCode(inv.code)}
                        onRemove={() => setPendingRevoke(inv)}
                        copyLabel={t("bot.copyCode")}
                        removeLabel={t("bot.revokeInvite")}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </section>

      {/* RIGHT — parent messaging */}
      <section className="flex min-h-[420px] flex-col border border-slate-200 bg-white p-4 sm:p-5">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">{t("bot.parentsPanelTitle")}</h2>
            <p className="mt-0.5 text-xs text-slate-500">{t("bot.parentsPanelSubtitle")}</p>
          </div>
          {msgStudentId ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="cursor-pointer"
              onClick={() => void refreshMessages(msgStudentId)}
              disabled={msgLoading}
              aria-label={t("bot.refresh")}
            >
              <RefreshCw
                className={cn("h-4 w-4", msgLoading && "animate-spin")}
                aria-hidden="true"
              />
            </Button>
          ) : null}
        </div>

        <StudentCombobox
          id="bot-msg-student"
          students={sortedStudents}
          groupNameById={groupNameById}
          value={msgStudentId}
          onChange={setMsgStudentId}
        />

        {!msgStudentId ? (
          <p className="mt-4 border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500">
            {t("bot.pickStudentForParents")}
          </p>
        ) : msgLoading && subscribers.length === 0 && messages.length === 0 ? (
          <div className="mt-4">
            <PanelSkeleton />
          </div>
        ) : (
          <div className="mt-4 flex min-h-0 flex-1 flex-col gap-4">
            <div>
              <div className="mb-2 flex items-center gap-2">
                <Users className="h-4 w-4 text-slate-400" aria-hidden="true" />
                <p className="text-sm font-medium text-slate-900">
                  {t("bot.parentsTitle")}
                  <span className="ml-1.5 text-slate-400">({subscribers.length})</span>
                </p>
              </div>
              {subscribers.length === 0 ? (
                <p className="border border-dashed border-slate-200 px-3 py-4 text-center text-xs text-slate-500">
                  {t("bot.parentsEmptyHint")}
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 border border-slate-200">
                  {subscribers.map((sub) => (
                    <li key={sub.id} className="flex items-center gap-3 px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-slate-900">
                          {sub.parentName || t("bot.parentFallback")}
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {[sub.phone, sub.username].filter(Boolean).join(" · ") ||
                            t("bot.subscribedSince", {
                              time: formatRelativeTime(sub.createdAt),
                            })}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 shrink-0 cursor-pointer text-slate-400 hover:text-rose-600"
                        onClick={() => setPendingRemove(sub)}
                        aria-label={t("bot.removeSubscriber")}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-2 border border-slate-200 p-3">
              <p className="text-sm font-medium text-slate-900">{t("bot.composeMessage")}</p>
              {!parentsConnected ? (
                <p className="text-xs text-amber-700">{t("bot.connectParentsFirst")}</p>
              ) : null}
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t("bot.messageTitlePlaceholder")}
                disabled={!parentsConnected || sending}
                maxLength={120}
              />
              <Textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder={t("bot.messageBodyPlaceholder")}
                disabled={!parentsConnected || sending}
                rows={3}
                maxLength={2000}
                className="resize-none"
              />
              <Button
                type="button"
                className="w-full cursor-pointer gap-1.5 sm:w-auto"
                onClick={sendParentMessage}
                loading={sending}
                disabled={!parentsConnected}
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                {t("bot.sendToParents")}
              </Button>
            </div>

            <div className="min-h-0 flex-1">
              <div className="mb-2 flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-slate-400" aria-hidden="true" />
                <p className="text-sm font-medium text-slate-900">
                  {t("bot.messageHistory")}
                  <span className="ml-1.5 text-slate-400">({messages.length})</span>
                </p>
              </div>
              {messages.length === 0 ? (
                <p className="border border-dashed border-slate-200 px-3 py-6 text-center text-xs text-slate-500">
                  {t("bot.messageHistoryEmpty")}
                </p>
              ) : (
                <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto border border-slate-200">
                  {messages.map((m) => (
                    <li key={m.id} className="space-y-1 px-3 py-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-medium text-slate-900">{m.title}</p>
                        <time
                          className="shrink-0 text-[11px] tabular-nums text-slate-400"
                          dateTime={m.createdAt}
                        >
                          {formatRelativeTime(m.createdAt)}
                        </time>
                      </div>
                      <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-600">
                        {m.message}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {m.sentByName ? `${m.sentByName}` : t("bot.parentFallback")}
                        {typeof m.parentCount === "number"
                          ? ` · ${t("bot.sentToParentsCount", { n: m.parentCount })}`
                          : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </section>

      <AlertDialog open={!!pendingRevoke} onOpenChange={(o) => !o && setPendingRevoke(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("bot.revokeTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("bot.revokeBody", { code: pendingRevoke?.code ?? "" })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-row justify-end gap-2 sm:space-x-0">
            <AlertDialogAction
              onClick={confirmRevoke}
              className="cursor-pointer bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {t("bot.revokeConfirm")}
            </AlertDialogAction>
            <AlertDialogCancel className="cursor-pointer">{t("bot.cancel")}</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!pendingRemove} onOpenChange={(o) => !o && setPendingRemove(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("bot.removeTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("bot.removeBody", {
                name: pendingRemove?.parentName || t("bot.parentFallback"),
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-row justify-end gap-2 sm:space-x-0">
            <AlertDialogAction
              onClick={confirmRemove}
              className="cursor-pointer bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {t("bot.removeConfirm")}
            </AlertDialogAction>
            <AlertDialogCancel className="cursor-pointer">{t("bot.cancel")}</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
