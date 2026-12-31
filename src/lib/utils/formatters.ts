/**
 * Shared formatting utilities — pure functions, no side effects.
 *
 * @packageDocumentation
 */
import type { MediaItem, MediaStatus, SeasonData } from "@/lib/supabase/database.types"

/**
 * Formats a user rating (0–5) as a display string without unnecessary trailing zeros.
 * e.g. 5.0 → "5 / 5", 4.5 → "4.5 / 5"
 */
export function formatRating(rating: number | null): string {
  if (rating === null || rating === undefined) return "Not rated"
  const num = Number(rating)
  const normalized = num > 5 ? num / 2 : num
  const formatted = normalized % 1 === 0 ? normalized.toString() : normalized.toFixed(1)
  return `${formatted} / 5`
}

/**
 * Returns a fallback cover placeholder URL when cover_url is null.
 */
export function getCoverPlaceholder(title: string): string {
  /**
   * The URL-encoded representation of the title used for placeholder image generation.
   */
  const encoded = encodeURIComponent(title)
  return `https://placehold.co/300x450/1e1833/c89aff?text=${encoded}&font=raleway`
}

/**
 * Optimizes a cover image URL for the target display size:
 * - `"thumb"`: small list/focus thumbnails (TMDB w185, OpenLibrary -M, Google Books zoom=1)
 * - `"card"`: poster shelf cards (TMDB w342, OpenLibrary -M)
 * - `"detail"` (default): full-resolution detail hero (TMDB w500, OpenLibrary -L, Google Books zoom=2)
 */
export function getOptimizedCoverUrl(
  url: string | null | undefined,
  size: "thumb" | "card" | "detail" = "detail"
): string | null {
  if (!url) return null
  let optimized = url.replace("http://", "https://").replace("&edge=curl", "")
  if (optimized.includes("image.tmdb.org/t/p/")) {
    const tmdbWidth = size === "thumb" ? "w185" : size === "card" ? "w342" : null
    if (tmdbWidth) {
      optimized = optimized.replace(/\/t\/p\/(w\d+|original)\//, `/t/p/${tmdbWidth}/`)
    }
  } else if (optimized.includes("books.google.com")) {
    optimized = optimized.replace(/zoom=[125]/, size === "thumb" ? "zoom=1" : "zoom=2")
  } else if (optimized.includes("covers.openlibrary.org")) {
    optimized = optimized.replace(/-[SML]\.jpg$/, size === "detail" ? "-L.jpg" : "-M.jpg")
  }
  return optimized
}

/**
 * Cleans and converts raw HTML descriptions (e.g. from Google Books) into clean Markdown.
 */
export function formatSynopsis(text: string | null | undefined): string {
  if (!text) return ""
  return text
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?(b|strong)>/gi, "**")
    .replace(/<\/?(i|em)>/gi, "*")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<p>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

const ONGOING_TMDB_STATUSES = new Set(["Returning Series", "In Production", "Planned"])

/**
 * Returns true if an episode has already aired on or before `today` (`YYYY-MM-DD`).
 * When `treatNullAsUnaired` is true (e.g. ongoing/returning shows on TMDB), episodes
 * with no announced air date yet (`air_date: null`) are treated as unaired (TBA).
 */
export function isEpisodeAired(
  airDate: string | null | undefined,
  today: string,
  treatNullAsUnaired = false
): boolean {
  if (!airDate) return !treatNullAsUnaired
  return airDate.slice(0, 10) <= today
}

/**
 * Computes total watched episodes and resolved series status from `season_progress`,
 * marking a series `"watched"` once all aired regular episodes (excluding Specials `"0"`) are watched.
 */
export function computeSeriesProgress(
  seasonProgress: Record<string, SeasonData>,
  currentStatus: MediaStatus,
  episodeCount?: number | null,
  tmdbStatus?: string | null
): { episodesSeen: number; status: MediaStatus } {
  const today = new Date().toISOString().slice(0, 10)
  const treatNullAsUnaired = Boolean(tmdbStatus && ONGOING_TMDB_STATUSES.has(tmdbStatus))
  let episodesSeen = 0
  let airedSeen = 0
  let airedTotal = 0

  for (const [sNum, sData] of Object.entries(seasonProgress)) {
    episodesSeen += sData.watched
    if (sNum === "0" || !sData.episodes) continue
    for (const ep of Object.values(sData.episodes)) {
      if (isEpisodeAired(ep.air_date, today, treatNullAsUnaired)) {
        airedTotal++
        if (ep.watched) airedSeen++
      }
    }
  }

  let status: MediaStatus = currentStatus
  if (airedTotal > 0) {
    status = airedSeen >= airedTotal ? "watched" : episodesSeen > 0 ? "watching" : "want_to_watch"
  } else if (episodeCount && episodesSeen >= episodeCount) {
    status = "watched"
  } else if (episodesSeen > 0) {
    status = "watching"
  } else {
    status = "want_to_watch"
  }

  return { episodesSeen, status }
}

/**
 * Returns true if a series has at least one aired regular episode (excluding Specials "0")
 * that hasn't been marked watched yet.
 */
export function hasAiredUnwatchedEpisode(
  item: Pick<
    MediaItem,
    "type" | "season_progress" | "episode_count" | "episodes_seen" | "tmdb_status"
  >
): boolean {
  if (item.type !== "series") return false
  const today = new Date().toISOString().slice(0, 10)
  const treatNullAsUnaired = Boolean(
    item.tmdb_status && ONGOING_TMDB_STATUSES.has(item.tmdb_status)
  )
  if (item.season_progress && Object.keys(item.season_progress).length > 0) {
    return Object.entries(item.season_progress).some(
      ([sNum, sData]) =>
        sNum !== "0" &&
        sData.episodes &&
        Object.values(sData.episodes).some(
          (ep) => !ep.watched && isEpisodeAired(ep.air_date, today, treatNullAsUnaired)
        )
    )
  }
  return Boolean(item.episode_count) && item.episodes_seen < (item.episode_count ?? 0)
}

/**
 * Returns true if a series has at least one unwatched regular episode that hasn't
 * aired yet (`air_date > today`, future `next_episode_air_date`, or TBA on an ongoing series).
 */
export function hasUnairedEpisode(
  item: Pick<MediaItem, "type" | "tmdb_status" | "next_episode_air_date" | "season_progress">
): boolean {
  if (item.type !== "series") return false
  const today = new Date().toISOString().slice(0, 10)
  if (item.next_episode_air_date && item.next_episode_air_date.slice(0, 10) > today) {
    return true
  }
  const treatNullAsUnaired = Boolean(
    item.tmdb_status && ONGOING_TMDB_STATUSES.has(item.tmdb_status)
  )
  if (item.season_progress) {
    return Object.entries(item.season_progress).some(
      ([sNum, sData]) =>
        sNum !== "0" &&
        sData.episodes &&
        Object.values(sData.episodes).some(
          (ep) => !ep.watched && !isEpisodeAired(ep.air_date, today, treatNullAsUnaired)
        )
    )
  }
  return false
}

/**
 * Returns true when an active or caught-up series (`watching` or `watched`) has no
 * aired unwatched episodes left and is waiting for unaired/upcoming episodes or a returning season.
 */
export function isSeriesWaiting(
  item: Pick<
    MediaItem,
    | "type"
    | "status"
    | "tmdb_status"
    | "next_episode_air_date"
    | "season_progress"
    | "episode_count"
    | "episodes_seen"
  >
): boolean {
  if (item.type !== "series") return false
  if (item.status !== "watching" && item.status !== "watched") return false
  if (hasAiredUnwatchedEpisode(item)) return false
  return (
    (item.tmdb_status ? ONGOING_TMDB_STATUSES.has(item.tmdb_status) : false) ||
    hasUnairedEpisode(item)
  )
}

/**
 * Returns the effective last-modified timestamp (ms) for sorting, factoring in
 * newly aired unwatched episodes so shows with fresh episodes today rise to the top.
 */
export function getLastModifiedTime(
  item: Pick<MediaItem, "type" | "updated_at" | "date_added" | "season_progress">
): number {
  let latest = new Date(item.updated_at || item.date_added).getTime()
  if (item.type === "series" && item.season_progress) {
    const today = new Date().toISOString().slice(0, 10)
    for (const [sNum, sData] of Object.entries(item.season_progress)) {
      if (sNum === "0" || !sData.episodes) continue
      for (const ep of Object.values(sData.episodes)) {
        if (!ep.watched && ep.air_date && ep.air_date <= today) {
          const t = new Date(ep.air_date).getTime()
          if (t > latest) latest = t
        }
      }
    }
  }
  return latest
}

/**
 * Splits a comma-separated author or director string into trimmed, deduplicated names
 * while preserving trailing suffixes such as "Jr." or "III".
 */
export function parseCreators(value: string | null | undefined): string[] {
  if (!value) return []
  const trimmed = value.trim()
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      return [new URL(trimmed).hostname.replace(/^www\./, "")]
    } catch {
      return [trimmed]
    }
  }
  const seen = new Set<string>()
  const result: string[] = []
  for (const part of trimmed.split(/,\s*(?!(?:Jr|Sr|II|III|IV|V|Ph\.?D)\.?(?:\s*,|\s*$))/i)) {
    const name = part.trim()
    const key = name.toLowerCase()
    if (name && !seen.has(key)) {
      seen.add(key)
      result.push(name)
    }
  }
  return result
}

/**
 * Finds the earliest upcoming episode air date (`YYYY-MM-DD` >= today) for a series,
 * checking `next_episode_air_date` first and falling back to `season_progress`.
 */
export function getUpcomingEpisodeDate(
  item: Pick<MediaItem, "next_episode_air_date" | "season_progress">
): string | null {
  const now = new Date()
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}`

  if (item.next_episode_air_date && item.next_episode_air_date >= today) {
    return item.next_episode_air_date
  }

  let earliest: string | null = null
  if (item.season_progress) {
    for (const [sNum, sData] of Object.entries(item.season_progress)) {
      if (sNum === "0" || !sData.episodes) continue
      for (const ep of Object.values(sData.episodes)) {
        if (!ep.watched && ep.air_date && ep.air_date >= today) {
          if (!earliest || ep.air_date < earliest) earliest = ep.air_date
        }
      }
    }
  }
  return earliest
}

/**
 * Formats an upcoming `YYYY-MM-DD` air date into a concise countdown label
 * (`"Airs today"`, `"Airs tomorrow"`, `"Airs in 5d"`, or `"Airs Oct 14"`).
 */
export function formatEpisodeCountdown(airDate: string | null | undefined): string | null {
  if (!airDate) return null
  const target = new Date(`${airDate.slice(0, 10)}T12:00:00`)
  if (Number.isNaN(target.getTime())) return null

  const now = new Date()
  const todayNoon = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0)
  const diffDays = Math.round((target.getTime() - todayNoon.getTime()) / 86_400_000)
  if (diffDays < 0) return null
  if (diffDays === 0) return "Airs today"
  if (diffDays === 1) return "Airs tomorrow"
  if (diffDays <= 30) return `Airs in ${diffDays}d`
  return `Airs ${target.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`
}
