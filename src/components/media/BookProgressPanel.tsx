/**
 * Lazy-loaded book progress panel for `ProgressLogger`: tracks pages read,
 * auto-completes to "read" at total pages, and integrates `ReadingTimer` and session notes.
 *
 * @packageDocumentation
 */
"use client"

import { useState } from "react"
import type { MediaItem, MediaStatus } from "@/lib/supabase/database.types"
import { ReadingTimer } from "./ReadingTimer"

export interface BookProgressPanelProps {
  itemId: string
  pagesRead: number
  onPagesReadChange: (pages: number) => void
  initialTotalPages: number
  readingTime: number
  sessionMinutes: number
  onSessionMinutesChange: (updater: number | ((prev: number) => number)) => void
  sessionNotes: string
  onSessionNotesChange: (notes: string) => void
  status: MediaStatus
  onStatusChange: (status: MediaStatus) => void
  onCommit: (updates: Partial<MediaItem>) => void | Promise<void>
}

export function BookProgressPanel({
  itemId,
  pagesRead,
  onPagesReadChange,
  initialTotalPages,
  readingTime,
  sessionMinutes,
  onSessionMinutesChange,
  sessionNotes,
  onSessionNotesChange,
  status,
  onStatusChange,
  onCommit,
}: BookProgressPanelProps) {
  const [totalPages, setTotalPages] = useState<number>(initialTotalPages)

  const handleAddPages = async (newPages: number, newTotal: number) => {
    let newStatus = status
    if (newTotal > 0 && newPages >= newTotal) {
      newStatus = "read"
      onStatusChange("read")
    }
    await onCommit({
      pages_read: newPages,
      total_pages: newTotal > 0 ? newTotal : null,
      status: newStatus,
    })
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <span className="text-foreground text-xs font-medium">Pages Read</span>
        <span className="text-muted font-mono text-xs">
          {pagesRead} / {totalPages || "?"}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3.5">
        <div>
          <label className="text-muted mb-1 block text-xs font-medium">Current page</label>
          <input
            type="number"
            min="0"
            value={pagesRead}
            onChange={(e) => onPagesReadChange(Number(e.target.value))}
            onBlur={(e) => handleAddPages(Number(e.target.value), totalPages)}
            className="bg-surface border-border hover:border-primary/50 focus:border-primary focus:ring-primary/35 text-foreground placeholder:text-muted h-[38px] w-full rounded-xl border px-3.5 font-mono text-[13px] transition-all focus:ring-2 focus:outline-none"
          />
        </div>
        <div>
          <label className="text-muted mb-1 block text-xs font-medium">Total pages</label>
          <input
            type="number"
            min="0"
            value={totalPages}
            onChange={(e) => setTotalPages(Number(e.target.value))}
            onBlur={(e) => handleAddPages(pagesRead, Number(e.target.value))}
            className="bg-surface border-border hover:border-primary/50 focus:border-primary focus:ring-primary/35 text-foreground placeholder:text-muted h-[38px] w-full rounded-xl border px-3.5 font-mono text-[13px] transition-all focus:ring-2 focus:outline-none"
          />
        </div>
      </div>

      <div className="border-border border-t pt-4">
        <ReadingTimer
          itemId={itemId}
          onStop={(mins) => onSessionMinutesChange((prev) => prev + mins)}
        />
        <label className="text-muted mt-3 mb-1 block text-xs font-medium">
          Or add session duration (minutes)
        </label>
        <div className="flex items-center gap-2">
          <input
            type="number"
            min="0"
            placeholder="+ Add minutes"
            value={sessionMinutes || ""}
            onChange={(e) => onSessionMinutesChange(Number(e.target.value))}
            className="bg-surface border-border hover:border-primary/50 focus:border-primary focus:ring-primary/35 text-foreground placeholder:text-muted h-[38px] flex-1 rounded-xl border px-3.5 font-mono text-[13px] transition-all focus:ring-2 focus:outline-none"
          />
          <span className="text-muted font-mono text-xs whitespace-nowrap">
            Total: {readingTime + sessionMinutes}m
          </span>
        </div>

        <label className="text-muted mt-3 mb-1 block text-xs font-medium">Session notes</label>
        <textarea
          rows={2}
          placeholder="Write a quick note for this reading session..."
          value={sessionNotes}
          onChange={(e) => onSessionNotesChange(e.target.value)}
          className="bg-surface border-border hover:border-primary/50 focus:border-primary focus:ring-primary/35 text-foreground placeholder:text-muted w-full resize-none rounded-xl border px-3.5 py-2 text-[13px] transition-all focus:ring-2 focus:outline-none"
        />
      </div>
    </div>
  )
}
