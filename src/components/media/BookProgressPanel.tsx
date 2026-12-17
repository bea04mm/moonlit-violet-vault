/**
 * Lazy-loaded book progress panel for `ProgressLogger`: tracks pages read with
 * a progress bar and quick increments, auto-transitions status, and logs, edits,
 * and deletes reading sessions with `ReadingTimer` and accurate per-session page deltas.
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
import { Badge } from "@/components/ui/Badge"
import type { MediaItem, MediaStatus, ReadingSession } from "@/lib/supabase/database.types"
import { ReadingTimer } from "./ReadingTimer"

/** Props for {@link BookProgressPanel}. */
export interface BookProgressPanelProps {
  /** Book record being tracked. */
  item: MediaItem
  /** Current reading status synchronized with the parent `ProgressLogger`. */
  status: MediaStatus
  /** Notifies the parent when page progress auto-transitions status. */
  onStatusChange: (status: MediaStatus) => void
  /** Persists partial updates to the vault and resolves `true` on success. */
  onCommit: (updates: Partial<MediaItem>) => Promise<boolean>
}

const QUICK_PAGE_STEPS = [10, 25, 50]

const INPUT_CLASS =
  "bg-surface border-border hover:border-primary/50 focus:border-primary focus:ring-primary/35 text-foreground placeholder:text-muted h-[38px] w-full rounded-xl border px-3.5 font-mono text-[13px] transition-all focus:ring-2 focus:outline-none"

const formatMinutes = (mins: number) =>
  mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`

const formatSessionDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
  })

/**
 * Interactive book progress tracker and reading session journal editor.
 * Supports quick page increments, live session timing, and inline edit/delete of logged sessions.
 */
export function BookProgressPanel({
  item,
  status,
  onStatusChange,
  onCommit,
}: BookProgressPanelProps) {
  const router = useRouter()
  const [pagesRead, setPagesRead] = useState(item.pages_read || 0)
  const [totalPages, setTotalPages] = useState(item.total_pages || 0)
  const [sessionStartPage, setSessionStartPage] = useState(item.pages_read || 0)
  const [readingTime, setReadingTime] = useState(item.reading_time_minutes || 0)
  const [sessions, setSessions] = useState<ReadingSession[]>(() =>
    (item.reading_sessions || []).map((s) => (s.id ? s : { ...s, id: crypto.randomUUID() }))
  )
  const [sessionMinutes, setSessionMinutes] = useState(0)
  const [sessionNotes, setSessionNotes] = useState("")
  const [isLoggingSession, setIsLoggingSession] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState({ minutes: 0, pages_read: 0, notes: "" })
  const [isSavingEdit, setIsSavingEdit] = useState(false)
  const [prevStatus, setPrevStatus] = useState(status)

  if (status !== prevStatus) {
    setPrevStatus(status)
    if (status === "read" && totalPages > 0 && pagesRead < totalPages) {
      setPagesRead(totalPages)
    }
  }

  const pct = totalPages > 0 ? Math.min(100, Math.round((pagesRead / totalPages) * 100)) : null
  const pagesLeft = totalPages > 0 ? Math.max(0, totalPages - pagesRead) : null
  const pagesDelta = Math.max(0, pagesRead - sessionStartPage)
  const canLogSession = sessionMinutes > 0 || sessionNotes.trim() !== "" || pagesDelta > 0

  const commitPages = async (nextPages: number, nextTotal: number) => {
    const safePages = Math.max(0, nextPages)
    const safeTotal = Math.max(0, nextTotal)
    setPagesRead(safePages)
    setTotalPages(safeTotal)

    let nextStatus = status
    if (safeTotal > 0 && safePages >= safeTotal && status !== "read") {
      nextStatus = "read"
      onStatusChange("read")
    } else if (safePages > 0 && status === "want_to_read") {
      nextStatus = "reading"
      onStatusChange("reading")
    }

    const ok = await onCommit({
      pages_read: safePages,
      total_pages: safeTotal > 0 ? safeTotal : null,
      status: nextStatus,
    })
    if (ok) router.refresh()
  }

  const handleQuickAdd = (delta: number) => {
    const target = totalPages > 0 ? Math.min(totalPages, pagesRead + delta) : pagesRead + delta
    if (target !== pagesRead) commitPages(target, totalPages)
  }

  const handleLogSession = async () => {
    if (!canLogSession) return
    setIsLoggingSession(true)
    try {
      const nextSessions: ReadingSession[] = [
        ...sessions,
        {
          id: crypto.randomUUID(),
          date: new Date().toISOString(),
          minutes: sessionMinutes,
          pages_read: pagesDelta,
          notes: sessionNotes.trim(),
        },
      ]
      const nextReadingTime = readingTime + sessionMinutes
      let nextStatus = status
      if (pagesRead > 0 && status === "want_to_read") {
        nextStatus = "reading"
        onStatusChange("reading")
      } else if (totalPages > 0 && pagesRead >= totalPages && status !== "read") {
        nextStatus = "read"
        onStatusChange("read")
      }

      const ok = await onCommit({
        pages_read: pagesRead,
        total_pages: totalPages > 0 ? totalPages : null,
        status: nextStatus,
        reading_time_minutes: nextReadingTime,
        reading_sessions: nextSessions,
      })

      if (ok) {
        setSessions(nextSessions)
        setReadingTime(nextReadingTime)
        setSessionStartPage(pagesRead)
        setSessionMinutes(0)
        setSessionNotes("")
        toast.success("Reading session logged!")
        router.refresh()
      }
    } finally {
      setIsLoggingSession(false)
    }
  }

  const startEditSession = (session: ReadingSession) => {
    setEditingId(session.id)
    setEditDraft({
      minutes: session.minutes || 0,
      pages_read: session.pages_read || 0,
      notes: session.notes || "",
    })
  }

  const handleSaveSessionEdit = async (session: ReadingSession) => {
    setIsSavingEdit(true)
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

      const ok = await onCommit({
        reading_sessions: nextSessions,
        reading_time_minutes: nextReadingTime,
      })

      if (ok) {
        setSessions(nextSessions)
        setReadingTime(nextReadingTime)
        setEditingId(null)
        toast.success("Session updated!")
        router.refresh()
      }
    } finally {
      setIsSavingEdit(false)
    }
  }

  const handleDeleteSession = async (session: ReadingSession) => {
    const nextSessions = sessions.filter((s) => s.id !== session.id)
    const nextReadingTime = Math.max(0, readingTime - (session.minutes || 0))
    const ok = await onCommit({
      reading_sessions: nextSessions.length > 0 ? nextSessions : null,
      reading_time_minutes: nextReadingTime,
    })

    if (ok) {
      setSessions(nextSessions)
      setReadingTime(nextReadingTime)
      if (editingId === session.id) setEditingId(null)
      toast.success("Session deleted")
      router.refresh()
    }
  }

  const sessionSummaryParts = [
    pagesDelta > 0 ? `+${pagesDelta} pg` : null,
    sessionMinutes > 0 ? formatMinutes(sessionMinutes) : null,
  ].filter(Boolean)

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-foreground text-xs font-medium">Pages Read</span>
          <span className="text-muted font-mono text-xs">
            {pagesRead} / {totalPages || "?"}
            {pct !== null && (
              <span className="text-primary ml-1.5 font-semibold">
                ({pct}%{pagesLeft !== null && pagesLeft > 0 ? ` · ${pagesLeft} left` : ""})
              </span>
            )}
          </span>
        </div>

        {pct !== null && (
          <div className="bg-surface-elevated border-border h-2 w-full overflow-hidden rounded-full border">
            <div
              className="bg-primary h-full rounded-full transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          {QUICK_PAGE_STEPS.map((step) => (
            <button
              key={step}
              type="button"
              onClick={() => handleQuickAdd(step)}
              disabled={totalPages > 0 && pagesRead >= totalPages}
              className="bg-surface border-border hover:border-primary/50 hover:text-primary text-muted cursor-pointer rounded-lg border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40"
            >
              +{step} pg
            </button>
          ))}
          {totalPages > 0 && pagesRead < totalPages && (
            <button
              type="button"
              onClick={() => commitPages(totalPages, totalPages)}
              className="border-primary/30 bg-primary/10 text-primary hover:bg-primary/20 ml-auto cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors"
            >
              Mark Finished
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3.5">
        <div>
          <label className="text-muted mb-1 block text-xs font-medium">Current page</label>
          <input
            type="number"
            min="0"
            value={pagesRead}
            onChange={(e) => setPagesRead(Math.max(0, Number(e.target.value)))}
            onBlur={(e) => commitPages(Number(e.target.value), totalPages)}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitPages(pagesRead, totalPages)
            }}
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label className="text-muted mb-1 block text-xs font-medium">Total pages</label>
          <input
            type="number"
            min="0"
            value={totalPages}
            onChange={(e) => setTotalPages(Math.max(0, Number(e.target.value)))}
            onBlur={(e) => commitPages(pagesRead, Number(e.target.value))}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitPages(pagesRead, totalPages)
            }}
            className={INPUT_CLASS}
          />
        </div>
      </div>

      <div className="border-border space-y-3 border-t pt-4">
        <div className="flex items-center justify-between">
          <span className="text-foreground text-xs font-medium">Reading Session</span>
          <span className="text-muted font-mono text-xs">
            Total: {formatMinutes(readingTime + sessionMinutes)}
          </span>
        </div>

        <ReadingTimer
          itemId={item.id}
          onStop={(mins) => setSessionMinutes((prev) => prev + mins)}
        />

        <div>
          <label className="text-muted mb-1 block text-xs font-medium">
            Session duration (minutes)
          </label>
          <input
            type="number"
            min="0"
            placeholder="+ Add minutes"
            value={sessionMinutes || ""}
            onChange={(e) => setSessionMinutes(Math.max(0, Number(e.target.value)))}
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <label className="text-muted mb-1 block text-xs font-medium">Session notes</label>
          <textarea
            rows={2}
            placeholder="Write a quick note for this reading session..."
            value={sessionNotes}
            onChange={(e) => setSessionNotes(e.target.value)}
            className="bg-surface border-border hover:border-primary/50 focus:border-primary focus:ring-primary/35 text-foreground placeholder:text-muted w-full resize-none rounded-xl border px-3.5 py-2 text-[13px] transition-all focus:ring-2 focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-muted text-[11px]">
            {pagesDelta > 0
              ? `Includes +${pagesDelta} pages since last session`
              : "Log time, pages, or notes to your reading journal"}
          </span>
          <button
            type="button"
            onClick={handleLogSession}
            disabled={!canLogSession || isLoggingSession}
            className="bg-primary hover:bg-primary-hover text-primary-fg shrink-0 cursor-pointer rounded-xl px-4 py-2 text-xs font-semibold shadow-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isLoggingSession
              ? "Logging..."
              : sessionSummaryParts.length > 0
                ? `Log Session (${sessionSummaryParts.join(" · ")})`
                : "Log Session"}
          </button>
        </div>

        {sessions.length > 0 && (
          <div className="border-border space-y-2.5 border-t pt-4">
            <div className="flex items-center justify-between">
              <span className="text-foreground text-xs font-medium">Logged Sessions</span>
              <span className="text-muted font-mono text-[11px]">{sessions.length} total</span>
            </div>

            <div className="space-y-2">
              {[...sessions].reverse().map((session) => {
                const isEditing = editingId === session.id
                return (
                  <div
                    key={session.id}
                    className="bg-surface border-border rounded-xl border p-3 transition-colors"
                  >
                    {isEditing ? (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-foreground text-xs font-semibold">
                            {formatSessionDate(session.date)}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleSaveSessionEdit(session)}
                              disabled={isSavingEdit}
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
                            onChange={(e) =>
                              setEditDraft((d) => ({ ...d, notes: e.target.value }))
                            }
                            placeholder="Add or edit session notes..."
                            className="bg-surface border-border hover:border-primary/50 focus:border-primary focus:ring-primary/35 text-foreground placeholder:text-muted w-full resize-none rounded-xl border px-3 py-2 text-xs transition-all focus:ring-2 focus:outline-none"
                          />
                        </div>
                      </div>
                    ) : (
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-foreground text-xs font-semibold">
                            {formatSessionDate(session.date)}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {session.pages_read > 0 && (
                              <Badge variant="glass" className="text-[11px]">
                                +{session.pages_read} pg
                              </Badge>
                            )}
                            {session.minutes > 0 && (
                              <Badge
                                variant="glass"
                                className="flex items-center gap-1 text-[11px]"
                              >
                                <AccessTimeIcon sx={{ fontSize: 12 }} className="text-muted" />
                                {formatMinutes(session.minutes)}
                              </Badge>
                            )}
                            <button
                              type="button"
                              onClick={() => startEditSession(session)}
                              className="text-muted hover:text-primary hover:bg-surface-elevated cursor-pointer rounded-md p-1 transition-colors"
                              aria-label="Edit session"
                            >
                              <EditOutlinedIcon sx={{ fontSize: 14 }} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSession(session)}
                              className="text-muted hover:bg-surface-elevated cursor-pointer rounded-md p-1 transition-colors hover:text-rose-500"
                              aria-label="Delete session"
                            >
                              <DeleteOutlinedIcon sx={{ fontSize: 14 }} />
                            </button>
                          </div>
                        </div>
                        {session.notes && (
                          <p className="text-muted font-handwriting mt-1.5 text-base leading-relaxed italic">
                            &ldquo;{session.notes}&rdquo;
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
