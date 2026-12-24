/**
 * @module
 *
 * App-like tracking & review panel shown in the "Details & Review" (books) or
 * "Log Progress" (movies/series) tab of the media detail page.
 *
 * Grouped into clean surface cards:
 *  - Status pills & interactive 5-star rating (auto-save on tap)
 *  - Dates with quick "Today" shortcuts & collections/tags chips (auto-save)
 *  - Series episode tracker / movie runtime (when applicable)
 *  - Personal Review card with keyboard save (`Ctrl/Cmd + Enter`) and discard
 */
"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import type { MediaItem, MediaStatus } from "@/lib/supabase/database.types"
import { updateMediaProgress } from "@/lib/actions/mediaActions"
import { STATUS_LABELS, STATUS_COLORS } from "@/lib/constants"
import { toast } from "sonner"
import StarIcon from "@mui/icons-material/Star"
import CloseIcon from "@mui/icons-material/Close"
import AddIcon from "@mui/icons-material/Add"
import RateReviewIcon from "@mui/icons-material/RateReview"
import CalendarTodayIcon from "@mui/icons-material/CalendarToday"
import FlagIcon from "@mui/icons-material/Flag"
import LocalOfferIcon from "@mui/icons-material/LocalOffer"
import AccessTimeIcon from "@mui/icons-material/AccessTime"
import { DatePicker } from "@mui/x-date-pickers/DatePicker"
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider"
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs"
import dayjs from "dayjs"

export interface ProgressLoggerProps {
  item: MediaItem
  status?: MediaStatus
  onStatusChange?: (status: MediaStatus) => void
}

const SECTION_HEADING_CLASS = "text-foreground inline-flex items-center gap-1.5 text-xs font-semibold"

const BOOK_SUGGESTED_TAGS = [
  "Cozy",
  "Fantasy",
  "Sci-Fi",
  "Mystery",
  "Thriller",
  "Quick Read",
  "Classics",
  "Non-Fiction",
]

const WATCH_SUGGESTED_TAGS = [
  "Cozy",
  "Fantasy",
  "Sci-Fi",
  "Mystery",
  "Thriller",
  "Comfort Watch",
  "Classics",
  "Documentary",
]

const RECIPE_SUGGESTED_TAGS = [
  "Quick Meal",
  "Comfort Food",
  "Healthy",
  "Baking",
  "Dessert",
  "Vegetarian",
  "Meal Prep",
  "Dinner",
]

const RATING_LABELS = ["", "Not for me", "Okay", "Good", "Great", "Loved it"]

const BOOK_STATUSES: MediaStatus[] = ["want_to_read", "reading", "read", "dropped"]
const WATCH_STATUSES: MediaStatus[] = ["want_to_watch", "watching", "watched"]
const RECIPE_STATUSES: MediaStatus[] = ["want_to_cook", "cooked"]

const todayDateString = () => {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

const formatDaysBetween = (start: string, end: string) => {
  if (!start || !end) return null
  const diff = Math.round((new Date(end).getTime() - new Date(start).getTime()) / 86400000)
  if (diff < 0) return null
  if (diff === 0) return "Finished same day"
  return diff === 1 ? "Finished in 1 day" : `Finished in ${diff} days`
}

export function ProgressLogger({
  item,
  status: controlledStatus,
  onStatusChange,
}: ProgressLoggerProps) {
  const router = useRouter()
  const [isSavingNotes, setIsSavingNotes] = useState(false)
  const [localStatus, setLocalStatus] = useState<MediaStatus>(item.status)
  const status = controlledStatus ?? localStatus

  const [rating, setRating] = useState<number>(item.user_rating || 0)
  const [hoverRating, setHoverRating] = useState<number>(0)
  const [review, setReview] = useState<string>(item.user_notes || "")
  const [savedReview, setSavedReview] = useState<string>(item.user_notes || "")
  const defaultTags =
    item.type === "book"
      ? BOOK_SUGGESTED_TAGS
      : item.type === "recipe"
        ? RECIPE_SUGGESTED_TAGS
        : WATCH_SUGGESTED_TAGS
  const initialGenres = item.genres ?? []
  const [tags, setTags] = useState<string[]>(() => {
    const seen = new Set<string>()
    const merged: string[] = []
    for (const raw of [...initialGenres, ...(item.tags ?? [])]) {
      const clean = raw?.trim()
      if (!clean) continue
      const key = clean.toLowerCase()
      if (!seen.has(key)) {
        seen.add(key)
        merged.push(clean)
      }
    }
    return merged
  })
  const [tagInput, setTagInput] = useState("")
  const [runtimeMinutes, setRuntimeMinutes] = useState<number>(item.runtime_minutes || 0)

  const [startDate, setStartDate] = useState<string>(
    item.start_date ? item.start_date.substring(0, 10) : ""
  )
  const [endDate, setEndDate] = useState<string>(
    item.date_completed ? item.date_completed.substring(0, 10) : ""
  )

  const hasUnsavedNotes = review !== savedReview
  const statusOptions =
    item.type === "book"
      ? BOOK_STATUSES
      : item.type === "recipe"
        ? RECIPE_STATUSES
        : WATCH_STATUSES
  const durationBadge = formatDaysBetween(startDate, endDate)
  const activeRating = hoverRating || rating

  async function commitUpdate(updates: Partial<MediaItem>): Promise<boolean> {
    try {
      await updateMediaProgress(item.id, updates, item.type)
      router.refresh()
      return true
    } catch (error) {
      console.error("Failed to auto-save:", error)
      toast.error("Failed to save changes.")
      return false
    }
  }

  const updateStatus = (newStatus: MediaStatus) => {
    setLocalStatus(newStatus)
    onStatusChange?.(newStatus)
    if ((newStatus === "reading" || newStatus === "watching") && !startDate) {
      setStartDate(todayDateString())
    }
    if (
      (newStatus === "read" || newStatus === "watched" || newStatus === "cooked") &&
      !endDate
    ) {
      setEndDate(todayDateString())
    }
  }

  const handleDateChange = (field: "start_date" | "date_completed", val: string) => {
    if (field === "start_date") setStartDate(val)
    else setEndDate(val)
    commitUpdate({ [field]: val ? new Date(`${val}T12:00:00`).toISOString() : null })
  }

  const commitCombinedTags = (next: string[]) => {
    setTags(next)
    const genreKeySet = new Set(initialGenres.map((g) => g.trim().toLowerCase()))
    const nextGenres = next.filter((t) => genreKeySet.has(t.toLowerCase()))
    const nextTags = next.filter((t) => !genreKeySet.has(t.toLowerCase()))
    commitUpdate({ genres: nextGenres, tags: nextTags })
  }

  const handleAddTag = (raw: string) => {
    const clean = raw.trim()
    if (!clean || tags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setTagInput("")
      return
    }
    setTagInput("")
    commitCombinedTags([...tags, clean])
  }

  const handleRemoveTag = (tagToRemove: string) => {
    commitCombinedTags(tags.filter((t) => t !== tagToRemove))
  }

  async function handleSaveNotes() {
    setIsSavingNotes(true)
    try {
      const trimmed = review.trim()
      await updateMediaProgress(item.id, { user_notes: trimmed === "" ? null : trimmed }, item.type)
      setReview(trimmed)
      setSavedReview(trimmed)
      toast.success("Review saved!")
      router.refresh()
    } catch {
      toast.error("Failed to save review. Please try again.")
    } finally {
      setIsSavingNotes(false)
    }
  }

  const trimmedTagQuery = tagInput.trim().toLowerCase()
  const suggestedTags = defaultTags.filter(
    (t) =>
      !tags.some((active) => active.toLowerCase() === t.toLowerCase()) &&
      (!trimmedTagQuery || t.toLowerCase().includes(trimmedTagQuery))
  )

  return (
    <div className="flex w-full flex-col gap-4">
      {/* Card 1: Status & Rating */}
      <div className="border-border bg-surface/90 space-y-4 rounded-2xl border p-4 shadow-xs">
        <div>
          <div className="mb-2 flex items-baseline gap-2">
            <span className={SECTION_HEADING_CLASS}>
              <FlagIcon sx={{ fontSize: 16 }} className="text-primary shrink-0" />
              Status
            </span>
            <span className="font-handwriting text-accent text-base leading-none select-none">
              progress
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {statusOptions.map((val) => {
              const isSelected = status === val
              return (
                <button
                  key={val}
                  type="button"
                  onClick={() => {
                    if (isSelected) return
                    updateStatus(val)
                    commitUpdate({ status: val })
                  }}
                  className={`cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all active:scale-95 ${isSelected
                    ? `${STATUS_COLORS[val]} shadow-xs`
                    : "bg-surface-elevated border-border text-muted hover:text-foreground hover:border-primary/40"
                    }`}
                >
                  {STATUS_LABELS[val]}
                </button>
              )
            })}
          </div>
        </div>

        <div className="border-border flex flex-wrap items-center justify-between gap-2 border-t pt-3.5">
          <div>
            <div className="mb-1 flex items-baseline gap-2">
              <span className={SECTION_HEADING_CLASS}>
                <StarIcon sx={{ fontSize: 16 }} className="text-primary shrink-0" />
                Rating
              </span>
              <span className="font-handwriting text-accent text-base leading-none select-none">
                score
              </span>
            </div>
            <div
              className="flex items-center gap-0.5"
              onMouseLeave={() => setHoverRating(0)}
            >
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onMouseEnter={() => setHoverRating(star)}
                  onClick={() => {
                    setRating(star)
                    commitUpdate({ user_rating: star })
                  }}
                  className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg transition-transform active:scale-90 ${activeRating >= star ? "text-primary scale-105" : "text-muted/30 hover:text-primary/60"
                    }`}
                  aria-label={`Rate ${star} stars`}
                >
                  <StarIcon sx={{ fontSize: 22 }} />
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {activeRating > 0 ? (
              <div className="text-right">
                <span className="text-foreground font-mono text-sm font-bold">
                  {activeRating} / 5
                </span>
                <span className="text-primary block text-[11px] font-medium">
                  {RATING_LABELS[activeRating]}
                </span>
              </div>
            ) : (
              <span className="text-muted text-xs">Not rated yet</span>
            )}
            {rating > 0 && (
              <button
                type="button"
                onClick={() => {
                  setRating(0)
                  commitUpdate({ user_rating: null })
                }}
                className="text-muted hover:text-foreground hover:bg-surface-elevated cursor-pointer rounded-lg px-2 py-1 text-[11px] transition-colors"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Card 2: Dates & Collections */}
      <div className="border-border bg-surface/90 space-y-4 rounded-2xl border p-4 shadow-xs">
        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <span className={SECTION_HEADING_CLASS}>
                <CalendarTodayIcon sx={{ fontSize: 16 }} className="text-primary shrink-0" />
                {item.type === "book"
                  ? "Reading Dates"
                  : item.type === "recipe"
                    ? "Cooking Dates"
                    : "Watch Dates"}
              </span>
              <span className="font-handwriting text-accent text-base leading-none select-none">
                timeline
              </span>
            </div>
            {durationBadge && (
              <span className="bg-primary/10 text-primary border-primary/25 rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium">
                {durationBadge}
              </span>
            )}
          </div>

          <LocalizationProvider dateAdapter={AdapterDayjs}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 flex h-5 items-center justify-between">
                  <label className="text-muted text-[11px] font-medium">Started</label>
                  {startDate ? (
                    <button
                      type="button"
                      onClick={() => handleDateChange("start_date", "")}
                      className="text-muted hover:text-foreground cursor-pointer rounded-md px-1.5 py-0.5 text-[11px] transition-colors"
                    >
                      Clear
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleDateChange("start_date", todayDateString())}
                      className="text-primary hover:bg-primary/10 cursor-pointer rounded-md px-1.5 py-0.5 text-[11px] font-medium transition-colors"
                    >
                      Today
                    </button>
                  )}
                </div>
                <DatePicker
                  value={startDate && dayjs(startDate).isValid() ? dayjs(startDate) : null}
                  onChange={(newValue) => {
                    const val = newValue && newValue.isValid() ? newValue.format("YYYY-MM-DD") : ""
                    handleDateChange("start_date", val)
                  }}
                  slotProps={{ textField: { size: "small", fullWidth: true } }}
                />
              </div>

              <div>
                <div className="mb-1.5 flex h-5 items-center justify-between">
                  <label className="text-muted text-[11px] font-medium">Finished</label>
                  {endDate ? (
                    <button
                      type="button"
                      onClick={() => handleDateChange("date_completed", "")}
                      className="text-muted hover:text-foreground cursor-pointer rounded-md px-1.5 py-0.5 text-[11px] transition-colors"
                    >
                      Clear
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleDateChange("date_completed", todayDateString())}
                      className="text-primary hover:bg-primary/10 cursor-pointer rounded-md px-1.5 py-0.5 text-[11px] font-medium transition-colors"
                    >
                      Today
                    </button>
                  )}
                </div>
                <DatePicker
                  value={endDate && dayjs(endDate).isValid() ? dayjs(endDate) : null}
                  onChange={(newValue) => {
                    const val = newValue && newValue.isValid() ? newValue.format("YYYY-MM-DD") : ""
                    handleDateChange("date_completed", val)
                  }}
                  slotProps={{ textField: { size: "small", fullWidth: true } }}
                />
              </div>
            </div>
          </LocalizationProvider>
        </div>

        {/* Collections / Tags */}
        <div className="border-border space-y-2.5 border-t pt-3.5">
          <div className="flex items-baseline gap-2">
            <span className={SECTION_HEADING_CLASS}>
              <LocalOfferIcon sx={{ fontSize: 16 }} className="text-primary shrink-0" />
              Collections &amp; Tags
            </span>
            <span className="font-handwriting text-accent text-base leading-none select-none">
              shelves
            </span>
          </div>

          {tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {tags.map((tag) => (
                <span
                  key={tag}
                  className="bg-primary/15 text-primary border-primary/30 inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium"
                >
                  {tag}
                  <button
                    type="button"
                    onClick={() => handleRemoveTag(tag)}
                    className="hover:text-foreground cursor-pointer rounded-full p-0.5 transition-colors"
                    aria-label={`Remove ${tag}`}
                  >
                    <CloseIcon sx={{ fontSize: 12 }} />
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="flex gap-2">
            <input
              type="text"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault()
                  handleAddTag(tagInput)
                }
              }}
              placeholder="Add custom tag..."
              className="bg-surface-elevated border-border hover:border-primary/50 focus:border-primary focus:ring-primary/35 text-foreground placeholder:text-muted h-[36px] flex-1 rounded-xl border px-3 text-xs transition-all focus:ring-2 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => handleAddTag(tagInput)}
              disabled={!tagInput.trim()}
              className="bg-surface-elevated border-border hover:border-primary/50 hover:text-primary text-foreground inline-flex cursor-pointer items-center gap-1 rounded-xl border px-3 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40"
            >
              <AddIcon sx={{ fontSize: 15 }} />
              Add
            </button>
          </div>

          {suggestedTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-muted text-[11px]">Quick add:</span>
              {suggestedTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => handleAddTag(tag)}
                  className="bg-surface-elevated/70 border-border hover:border-primary/40 hover:text-primary text-muted cursor-pointer rounded-lg border px-2 py-0.5 text-[11px] transition-colors"
                >
                  + {tag}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Movie/Series Runtime */}
      {(item.type === "movie" || item.type === "series") && (
        <div className="border-border bg-surface/90 rounded-2xl border p-4 shadow-xs">
          <div className="mb-1.5 flex items-baseline gap-2">
            <label className={SECTION_HEADING_CLASS}>
              <AccessTimeIcon sx={{ fontSize: 16 }} className="text-primary shrink-0" />
              {item.type === "movie" ? "Runtime (minutes)" : "Avg. episode runtime (minutes)"}
            </label>
            <span className="font-handwriting text-accent text-base leading-none select-none">
              duration
            </span>
          </div>
          <input
            type="number"
            min="0"
            value={runtimeMinutes}
            onChange={(e) => setRuntimeMinutes(Math.max(0, Number(e.target.value)))}
            onBlur={(e) => commitUpdate({ runtime_minutes: Math.max(0, Number(e.target.value)) })}
            className="bg-surface-elevated border-border hover:border-primary/50 focus:border-primary focus:ring-primary/35 text-foreground h-[38px] w-full rounded-xl border px-3.5 font-mono text-[13px] transition-all focus:ring-2 focus:outline-none"
          />
        </div>
      )}

      {/* Card 3: Personal Review */}
      <div className="border-border bg-surface/90 space-y-3 rounded-2xl border p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <span className={SECTION_HEADING_CLASS}>
              <RateReviewIcon sx={{ fontSize: 16 }} className="text-primary shrink-0" />
              Personal Review
            </span>
            <span className="font-handwriting text-accent text-base leading-none select-none">
              thoughts
            </span>
          </div>
          {hasUnsavedNotes ? (
            <span className="text-primary text-[11px] font-medium">Unsaved changes</span>
          ) : savedReview ? (
            <span className="text-muted text-[11px]">Saved</span>
          ) : null}
        </div>

        <textarea
          rows={5}
          value={review}
          onChange={(e) => setReview(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && hasUnsavedNotes && !isSavingNotes) {
              e.preventDefault()
              handleSaveNotes()
            }
          }}
          placeholder="Memorable moments, themes, favorite quotes, quick thoughts..."
          className="bg-surface-elevated border-border hover:border-primary/50 focus:border-primary focus:ring-primary/35 text-foreground placeholder:text-muted w-full resize-y rounded-xl border px-3.5 py-2.5 text-sm leading-relaxed transition-all focus:ring-2 focus:outline-none"
        />

        {hasUnsavedNotes && (
          <div className="animate-fade-in flex items-center justify-between gap-2 pt-1">
            <span className="text-muted hidden text-[11px] sm:inline">
              Press <kbd className="bg-surface-elevated border-border rounded border px-1 py-0.5 font-mono text-[10px]">Ctrl+Enter</kbd> to save
            </span>
            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                onClick={() => setReview(savedReview)}
                disabled={isSavingNotes}
                className="text-muted hover:text-foreground cursor-pointer rounded-xl px-3 py-2 text-xs font-medium transition-colors"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={handleSaveNotes}
                disabled={isSavingNotes}
                className="bg-primary hover:bg-primary-hover text-primary-fg shadow-primary/25 cursor-pointer rounded-xl px-4 py-2 text-xs font-semibold shadow-sm transition-colors disabled:opacity-50"
              >
                {isSavingNotes ? "Saving..." : "Save Review"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
