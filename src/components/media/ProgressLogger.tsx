/**
 * @module
 *
 * Progress tracking panel shown in the "Log Progress" tab of the media detail page.
 * All fields auto-save on blur or change (except the review textarea which requires
 * explicit "Save Notes" because the user may type for a while before wanting to save).
 *
 * Supported tracking per media type:
 *  - Movies: status, rating, runtime, review, tags, dates.
 *  - Series: status, rating, episode guide with per-episode watched toggles, review, tags, dates.
 *  - Books: status, rating, pages read, reading timer, session notes, review, tags, dates.
 *  - Recipes: status, rating, review, tags.
 */
"use client"

import { useState, useEffect } from "react"
import dynamic from "next/dynamic"
import type { MediaItem, MediaStatus, SeasonData } from "@/lib/supabase/database.types"
import { getAllVaultTagsAction, updateMediaProgress } from "@/lib/actions/mediaActions"
import { STATUS_LABELS } from "@/lib/constants"
import { toast } from "sonner"
import { FormControl, Select, MenuItem, Autocomplete, TextField } from "@mui/material"
import { DatePicker } from "@mui/x-date-pickers/DatePicker"
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider"
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs"
import StarIcon from "@mui/icons-material/Star"
import dayjs from "dayjs"

const SeriesEpisodeTracker = dynamic(
  () => import("./SeriesEpisodeTracker").then((m) => m.SeriesEpisodeTracker),
  { ssr: false }
)

const BookProgressPanel = dynamic(
  () => import("./BookProgressPanel").then((m) => m.BookProgressPanel),
  { ssr: false }
)

export interface ProgressLoggerProps {
  item: MediaItem
  status?: MediaStatus
  onStatusChange?: (status: MediaStatus) => void
}

const DEFAULT_SUGGESTED_TAGS = [
  "Favorites", "Must Watch", "Must Read", "Cozy", "Sci-Fi", "Documentary", "Quick Read", "Classics",
]

export function ProgressLogger({
  item,
  status: controlledStatus,
  onStatusChange,
}: ProgressLoggerProps) {
  const [isSavingNotes, setIsSavingNotes] = useState(false)
  const [localStatus, setLocalStatus] = useState<MediaStatus>(item.status)
  const status = controlledStatus ?? localStatus

  const updateStatus = (newStatus: MediaStatus) => {
    setLocalStatus(newStatus)
    onStatusChange?.(newStatus)
  }

  // Local state for edits
  const [rating, setRating] = useState<number>(item.user_rating || 0)
  const [review, setReview] = useState<string>(item.user_notes || "")
  const [tags, setTags] = useState<string[]>(item.tags || [])
  const [availableTags, setAvailableTags] = useState<string[]>(DEFAULT_SUGGESTED_TAGS)

  useEffect(() => {
    getAllVaultTagsAction()
      .then((existingTags) => {
        if (existingTags.length > 0) {
          const merged = Array.from(new Set([...existingTags, ...DEFAULT_SUGGESTED_TAGS]))
          setAvailableTags(merged)
        }
      })
      .catch(() => {})
  }, [])

  // Progress state
  const [pagesRead, setPagesRead] = useState<number>(item.pages_read || 0)
  const [readingTime, setReadingTime] = useState<number>(item.reading_time_minutes || 0)
  const [sessionMinutes, setSessionMinutes] = useState<number>(0)
  const [runtimeMinutes, setRuntimeMinutes] = useState<number>(item.runtime_minutes || 0)

  // Journal State
  const [startDate, setStartDate] = useState<string>(
    item.start_date ? item.start_date.substring(0, 10) : ""
  )
  const [endDate, setEndDate] = useState<string>(
    item.date_completed ? item.date_completed.substring(0, 10) : ""
  )
  const [sessionNotes, setSessionNotes] = useState<string>("")

  /**
   * Boolean flag indicating whether there are unsaved local edits to the review, session notes, or timer.
   */
  const hasUnsavedNotes =
    review !== (item.user_notes || "") || sessionNotes.trim() !== "" || sessionMinutes > 0

  // --- Auto-Save Helpers ---
  async function commitUpdate(updates: Partial<MediaItem>) {
    try {
      await updateMediaProgress(item.id, updates, item.type)
    } catch (error) {
      console.error("Failed to auto-save:", error)
      toast.error("Failed to auto-save progress.")
    }
  }

  // --- Manual Save for Text Notes ---
  async function handleSaveNotes() {
    setIsSavingNotes(true)
    try {
      let newReadingSessions = item.reading_sessions || []
      if (item.type === "book" && (sessionMinutes > 0 || sessionNotes.trim() !== "")) {
        const pagesDelta = Math.max(0, pagesRead - (item.pages_read || 0))
        newReadingSessions = [
          ...newReadingSessions,
          {
            id: crypto.randomUUID(),
            date: new Date().toISOString(),
            minutes: sessionMinutes,
            pages_read: pagesDelta,
            notes: sessionNotes.trim(),
          },
        ]
      }

      await updateMediaProgress(
        item.id,
        {
          user_notes: review.trim() === "" ? null : review.trim(),
          reading_time_minutes: readingTime + sessionMinutes,
          reading_sessions: newReadingSessions.length > 0 ? newReadingSessions : null,
        },
        item.type
      )

      if (sessionMinutes > 0) setReadingTime((prev) => prev + sessionMinutes)
      setSessionMinutes(0)
      setSessionNotes("")
      toast.success("Notes saved successfully!")
    } catch {
      toast.error("Failed to save notes. Please try again.")
    } finally {
      setIsSavingNotes(false)
    }
  }

  /**
   * Renders an interactive 5-star rating component for the media item.
   */
  const renderStars = () => (
    <div className="flex items-center gap-1">
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          onClick={() => {
            setRating(star)
            commitUpdate({ user_rating: star })
          }}
          className={`flex h-7 w-7 cursor-pointer items-center justify-center border-0 shadow-none transition-colors outline-none ${
            rating >= star ? "text-primary" : "text-muted/30 hover:text-primary/70"
          }`}
          aria-label={`Rate ${star} stars`}
        >
          <StarIcon sx={{ fontSize: 20 }} />
        </button>
      ))}
      {rating > 0 && (
        <button
          type="button"
          onClick={() => {
            setRating(0)
            commitUpdate({ user_rating: null })
          }}
          className="text-muted hover:text-foreground ml-2 cursor-pointer border-0 text-[11px] shadow-none outline-none"
        >
          Clear
        </button>
      )}
    </div>
  )

  return (
    <div className="flex w-full flex-col gap-5">
      {/* Global: Status & Rating */}
      <div className="grid grid-cols-2 gap-3.5">
        <div>
          <label className="text-muted mb-1 block text-xs font-medium">Status</label>
          <FormControl size="small" fullWidth>
            <Select
              value={status}
              onChange={(e) => {
                const val = e.target.value as MediaStatus
                updateStatus(val)
                commitUpdate({ status: val })
              }}
              sx={{
                height: 38,
                backgroundColor: "var(--color-surface)",
                border: "1px solid var(--color-border)",
                borderRadius: "0.75rem",
                color: "var(--color-foreground)",
                transition: "all 0.15s ease",
                "&:hover": { borderColor: "var(--color-primary)" },
                "&.Mui-focused": {
                  borderColor: "var(--color-primary)",
                  boxShadow: "0 0 0 2px rgba(180, 112, 255, 0.35)",
                },
                "& fieldset": { display: "none" },
                "& .MuiSelect-select": {
                  paddingLeft: "14px",
                  paddingRight: "32px",
                  fontSize: "0.8125rem",
                  color: "var(--color-foreground)",
                },
                "& .MuiSelect-icon": { color: "var(--color-primary)", right: 8 },
              }}
            >
              {Object.entries(STATUS_LABELS)
                .filter(([val]) => {
                  if (item.type === "book")
                    return ["read", "reading", "want_to_read", "dropped", "on_hold"].includes(val)
                  return ["watched", "watching", "want_to_watch", "dropped", "on_hold"].includes(
                    val
                  )
                })
                .map(([val, label]) => (
                  <MenuItem key={val} value={val}>
                    {label}
                  </MenuItem>
                ))}
            </Select>
          </FormControl>
        </div>
        <div>
          <label className="text-muted mb-1 block text-xs font-medium">Rating</label>
          <div className="pt-1.5">{renderStars()}</div>
        </div>
      </div>

      {/* Global: Tags */}
      <div>
        <label className="text-muted mb-1 block text-xs font-medium">Collections / Tags</label>
        <Autocomplete
          multiple
          freeSolo
          disableClearable
          options={availableTags}
          value={tags}
          onChange={(_, newValue) => {
            setTags(newValue as string[])
            commitUpdate({ tags: newValue as string[] })
          }}
          renderInput={(params) => (
            <TextField
              {...params}
              placeholder={tags.length === 0 ? "Add tags (type or choose)..." : ""}
              variant="outlined"
              size="small"
              sx={{
                "& .MuiInputBase-root": {
                  minHeight: 38,
                  backgroundColor: "var(--color-surface)",
                  border: "1px solid var(--color-border)",
                  borderRadius: "0.75rem",
                  padding: "4px 10px !important",
                  transition: "all 0.15s ease",
                  "&:hover": {
                    borderColor: "var(--color-primary)",
                  },
                  "&.Mui-focused": {
                    borderColor: "var(--color-primary)",
                    boxShadow: "0 0 0 2px rgba(180, 112, 255, 0.35)",
                  },
                  "& fieldset": {
                    display: "none",
                  },
                },
                "& .MuiInputBase-input": {
                  border: "none !important",
                  outline: "none !important",
                  boxShadow: "none !important",
                  fontSize: "0.8125rem",
                  color: "var(--color-foreground)",
                  padding: "2px 4px !important",
                },
                "& .MuiChip-root": {
                  backgroundColor: "rgba(180, 112, 255, 0.15)",
                  color: "var(--color-primary)",
                  borderColor: "rgba(180, 112, 255, 0.3)",
                  borderWidth: 1,
                  borderStyle: "solid",
                  fontWeight: 500,
                  fontSize: "0.75rem",
                  height: 24,
                  "& .MuiChip-deleteIcon": {
                    color: "var(--color-primary)",
                    "&:hover": {
                      color: "var(--color-primary-hover, #d8b4fe)",
                    },
                  },
                },
              }}
            />
          )}
        />
      </div>

      {/* Global: Dates */}
      <LocalizationProvider dateAdapter={AdapterDayjs}>
        <div className="grid grid-cols-2 gap-3.5">
          <div>
            <label className="text-muted mb-1 block text-xs font-medium">Start date</label>
            <DatePicker
              value={startDate && dayjs(startDate).isValid() ? dayjs(startDate) : null}
              onChange={(newValue) => {
                const val = newValue && newValue.isValid() ? newValue.format("YYYY-MM-DD") : ""
                setStartDate(val)
                commitUpdate({ start_date: val ? new Date(val).toISOString() : null })
              }}
              slotProps={{ textField: { size: "small", fullWidth: true } }}
            />
          </div>
          <div>
            <label className="text-muted mb-1 block text-xs font-medium">End date</label>
            <DatePicker
              value={endDate && dayjs(endDate).isValid() ? dayjs(endDate) : null}
              onChange={(newValue) => {
                const val = newValue && newValue.isValid() ? newValue.format("YYYY-MM-DD") : ""
                setEndDate(val)
                commitUpdate({ date_completed: val ? new Date(val).toISOString() : null })
              }}
              slotProps={{ textField: { size: "small", fullWidth: true } }}
            />
          </div>
        </div>
      </LocalizationProvider>

      {/* Type-Specific Logging */}
      {item.type === "book" && (
        <BookProgressPanel
          itemId={item.id}
          pagesRead={pagesRead}
          onPagesReadChange={setPagesRead}
          initialTotalPages={item.total_pages || 0}
          readingTime={readingTime}
          sessionMinutes={sessionMinutes}
          onSessionMinutesChange={setSessionMinutes}
          sessionNotes={sessionNotes}
          onSessionNotesChange={setSessionNotes}
          status={status}
          onStatusChange={updateStatus}
          onCommit={commitUpdate}
        />
      )}

      {item.type === "series" && (
        <SeriesEpisodeTracker
          initialSeasonProgress={(item.season_progress as Record<string, SeasonData>) || {}}
          initialEpisodesSeen={item.episodes_seen || 0}
          initialEpisodeCount={item.episode_count || 0}
          status={status}
          onStatusChange={updateStatus}
          onCommit={commitUpdate}
        />
      )}

      {(item.type === "movie" || item.type === "series") && (
        <div className="border-border space-y-4 border-t pt-4">
          <div>
            <label className="text-muted mb-1 block text-xs font-medium">
              {item.type === "movie" ? "Runtime (minutes)" : "Avg. episode runtime (minutes)"}
            </label>
            <input
              type="number"
              min="0"
              value={runtimeMinutes}
              onChange={(e) => setRuntimeMinutes(Number(e.target.value))}
              onBlur={(e) => commitUpdate({ runtime_minutes: Number(e.target.value) })}
              className="bg-surface border-border hover:border-primary/50 focus:border-primary focus:ring-primary/35 text-foreground placeholder:text-muted h-[38px] w-full rounded-xl border px-3.5 font-mono text-[13px] transition-all focus:ring-2 focus:outline-none"
            />
          </div>
        </div>
      )}

      {/* Global: Review Textbox */}
      <div>
        <label className="text-muted mb-1 block text-xs font-medium">Review / Notes</label>
        <textarea
          rows={4}
          value={review}
          onChange={(e) => setReview(e.target.value)}
          placeholder="Write thoughts here..."
          className="bg-surface border-border hover:border-primary/50 focus:border-primary focus:ring-primary/35 text-foreground placeholder:text-muted w-full resize-none rounded-xl border px-3.5 py-2.5 text-[13px] transition-all focus:ring-2 focus:outline-none"
        />
      </div>

      {/* Conditional Footer Button for Notes */}
      {hasUnsavedNotes && (
        <div className="border-border animate-fade-in flex justify-end gap-3 border-t pt-3">
          <button
            type="button"
            onClick={handleSaveNotes}
            disabled={isSavingNotes}
            className="bg-primary hover:bg-primary-hover text-primary-fg shadow-primary/30 w-full cursor-pointer rounded-xl px-5 py-2.5 text-xs font-semibold shadow-md transition-colors disabled:opacity-50 sm:w-auto"
          >
            {isSavingNotes ? "Saving..." : "Save Notes"}
          </button>
        </div>
      )}
    </div>
  )
}
