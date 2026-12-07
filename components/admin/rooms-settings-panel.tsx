"use client"

import { useCallback, useEffect, useState } from "react"
import { Archive, DoorOpen, Pencil, Plus } from "lucide-react"
import { roomsApi, type Room } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Separator } from "@/components/ui/separator"
import { useToast } from "@/hooks/use-toast"
import { useI18n } from "@/lib/i18n/i18n-provider"

function RoomsSkeleton() {
  return (
    <Card className="gap-0 py-0 shadow-none">
      <CardContent className="space-y-3 px-4 py-3">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-4 w-64" />
        {[0, 1].map((i) => (
          <div key={i} className="flex items-center gap-3 py-2">
            <Skeleton className="h-8 w-8 rounded-lg" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-20" />
            </div>
            <Skeleton className="h-8 w-16" />
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

export default function RoomsSettingsPanel() {
  const { t } = useI18n()
  const { toast } = useToast()
  const [rooms, setRooms] = useState<Room[]>([])
  const [loading, setLoading] = useState(true)
  const [name, setName] = useState("")
  const [capacity, setCapacity] = useState("")
  const [creating, setCreating] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState("")
  const [editCapacity, setEditCapacity] = useState("")
  const [busyId, setBusyId] = useState<string | null>(null)

  const loadRooms = useCallback(async () => {
    setLoading(true)
    try {
      const data = await roomsApi.list()
      setRooms(data)
    } catch (err) {
      toast({
        title: t("settings.rooms.errorLoad"),
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }, [t, toast])

  useEffect(() => {
    void loadRooms()
  }, [loadRooms])

  const parseCapacity = (raw: string): number | null | undefined => {
    const trimmed = raw.trim()
    if (!trimmed) return null
    const value = Number(trimmed)
    if (!Number.isFinite(value) || value < 1) return undefined
    return Math.floor(value)
  }

  const handleCreate = async () => {
    const trimmedName = name.trim()
    if (!trimmedName) {
      toast({ title: t("settings.rooms.nameRequired"), variant: "destructive" })
      return
    }
    const nextCapacity = parseCapacity(capacity)
    if (nextCapacity === undefined) {
      toast({ title: t("settings.rooms.capacityInvalid"), variant: "destructive" })
      return
    }

    setCreating(true)
    try {
      const room = await roomsApi.create({
        name: trimmedName,
        capacity: nextCapacity,
      })
      setRooms((prev) => [...prev, room].sort((a, b) => a.name.localeCompare(b.name)))
      setName("")
      setCapacity("")
      toast({ title: t("settings.rooms.toastCreated") })
    } catch (err) {
      toast({
        title: t("settings.rooms.errorSave"),
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      })
    } finally {
      setCreating(false)
    }
  }

  const startEdit = (room: Room) => {
    setEditingId(room.id)
    setEditName(room.name)
    setEditCapacity(room.capacity != null ? String(room.capacity) : "")
  }

  const handleSaveEdit = async (roomId: string) => {
    const trimmedName = editName.trim()
    if (!trimmedName) {
      toast({ title: t("settings.rooms.nameRequired"), variant: "destructive" })
      return
    }
    const nextCapacity = parseCapacity(editCapacity)
    if (nextCapacity === undefined) {
      toast({ title: t("settings.rooms.capacityInvalid"), variant: "destructive" })
      return
    }

    setBusyId(roomId)
    try {
      const updated = await roomsApi.update(roomId, {
        name: trimmedName,
        capacity: nextCapacity,
      })
      setRooms((prev) =>
        prev
          .map((room) => (room.id === roomId ? updated : room))
          .sort((a, b) => a.name.localeCompare(b.name)),
      )
      setEditingId(null)
      toast({ title: t("settings.rooms.toastUpdated") })
    } catch (err) {
      toast({
        title: t("settings.rooms.errorSave"),
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      })
    } finally {
      setBusyId(null)
    }
  }

  const handleArchive = async (roomId: string) => {
    setBusyId(roomId)
    try {
      await roomsApi.update(roomId, { archived: true })
      setRooms((prev) => prev.filter((room) => room.id !== roomId))
      if (editingId === roomId) setEditingId(null)
      toast({ title: t("settings.rooms.toastArchived") })
    } catch (err) {
      toast({
        title: t("settings.rooms.errorSave"),
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      })
    } finally {
      setBusyId(null)
    }
  }

  if (loading) return <RoomsSkeleton />

  return (
    <Card className="gap-0 py-0 shadow-none">
      <CardContent className="px-4 py-3">
        <p className="px-1 pb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
          {t("settings.rooms.title")}
        </p>
        <p className="mb-3 px-1 text-xs leading-relaxed text-slate-500">
          {t("settings.rooms.description")}
        </p>

        <div className="space-y-2 rounded-lg border border-slate-100 bg-slate-50/70 p-3">
          <div className="grid gap-2 sm:grid-cols-[1fr_120px_auto]">
            <div className="space-y-1">
              <Label htmlFor="room-name" className="text-xs">
                {t("settings.rooms.name")}
              </Label>
              <Input
                id="room-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t("settings.rooms.namePlaceholder")}
                className="h-9 bg-white"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="room-capacity" className="text-xs">
                {t("settings.rooms.capacity")}
              </Label>
              <Input
                id="room-capacity"
                inputMode="numeric"
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                placeholder={t("settings.rooms.capacityOptional")}
                className="h-9 bg-white"
              />
            </div>
            <div className="flex items-end">
              <Button
                type="button"
                size="sm"
                className="h-9 w-full sm:w-auto"
                loading={creating}
                onClick={() => void handleCreate()}
              >
                <Plus className="mr-1 h-3.5 w-3.5" />
                {t("settings.rooms.add")}
              </Button>
            </div>
          </div>
        </div>

        <Separator className="my-3" />

        {rooms.length === 0 ? (
          <p className="px-1 py-2 text-sm text-slate-500">{t("settings.rooms.empty")}</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {rooms.map((room) => {
              const isEditing = editingId === room.id
              return (
                <li key={room.id} className="flex flex-wrap items-start gap-3 py-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                    <DoorOpen className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    {isEditing ? (
                      <div className="grid gap-2 sm:grid-cols-[1fr_120px]">
                        <div className="space-y-1">
                          <Label htmlFor={`edit-name-${room.id}`} className="text-xs">
                            {t("settings.rooms.name")}
                          </Label>
                          <Input
                            id={`edit-name-${room.id}`}
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="h-8"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor={`edit-capacity-${room.id}`} className="text-xs">
                            {t("settings.rooms.capacity")}
                          </Label>
                          <Input
                            id={`edit-capacity-${room.id}`}
                            inputMode="numeric"
                            value={editCapacity}
                            onChange={(e) => setEditCapacity(e.target.value)}
                            placeholder={t("settings.rooms.capacityOptional")}
                            className="h-8"
                          />
                        </div>
                      </div>
                    ) : (
                      <div>
                        <p className="text-sm font-medium text-slate-900">{room.name}</p>
                        <p className="text-xs text-slate-500">
                          {room.capacity != null
                            ? t("settings.rooms.capacityValue", { n: room.capacity })
                            : t("settings.rooms.noCapacity")}
                        </p>
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-1.5">
                    {isEditing ? (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          loading={busyId === room.id}
                          onClick={() => void handleSaveEdit(room.id)}
                        >
                          {t("common.save")}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busyId === room.id}
                          onClick={() => setEditingId(null)}
                        >
                          {t("common.cancel")}
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId === room.id}
                          onClick={() => startEdit(room)}
                        >
                          <Pencil className="mr-1 h-3.5 w-3.5" />
                          {t("settings.rooms.rename")}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-slate-600"
                          loading={busyId === room.id}
                          onClick={() => void handleArchive(room.id)}
                        >
                          <Archive className="mr-1 h-3.5 w-3.5" />
                          {t("settings.rooms.archive")}
                        </Button>
                      </>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
