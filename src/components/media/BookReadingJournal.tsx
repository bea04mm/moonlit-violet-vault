/**
 * Unified Reading Journal timeline with inline editing and deletion for each
 * reading session, lazily loaded when opening the Journal tab on book detail pages.
 *
 * @packageDocumentation
 */
"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import EditOutlinedIcon from "@mui/icons-material/EditOutlined"
import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined"
import CheckIcon from "@mui/icons-material/Check"
import CloseIcon from "@mui/icons-material/Close"
import AccessTimeIcon from "@mui/icons-material/AccessTime"
import AutoStoriesIcon from "@mui/icons-material/AutoStories"
import { Badge } from "@/components/ui/Badge"
import { VaultTooltip } from "@/components/ui/VaultTooltip"
import { updateMediaProgress } from "@/lib/actions/mediaActions"
import type { MediaItem, ReadingSession } from "@/lib/supabase/database.types"

/** Props for {@link BookReadingJournal}. */
export interface BookReadingJournalProps {
  /** Book record whose reading sessions are displayed and edited. */
  item: MediaItem
}

const INPUT_CLASS =
  "bg-surface border-border hover:border-primary/50 focus:border-primary focus:ring-primary/35 text-foreground placeholder:text-muted h-[34px] w-full rounded-lg border px-2.5 font-mono text-xs transition-all focus:ring-2 focus:outline-none"

const formatMinutes = (mins: number) =>
  mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`

const formatSessionDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
  })

const normalizeSessions = (raw: ReadingSession[] | null): ReadingSession[] =>
  (raw || []).map((s, idx) => (s.id ? s : { ...s, id: `${s.date}-${idx}` }))

/**
 * Unified Reading Journal timeline with inline editing and deletion for each session.
 */
export function BookReadingJournal({ item }: BookReadingJournalProps) {
  const router = useRouter()
  const [sessions, setSessions] = useState<ReadingSession[]>(() =>
    normalizeSessions(item.reading_sessions)
  )
  const [readingTime, setReadingTime] = useState(item.reading_time_minutes || 0)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState({ minutes: 0, pages_read: 0, notes: "" })
  const [isSaving, setIsSaving] = useState(false)

  const [prevItem, setPrevItem] = useState(item)
  if (item !== prevItem) {
    setPrevItem(item)
    setSessions(normalizeSessions(item.reading_sessions))
    setReadingTime(item.reading_time_minutes || 0)
  }

  const startEdit = (session: ReadingSession) => {
    setEditingId(session.id)
    setEditDraft({
      minutes: session.minutes || 0,
      pages_read: session.pages_read || 0,
      notes: session.notes || "",
    })
  }

  const handleSaveEdit = async (session: ReadingSession) => {
    setIsSaving(true)
    try {
      const nextMinutes = Math.max(0, editDraft.minutes)
      const nextPages = Math.max(0, editDraft.pages_read)
      const nextNotes = editDraft.notes.trim()
      const nextSessions = sessions.map((s) =>
        s.id === session.id
          ? { ...s, minutes: nextMinutes, pages_read: nextPages, notes: nextNotes }
          : s
      )
      const nextReadingTime = Math.max(0, readingTime + (nextMinutes - (session.minutes || 0)))

      await updateMediaProgress(
        item.id,
        { reading_sessions: nextSessions, reading_time_minutes: nextReadingTime },
        "book"
      )
      setSessions(nextSessions)
      setReadingTime(nextReadingTime)
      setEditingId(null)
      toast.success("Session updated!")
      router.refresh()
    } catch {
      toast.error("Failed to update session.")
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async (session: ReadingSession) => {
    try {
      const nextSessions = sessions.filter((s) => s.id !== session.id)
      const nextReadingTime = Math.max(0, readingTime - (session.minutes || 0))
      await updateMediaProgress(
        item.id,
        {
          reading_sessions: nextSessions.length > 0 ? nextSessions : null,
          reading_time_minutes: nextReadingTime,
        },
        "book"
      )
      setSessions(nextSessions)
      setReadingTime(nextReadingTime)
      if (editingId === session.id) setEditingId(null)
      toast.success("Session deleted")
      router.refresh()
    } catch {
      toast.error("Failed to delete session.")
    }
  }

  if (sessions.length === 0) {
    return (
      <div className="border-border bg-surface/60 flex flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-10 text-center">
        <AutoStoriesIcon className="text-primary/50 mb-2" sx={{ fontSize: 28 }} />
        <p className="text-foreground text-sm font-medium">No reading sessions yet</p>
        <p className="text-muted mt-1 max-w-xs text-xs">
          Use <span className="text-foreground font-medium">Start Reading</span> or{" "}
          <span className="text-foreground font-medium">+ Log Session</span> above to record
          reading time and notes.
        </p>
      </div>
    )
  }

  return (
    <div className="border-border relative ml-3 space-y-4 border-l">
      {[...sessions].reverse().map((session) => {
        const isEditing = editingId === session.id
        return (
          <div key={session.id} className="relative pl-6">
            <div className="bg-primary absolute top-3.5 -left-1.25 h-2.5 w-2.5 rounded-full" />
            <div className="bg-surface border-border rounded-xl border p-3.5 shadow-sm">
              {isEditing ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-foreground text-xs font-semibold">
                      {formatSessionDate(session.date)}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleSaveEdit(session)}
                        disabled={isSaving}
                        className="bg-primary text-primary-fg hover:bg-primary-hover inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50"
                      >
                        <CheckIcon sx={{ fontSize: 13 }} />
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="text-muted hover:text-foreground hover:bg-surface-elevated inline-flex cursor-pointer items-center rounded-lg p-1 transition-colors"
                        aria-label="Cancel edit"
                      >
                        <CloseIcon sx={{ fontSize: 14 }} />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-muted mb-1 block text-[11px]">Pages read</label>
                      <input
                        type="number"
                        min="0"
                        value={editDraft.pages_read}
                        onChange={(e) =>
                          setEditDraft((d) => ({
                            ...d,
                            pages_read: Math.max(0, Number(e.target.value)),
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className="text-muted mb-1 block text-[11px]">Minutes</label>
                      <input
                        type="number"
                        min="0"
                        value={editDraft.minutes}
                        onChange={(e) =>
                          setEditDraft((d) => ({
                            ...d,
                            minutes: Math.max(0, Number(e.target.value)),
                          }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-muted mb-1 block text-[11px]">Session notes</label>
                    <textarea
                      rows={2}
                      value={editDraft.notes}
                      onChange={(e) => setEditDraft((d) => ({ ...d, notes: e.target.value }))}
                      placeholder="Add or edit session notes..."
                      className="bg-surface border-border hover:border-primary/50 focus:border-primary focus:ring-primary/35 text-foreground placeholder:text-muted w-full resize-none rounded-lg border px-3 py-2 text-xs transition-all focus:ring-2 focus:outline-none"
                    />
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-foreground text-xs font-semibold capitalize">
                      {formatSessionDate(session.date)}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {session.pages_read > 0 && (
                        <Badge variant="glass" className="text-[11px]">
                          +{session.pages_read} pages
                        </Badge>
                      )}
                      {session.minutes > 0 && (
                        <Badge variant="glass" className="flex items-center gap-1 text-[11px]">
                          <AccessTimeIcon sx={{ fontSize: 12 }} className="text-muted" />
                          {formatMinutes(session.minutes)}
                        </Badge>
                      )}
                      <VaultTooltip label="Edit session">
                        <button
                          type="button"
                          onClick={() => startEdit(session)}
                          className="text-muted hover:text-primary hover:bg-surface-elevated cursor-pointer rounded-md p-1 transition-colors"
                          aria-label="Edit session"
                        >
                          <EditOutlinedIcon sx={{ fontSize: 14 }} />
                        </button>
                      </VaultTooltip>
                      <VaultTooltip label="Delete session">
                        <button
                          type="button"
                          onClick={() => handleDelete(session)}
                          className="text-muted hover:bg-surface-elevated cursor-pointer rounded-md p-1 transition-colors hover:text-rose-500"
                          aria-label="Delete session"
                        >
                          <DeleteOutlinedIcon sx={{ fontSize: 14 }} />
                        </button>
                      </VaultTooltip>
                    </div>
                  </div>
                  {session.notes && (
                    <p className="text-muted font-handwriting mt-1.5 text-base leading-relaxed italic [overflow-wrap:anywhere]">
                      &ldquo;{session.notes}&rdquo;
                    </p>
                  )}
                </>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
