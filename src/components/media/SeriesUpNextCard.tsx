/**
 * TV series hero progress card (`SeriesUpNextCard`) with one-tap "Up Next"
 * episode completion and shared series progress helpers.
 * The full Episode Guide accordion is code-split in `./SeriesEpisodeTracker`.
 *
 * @packageDocumentation
 */
"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import type { MediaItem, MediaStatus, SeasonData } from "@/lib/supabase/database.types"
import {
  computeSeriesProgress,
  formatEpisodeCountdown,
  getUpcomingEpisodeDate,
  isEpisodeAired,
} from "@/lib/utils/formatters"
import { updateMediaProgress } from "@/lib/actions/mediaActions"
import PlayArrowIcon from "@mui/icons-material/PlayArrow"

export interface SeriesProgressProps {
  /** Series record being tracked. */
  item: MediaItem
  /** Current watch status synchronized with the parent detail view. */
  status: MediaStatus
  /** Notifies the parent when episode completion auto-transitions status. */
  onStatusChange: (status: MediaStatus) => void
}

export const formatAirDate = (iso: string) => {
  const datePart = iso.slice(0, 10)
  const parsed = new Date(`${datePart}T12:00:00`)
  if (Number.isNaN(parsed.getTime())) return datePart
  const sameYear = parsed.getFullYear() === new Date().getFullYear()
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  })
}

export function findNextUnwatched(
  seasonProgress: Record<string, SeasonData>,
  tmdbStatus?: string | null
) {
  const today = new Date().toISOString().slice(0, 10)
  const treatNullAsUnaired =
    tmdbStatus === "Returning Series" || tmdbStatus === "In Production" || tmdbStatus === "Planned"
  const regularSeasons = Object.keys(seasonProgress)
    .filter((s) => s !== "0")
    .sort((a, b) => Number(a) - Number(b))

  for (const sNum of regularSeasons) {
    const episodes = seasonProgress[sNum]?.episodes
    if (!episodes) continue
    const sorted = Object.entries(episodes).sort(([a], [b]) => Number(a) - Number(b))
    for (const [epNum, ep] of sorted) {
      if (!ep.watched && isEpisodeAired(ep.air_date, today, treatNullAsUnaired)) {
        return { seasonNumber: sNum, epNum, ep }
      }
    }
  }
  return null
}

/**
 * Interactive hero card for TV series: progress bar, episode/season counts,
 * and a one-tap "Up Next" bar to mark the next aired episode watched right from the hero.
 */
export function SeriesUpNextCard({ item, status, onStatusChange }: SeriesProgressProps) {
  const router = useRouter()
  const [seasonProgress, setSeasonProgress] = useState<Record<string, SeasonData>>(
    (item.season_progress as Record<string, SeasonData>) || {}
  )
  const [episodesSeen, setEpisodesSeen] = useState(item.episodes_seen || 0)
  const [isUpdating, setIsUpdating] = useState(false)

  const [prevItem, setPrevItem] = useState(item)
  if (item !== prevItem) {
    setPrevItem(item)
    setSeasonProgress((item.season_progress as Record<string, SeasonData>) || {})
    setEpisodesSeen(item.episodes_seen || 0)
  }

  const totalEpisodes =
    item.episode_count ||
    Object.values(seasonProgress).reduce(
      (acc, curr) => acc + Object.keys(curr.episodes || {}).length,
      0
    )
  const pct =
    totalEpisodes > 0 ? Math.min(100, Math.round((episodesSeen / totalEpisodes) * 100)) : null
  const episodesLeft = totalEpisodes > 0 ? Math.max(0, totalEpisodes - episodesSeen) : null
  const upNext = findNextUnwatched(seasonProgress, item.tmdb_status)
  const upcomingAirDate = getUpcomingEpisodeDate({
    next_episode_air_date: item.next_episode_air_date,
    season_progress: seasonProgress,
  })
  const countdownLabel = formatEpisodeCountdown(upcomingAirDate)

  const handleMarkUpNext = async () => {
    if (!upNext || isUpdating) return
    setIsUpdating(true)
    try {
      const { seasonNumber, epNum } = upNext
      const sData = seasonProgress[seasonNumber]
      const updatedEpisodes = {
        ...sData.episodes,
        [epNum]: { ...sData.episodes[epNum], watched: true },
      }
      const nextProgress: Record<string, SeasonData> = {
        ...seasonProgress,
        [seasonNumber]: {
          ...sData,
          watched: Object.values(updatedEpisodes).filter((e) => e.watched).length,
          episodes: updatedEpisodes,
        },
      }
      const { episodesSeen: nextSeen, status: nextStatus } = computeSeriesProgress(
        nextProgress,
        status,
        totalEpisodes,
        item.tmdb_status
      )
      setSeasonProgress(nextProgress)
      setEpisodesSeen(nextSeen)
      if (nextStatus !== status) onStatusChange(nextStatus)

      await updateMediaProgress(
        item.id,
        { season_progress: nextProgress, episodes_seen: nextSeen, status: nextStatus },
        "series"
      )
      toast.success(`Marked S${seasonNumber.padStart(2, "0")}E${epNum.padStart(2, "0")} watched!`)
      router.refresh()
    } catch {
      toast.error("Failed to update episode.")
    } finally {
      setIsUpdating(false)
    }
  }

  return (
    <div className="border-border bg-surface shadow-card overflow-hidden rounded-2xl border">
      {/* Top Progress Zone */}
      <div className="space-y-3.5 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <span className="text-muted text-[11px] font-semibold tracking-wider uppercase">
              Series Progress
            </span>
            <span className="font-handwriting text-accent text-base leading-none select-none">
              watch tracker
            </span>
          </div>

          <div className="text-muted flex flex-wrap items-center gap-2 font-mono text-[11px]">
            {item.season_count && item.season_count > 0 ? (
              <span>
                {item.season_count} {item.season_count === 1 ? "season" : "seasons"}
              </span>
            ) : null}
            {upNext && countdownLabel && (
              <span className="bg-primary/10 text-primary border-primary/20 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold">
                {countdownLabel}
              </span>
            )}
          </div>
        </div>

        {/* Focal Metric Readout */}
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <div className="flex items-baseline gap-3">
            <span className="font-display text-primary text-3xl leading-none font-bold tracking-tight tabular-nums sm:text-4xl">
              {pct !== null ? `${pct}%` : `${episodesSeen}`}
            </span>
            <span className="text-muted font-mono text-xs">
              <span className="text-foreground font-semibold tabular-nums">{episodesSeen}</span>
              {totalEpisodes > 0 ? ` / ${totalEpisodes} episodes` : " episodes"}
            </span>
          </div>

          {episodesLeft !== null && episodesLeft > 0 ? (
            <span className="text-muted font-mono text-[11px]">{episodesLeft} episodes left</span>
          ) : pct === 100 ? (
            <span className="text-primary font-handwriting text-lg leading-none select-none">
              all caught up
            </span>
          ) : null}
        </div>

        {/* Tactile Gradient Progress Bar */}
        {pct !== null && (
          <div className="bg-surface-elevated border-border/80 h-2.5 w-full overflow-hidden rounded-full border">
            <div
              className="from-primary to-accent h-full rounded-full bg-linear-to-r transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
        )}
      </div>

      {/* Bottom Tonal Dock: Up Next or Next Scheduled Episode */}
      {upNext && (
        <div className="border-border-subtle bg-surface-elevated/40 flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 sm:px-5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <span className="bg-primary/12 text-primary border-primary/25 shrink-0 rounded-lg border px-2 py-1 font-mono text-[11px] font-bold">
              S{upNext.seasonNumber.padStart(2, "0")}E{upNext.epNum.padStart(2, "0")}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-foreground truncate text-xs font-semibold sm:text-[13px]">
                {upNext.ep.title}
              </p>
              {upNext.ep.runtime_minutes && (
                <p className="text-muted font-mono text-[10px]">
                  Up next · {upNext.ep.runtime_minutes}m
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleMarkUpNext}
            disabled={isUpdating}
            className="bg-primary hover:bg-primary-hover text-primary-fg inline-flex h-8.5 shrink-0 cursor-pointer items-center gap-1 rounded-xl px-3.5 text-xs font-semibold shadow-xs transition-all active:scale-95 disabled:opacity-50"
          >
            <PlayArrowIcon sx={{ fontSize: 15 }} />
            <span>{isUpdating ? "Saving..." : "Mark Watched"}</span>
          </button>
        </div>
      )}

      {!upNext && countdownLabel && upcomingAirDate && (
        <div className="border-border-subtle bg-surface-elevated/40 flex items-center justify-between gap-2 border-t px-4 py-3 text-xs sm:px-5">
          <div className="flex items-center gap-2">
            <span className="bg-primary/12 text-primary border-primary/25 rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold">
              {countdownLabel}
            </span>
            <span className="text-muted text-xs">Next episode</span>
          </div>
          <span className="text-foreground font-mono text-xs font-medium">
            {formatAirDate(upcomingAirDate)}
          </span>
        </div>
      )}
    </div>
  )
}
