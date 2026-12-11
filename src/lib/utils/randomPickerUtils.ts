/**
 * Pure backlog filtering, length classification, random selection, and persisted
 * preference helpers used by `RandomPicker`.
 *
 * @packageDocumentation
 */
import type { MediaItem } from "@/lib/supabase/database.types"

export type PickableType = "movie" | "series" | "book"
export type FilterType = "all" | PickableType
export type LengthFilter = "any" | "short" | "medium" | "long"

export interface DeviceMotionEventWithPermission {
  requestPermission?: () => Promise<"granted" | "denied">
}

const PREFS_STORAGE_KEY = "vault-random-picker-prefs"

export const SHAKE_DELTA_THRESHOLD = 24
export const SHAKE_COOLDOWN_MS = 1200

export const FILTER_OPTIONS: Array<{ id: FilterType; label: string }> = [
  { id: "all", label: "All" },
  { id: "movie", label: "Movies" },
  { id: "series", label: "Series" },
  { id: "book", label: "Books" },
]

export const LENGTH_OPTIONS: Array<{ id: LengthFilter; label: string }> = [
  { id: "any", label: "Any length" },
  { id: "short", label: "Short" },
  { id: "medium", label: "Medium" },
  { id: "long", label: "Long" },
]

export const ROUTE_PATH: Record<PickableType, string> = {
  movie: "movies",
  series: "series",
  book: "books",
}

export function isEligibleBacklogItem(
  item: MediaItem
): item is MediaItem & { type: PickableType } {
  if (item.type === "movie" || item.type === "series") return item.status === "want_to_watch"
  if (item.type === "book") return item.status === "want_to_read"
  return false
}

export function matchesLength(item: MediaItem, length: LengthFilter): boolean {
  if (length === "any") return true
  if (item.type === "movie") {
    const mins = item.runtime_minutes
    if (!mins) return false
    if (length === "short") return mins <= 100
    if (length === "medium") return mins > 100 && mins <= 140
    return mins > 140
  }
  if (item.type === "series") {
    const eps = item.episode_count
    if (eps) {
      if (length === "short") return eps <= 12
      if (length === "medium") return eps > 12 && eps <= 40
      return eps > 40
    }
    const seasons = item.season_count
    if (!seasons) return false
    if (length === "short") return seasons === 1
    if (length === "medium") return seasons >= 2 && seasons <= 3
    return seasons >= 4
  }
  if (item.type === "book") {
    const pages = item.total_pages
    if (!pages) return false
    if (length === "short") return pages <= 250
    if (length === "medium") return pages > 250 && pages <= 450
    return pages > 450
  }
  return false
}

export function filterPool(
  items: MediaItem[],
  type: FilterType,
  length: LengthFilter
): MediaItem[] {
  return items.filter(
    (item) => (type === "all" || item.type === type) && matchesLength(item, length)
  )
}

export function getTypeCounts(backlog: MediaItem[], lengthFilter: LengthFilter) {
  return {
    all: filterPool(backlog, "all", lengthFilter).length,
    movie: filterPool(backlog, "movie", lengthFilter).length,
    series: filterPool(backlog, "series", lengthFilter).length,
    book: filterPool(backlog, "book", lengthFilter).length,
  }
}

export function getLengthCounts(backlog: MediaItem[], filter: FilterType) {
  return {
    any: filterPool(backlog, filter, "any").length,
    short: filterPool(backlog, filter, "short").length,
    medium: filterPool(backlog, filter, "medium").length,
    long: filterPool(backlog, filter, "long").length,
  }
}

export function getDefaultFilter(pathname: string): FilterType {
  if (pathname.startsWith("/movies")) return "movie"
  if (pathname.startsWith("/series")) return "series"
  if (pathname.startsWith("/books")) return "book"
  return "all"
}

export function readSavedPrefs(pathname: string): { type: FilterType; length: LengthFilter } {
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(PREFS_STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as { type?: FilterType; length?: LengthFilter }
        return {
          type:
            parsed.type && ["all", "movie", "series", "book"].includes(parsed.type)
              ? parsed.type
              : getDefaultFilter(pathname),
          length:
            parsed.length && ["any", "short", "medium", "long"].includes(parsed.length)
              ? parsed.length
              : "any",
        }
      }
    } catch {
      // ignore invalid storage
    }
  }
  return { type: getDefaultFilter(pathname), length: "any" }
}

export function savePrefs(type: FilterType, length: LengthFilter) {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify({ type, length }))
  } catch {
    // ignore storage errors
  }
}

export function pickRandomItem(pool: MediaItem[], excludeId?: string): MediaItem | null {
  if (pool.length === 0) return null
  const candidates =
    pool.length > 1 && excludeId ? pool.filter((item) => item.id !== excludeId) : pool
  return candidates[Math.floor(Math.random() * candidates.length)] ?? null
}

export function formatItemMeta(item: MediaItem): string {
  const parts: string[] = []
  if (item.release_year) parts.push(String(item.release_year))
  if (item.type === "movie" && item.runtime_minutes) {
    parts.push(`${Math.floor(item.runtime_minutes / 60)}h ${item.runtime_minutes % 60}m`)
  } else if (item.type === "series" && item.season_count) {
    parts.push(`${item.season_count} ${item.season_count === 1 ? "season" : "seasons"}`)
  } else if (item.type === "book" && item.total_pages) {
    parts.push(`${item.total_pages} pages`)
  }
  const creator = item.type === "book" ? item.author : item.director
  if (creator) parts.push(creator)
  return parts.join(" · ")
}
