/**
 * App-like book reading hub (`BookProgressPanel`) and unified editable timeline
 * (`BookReadingJournal`) for book detail pages.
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
import AddIcon from "@mui/icons-material/Add"
import AutoStoriesIcon from "@mui/icons-material/AutoStories"
import { Badge } from "@/components/ui/Badge"
import { VaultTooltip } from "@/components/ui/VaultTooltip"
import { updateMediaProgress } from "@/lib/actions/mediaActions"
import type { MediaItem, MediaStatus, ReadingSession } from "@/lib/supabase/database.types"
import { ReadingTimer } from "./ReadingTimer"

/** Props for {@link BookProgressPanel}. */
export interface BookProgressPanelProps {
  /** Book record being tracked. */
  item: MediaItem
  /** Current reading status synchronized with the parent detail view. */
  status: MediaStatus
  /** Notifies the parent when page progress auto-transitions status. */
  onStatusChange: (status: MediaStatus) => void
}

/** Props for {@link BookReadingJournal}. */
export interface BookReadingJournalProps {
  /** Book record whose reading sessions are displayed and edited. */
  item: MediaItem
}

const QUICK_PAGE_STEPS = [10, 25, 50]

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
 * Interactive hero card for book progress: live draggable progress bar, segmented
 * quick page stepper, inline total-pages edit, reading timer, and collapsible session logger.
 */
export function BookProgressPanel({ item, status, onStatusChange }: BookProgressPanelProps) {
  const router = useRouter()
  const [pagesRead, setPagesRead] = useState(item.pages_read || 0)
  const [totalPages, setTotalPages] = useState(item.total_pages || 0)
  const [editingTotal, setEditingTotal] = useState(false)
  const [sessionStartPage, setSessionStartPage] = useState(item.pages_read || 0)
  const [readingTime, setReadingTime] = useState(item.reading_time_minutes || 0)
  const [sessions, setSessions] = useState<ReadingSession[]>(() =>
    normalizeSessions(item.reading_sessions)
  )
  const [showLogDrawer, setShowLogDrawer] = useState(false)
  const [sessionMinutes, setSessionMinutes] = useState(0)
  const [sessionPagesInput, setSessionPagesInput] = useState<number | null>(null)
  const [sessionNotes, setSessionNotes] = useState("")
  const [isLogging, setIsLogging] = useState(false)

  const [prevItem, setPrevItem] = useState(item)
  if (item !== prevItem) {
    setPrevItem(item)
    setPagesRead(item.pages_read || 0)
    setTotalPages(item.total_pages || 0)
    setReadingTime(item.reading_time_minutes || 0)
    setSessions(normalizeSessions(item.reading_sessions))
  }

  const [prevStatus, setPrevStatus] = useState(status)
  if (status !== prevStatus) {
    setPrevStatus(status)
    if (status === "read" && totalPages > 0 && pagesRead < totalPages) {
      setPagesRead(totalPages)
    }
  }

  const pct = totalPages > 0 ? Math.min(100, Math.round((pagesRead / totalPages) * 100)) : null
  const pagesLeft = totalPages > 0 ? Math.max(0, totalPages - pagesRead) : null
  const pagesPerHour =
    readingTime > 0 && pagesRead > 0 ? Math.round((pagesRead / readingTime) * 60) : null
  const estMinsLeft =
    pagesLeft !== null && pagesLeft > 0 && readingTime > 0 && pagesRead > 0
      ? Math.max(1, Math.round((pagesLeft / pagesRead) * readingTime))
      : null
  const autoPagesDelta = Math.max(0, pagesRead - sessionStartPage)
  const effectiveSessionPages = sessionPagesInput ?? autoPagesDelta
  const canLogSession =
    sessionMinutes > 0 || sessionNotes.trim() !== "" || effectiveSessionPages > 0

  const commit = async (updates: Partial<MediaItem>) => {
    try {
      await updateMediaProgress(item.id, updates, "book")
      return true
    } catch {
      toast.error("Failed to save progress.")
      return false
    }
  }

  const commitPages = async (nextPages: number, nextTotal: number) => {
    const safePages = Math.max(0, nextPages)
    const safeTotal = Math.max(0, nextTotal)
    setPagesRead(safePages)
    setTotalPages(safeTotal)
    setEditingTotal(false)

    let nextStatus = status
    if (safeTotal > 0 && safePages >= safeTotal && status !== "read") {
      nextStatus = "read"
      onStatusChange("read")
    } else if (safePages > 0 && status === "want_to_read") {
      nextStatus = "reading"
      onStatusChange("reading")
    }

    if (
      await commit({
        pages_read: safePages,
        total_pages: safeTotal > 0 ? safeTotal : null,
        status: nextStatus,
      })
    ) {
      router.refresh()
    }
  }

  const handleQuickAdd = (delta: number) => {
    const target =
      totalPages > 0
        ? Math.max(0, Math.min(totalPages, pagesRead + delta))
        : Math.max(0, pagesRead + delta)
    if (target !== pagesRead) commitPages(target, totalPages)
  }

  const handleTimerFinish = (mins: number) => {
    setSessionMinutes((prev) => prev + mins)
    setShowLogDrawer(true)
  }

  const handleLogSession = async () => {
    if (!canLogSession) return
    setIsLogging(true)
    try {
      const nextSessions: ReadingSession[] = [
        ...sessions,
        {
          id: crypto.randomUUID(),
          date: new Date().toISOString(),
          minutes: sessionMinutes,
          pages_read: effectiveSessionPages,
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

      const ok = await commit({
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
        setSessionPagesInput(null)
        setSessionNotes("")
        setShowLogDrawer(false)
        toast.success("Reading session saved to Journal!")
        router.refresh()
      }
    } finally {
      setIsLogging(false)
    }
  }

  return (
    <div className="border-border bg-surface shadow-card overflow-hidden rounded-2xl border">
      {/* Top Progress Zone */}
      <div className="space-y-3.5 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <span className="text-muted text-[11px] font-semibold tracking-wider uppercase">
              Reading Progress
            </span>
            <span className="font-handwriting text-accent text-base leading-none select-none">
              page tracker
            </span>
          </div>

          <div className="text-muted flex flex-wrap items-center gap-2 font-mono text-[11px]">
            {readingTime > 0 && (
              <span className="inline-flex items-center gap-1">
                <AccessTimeIcon sx={{ fontSize: 12 }} className="text-primary/80" />
                {formatMinutes(readingTime)}
                {pagesPerHour !== null && pagesPerHour > 0 ? ` · ${pagesPerHour} pg/h` : ""}
              </span>
            )}
            {estMinsLeft !== null && (
              <span className="bg-primary/10 text-primary border-primary/20 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold">
                ~{formatMinutes(estMinsLeft)} left
              </span>
            )}
          </div>
        </div>

        {/* Focal Metric Readout */}
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <div className="flex items-baseline gap-3">
            <span className="font-display text-primary text-3xl leading-none font-bold tracking-tight tabular-nums sm:text-4xl">
              {pct !== null ? `${pct}%` : `${pagesRead}`}
            </span>
            <div className="text-muted flex items-baseline gap-1 font-mono text-xs">
              <span className="text-foreground font-semibold tabular-nums">{pagesRead}</span>
              <span>/</span>
              {editingTotal ? (
                <input
                  type="number"
                  min="0"
                  autoFocus
                  value={totalPages}
                  onChange={(e) => setTotalPages(Math.max(0, Number(e.target.value)))}
                  onBlur={(e) => commitPages(pagesRead, Number(e.target.value))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") commitPages(pagesRead, totalPages)
                    if (e.key === "Escape") setEditingTotal(false)
                  }}
                  className="bg-surface-elevated border-primary text-foreground h-6 w-16 rounded border px-1.5 font-mono text-xs focus:outline-none"
                  aria-label="Total pages"
                />
              ) : (
                <VaultTooltip label="Edit total pages">
                  <button
                    type="button"
                    onClick={() => setEditingTotal(true)}
                    className="text-muted hover:text-primary inline-flex cursor-pointer items-center gap-1 transition-colors"
                  >
                    <span>{totalPages > 0 ? `${totalPages} pages` : "set total"}</span>
                    <EditOutlinedIcon sx={{ fontSize: 11 }} className="opacity-60" />
                  </button>
                </VaultTooltip>
              )}
            </div>
          </div>

          {pagesLeft !== null && pagesLeft > 0 ? (
            <span className="text-muted font-mono text-[11px]">{pagesLeft} pages left</span>
          ) : pct === 100 ? (
            <span className="text-primary font-handwriting text-lg leading-none select-none">
              finished reading
            </span>
          ) : null}
        </div>

        {/* Tactile Gradient Scrubber */}
        {pct !== null && (
          <div className="group relative flex items-center py-1">
            <div className="bg-surface-elevated border-border/80 h-2.5 w-full overflow-hidden rounded-full border">
              <div
                className="from-primary to-accent h-full rounded-full bg-linear-to-r transition-all duration-200"
                style={{ width: `${pct}%` }}
              />
            </div>
            <input
              type="range"
              min={0}
              max={totalPages}
              value={Math.min(pagesRead, totalPages)}
              onChange={(e) => setPagesRead(Number(e.target.value))}
              onMouseUp={(e) => commitPages(Number(e.currentTarget.value), totalPages)}
              onTouchEnd={(e) => commitPages(Number(e.currentTarget.value), totalPages)}
              onKeyUp={(e) => commitPages(Number(e.currentTarget.value), totalPages)}
              aria-label="Reading progress slider"
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
            <div
              aria-hidden="true"
              className="bg-primary border-surface pointer-events-none absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 shadow-sm transition-transform group-hover:scale-125"
              style={{ left: `${pct}%` }}
            />
          </div>
        )}
      </div>

      {/* Bottom Tonal Action Dock */}
      <div className="border-border-subtle bg-surface-elevated/40 space-y-3 border-t px-4 py-3 sm:px-5">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-1.5">
            <div className="bg-surface border-border flex h-8.5 flex-1 items-center overflow-hidden rounded-xl border shadow-2xs sm:inline-flex sm:flex-none">
              <button
                type="button"
                onClick={() => handleQuickAdd(-5)}
                disabled={pagesRead <= 0}
                className="text-muted hover:text-primary hover:bg-surface-elevated h-full flex-1 cursor-pointer px-2.5 font-mono text-[11px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-35 sm:flex-none"
                aria-label="Subtract 5 pages"
              >
                -5
              </button>
              <div className="border-border bg-surface-elevated/60 flex h-full items-center justify-center gap-1 border-x px-2.5">
                <span className="text-muted text-[10px] font-medium">p.</span>
                <input
                  type="number"
                  min="0"
                  value={pagesRead}
                  onChange={(e) => setPagesRead(Math.max(0, Number(e.target.value)))}
                  onBlur={(e) => commitPages(Number(e.target.value), totalPages)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") commitPages(pagesRead, totalPages)
                  }}
                  className="text-foreground w-11 bg-transparent text-center font-mono text-xs font-bold focus:outline-none"
                  aria-label="Current page"
                />
              </div>
              {QUICK_PAGE_STEPS.map((step) => (
                <button
                  key={step}
                  type="button"
                  onClick={() => handleQuickAdd(step)}
                  disabled={totalPages > 0 && pagesRead >= totalPages}
                  className="border-border text-foreground hover:text-primary hover:bg-surface-elevated h-full flex-1 cursor-pointer border-r px-2.5 font-mono text-[11px] font-semibold transition-colors last:border-r-0 disabled:cursor-not-allowed disabled:opacity-35 sm:flex-none"
                >
                  +{step}
                </button>
              ))}
            </div>

            {totalPages > 0 && pagesRead < totalPages && (
              <button
                type="button"
                onClick={() => commitPages(totalPages, totalPages)}
                className="border-primary/30 bg-primary/10 text-primary hover:bg-primary/20 h-8.5 shrink-0 cursor-pointer rounded-xl border px-3 text-[11px] font-semibold transition-colors"
              >
                Finish
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div className="flex flex-1 sm:flex-none">
              <ReadingTimer itemId={item.id} onStop={handleTimerFinish} />
            </div>

            <button
              type="button"
              onClick={() => setShowLogDrawer((v) => !v)}
              className={`inline-flex h-8.5 flex-1 cursor-pointer items-center justify-center gap-1 rounded-xl border px-3 text-xs font-semibold shadow-2xs transition-colors sm:flex-none ${
                showLogDrawer
                  ? "border-primary/40 bg-primary/15 text-primary"
                  : "bg-surface border-border text-foreground hover:border-primary/40 hover:text-primary"
              }`}
            >
              <AddIcon sx={{ fontSize: 14 }} />
              Session
            </button>
          </div>
        </div>

        {/* Collapsible Inline Session Drawer */}
        {showLogDrawer && (
          <div className="bg-surface border-border animate-fade-in space-y-3 rounded-xl border p-3.5 shadow-2xs">
            <div className="flex items-center justify-between">
              <div className="flex items-baseline gap-2">
                <span className="text-foreground text-xs font-semibold">New Reading Session</span>
                <span className="font-handwriting text-accent text-base leading-none select-none">
                  session note
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowLogDrawer(false)}
                className="text-muted hover:text-foreground cursor-pointer rounded-md p-0.5"
                aria-label="Close session form"
              >
                <CloseIcon sx={{ fontSize: 14 }} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-muted mb-1 block text-[11px]">Pages read</label>
                <input
                  type="number"
                  min="0"
                  value={effectiveSessionPages}
                  onChange={(e) => setSessionPagesInput(Math.max(0, Number(e.target.value)))}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className="text-muted mb-1 block text-[11px]">Duration (min)</label>
                <input
                  type="number"
                  min="0"
                  placeholder="0"
                  value={sessionMinutes || ""}
                  onChange={(e) => setSessionMinutes(Math.max(0, Number(e.target.value)))}
                  className={INPUT_CLASS}
                />
              </div>
            </div>

            <div>
              <label className="text-muted mb-1 block text-[11px]">Session notes / thoughts</label>
              <textarea
                rows={2}
                value={sessionNotes}
                onChange={(e) => setSessionNotes(e.target.value)}
                placeholder="Favorite quote, chapter thoughts, or quick note..."
                className="bg-surface border-border hover:border-primary/50 focus:border-primary focus:ring-primary/35 text-foreground placeholder:text-muted w-full resize-none rounded-lg border px-3 py-2 text-xs transition-all focus:ring-2 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowLogDrawer(false)}
                className="text-muted hover:text-foreground cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleLogSession}
                disabled={!canLogSession || isLogging}
                className="bg-primary hover:bg-primary-hover text-primary-fg cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-semibold shadow-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isLogging ? "Saving..." : "Save Session"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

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
