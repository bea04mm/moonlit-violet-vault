/**
 * Dedicated Episode Guide accordion (`SeriesEpisodeTracker`) with season progress bars,
 * Hide Watched toggle, full-card episode toggles, formatted air dates, and full descriptions.
 * The hero progress card is code-split in `./SeriesUpNextCard`.
 *
 * @packageDocumentation
 */
"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import type { MediaItem, SeasonData, EpisodeData } from "@/lib/supabase/database.types"
import { computeSeriesProgress } from "@/lib/utils/formatters"
import { updateMediaProgress } from "@/lib/actions/mediaActions"
import { VaultTooltip } from "@/components/ui/VaultTooltip"
import {
  findNextUnwatched,
  formatAirDate,
  type SeriesProgressProps,
} from "./SeriesUpNextCard"
import CheckIcon from "@mui/icons-material/Check"
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown"
import TvIcon from "@mui/icons-material/Tv"

/**
 * Full Episode Guide accordion for the dedicated Episodes tab.
 */
export function SeriesEpisodeTracker({ item, status, onStatusChange }: SeriesProgressProps) {
  const router = useRouter()
  const [seasonProgress, setSeasonProgress] = useState<Record<string, SeasonData>>(
    (item.season_progress as Record<string, SeasonData>) || {}
  )
  const [episodesSeen, setEpisodesSeen] = useState(item.episodes_seen || 0)
  const [episodeCount, setEpisodeCount] = useState(item.episode_count || 0)
  const [hideWatched, setHideWatched] = useState(false)
  const [expandedSeason, setExpandedSeason] = useState<string | null>(() => {
    const sp = (item.season_progress as Record<string, SeasonData>) || {}
    const next = findNextUnwatched(sp, item.tmdb_status)
    if (next) return next.seasonNumber
    const first = Object.keys(sp).sort((a, b) => Number(a) - Number(b))[0]
    return first ?? null
  })

  const [prevItem, setPrevItem] = useState(item)
  if (item !== prevItem) {
    setPrevItem(item)
    setSeasonProgress((item.season_progress as Record<string, SeasonData>) || {})
    setEpisodesSeen(item.episodes_seen || 0)
    setEpisodeCount(item.episode_count || 0)
  }

  const commit = async (updates: Partial<MediaItem>) => {
    try {
      await updateMediaProgress(item.id, updates, "series")
      router.refresh()
    } catch {
      toast.error("Failed to save episode progress.")
    }
  }

  const commitSeasonProgress = (updatedProgress: Record<string, SeasonData>) => {
    setSeasonProgress(updatedProgress)
    const { episodesSeen: newEpisodesSeen, status: newStatus } = computeSeriesProgress(
      updatedProgress,
      status,
      episodeCount,
      item.tmdb_status
    )
    setEpisodesSeen(newEpisodesSeen)
    if (newStatus !== status) onStatusChange(newStatus)
    commit({
      season_progress: updatedProgress,
      episodes_seen: newEpisodesSeen,
      status: newStatus,
    })
  }

  const toggleEpisode = (seasonNumber: string, epNum: string) => {
    const sData = seasonProgress[seasonNumber]
    if (!sData?.episodes?.[epNum]) return
    const updatedEpisodes = {
      ...sData.episodes,
      [epNum]: { ...sData.episodes[epNum], watched: !sData.episodes[epNum].watched },
    }
    commitSeasonProgress({
      ...seasonProgress,
      [seasonNumber]: {
        ...sData,
        watched: Object.values(updatedEpisodes).filter((e) => e.watched).length,
        episodes: updatedEpisodes,
      },
    })
  }

  const toggleAllEpisodes = (seasonNumber: string, markWatched: boolean) => {
    const sData = seasonProgress[seasonNumber]
    if (!sData?.episodes) return
    const updatedEpisodes = Object.fromEntries(
      Object.entries(sData.episodes).map(([k, ep]) => [k, { ...ep, watched: markWatched }])
    )
    commitSeasonProgress({
      ...seasonProgress,
      [seasonNumber]: {
        ...sData,
        watched: markWatched ? Object.keys(updatedEpisodes).length : 0,
        episodes: updatedEpisodes,
      },
    })
  }

  const markAllRegularSeasonsWatched = () => {
    const updated: Record<string, SeasonData> = { ...seasonProgress }
    for (const [sNum, sData] of Object.entries(seasonProgress)) {
      if (sNum === "0") continue
      const episodes = sData.episodes
        ? Object.fromEntries(
            Object.entries(sData.episodes).map(([k, ep]) => [k, { ...ep, watched: true }])
          )
        : sData.episodes
      const watched = episodes ? Object.keys(episodes).length : sData.total
      updated[sNum] = { ...sData, watched, episodes }
    }
    commitSeasonProgress(updated)
  }

  if (Object.keys(seasonProgress).length === 0) {
    return (
      <div className="border-border bg-surface/90 space-y-4 rounded-2xl border p-4 shadow-xs">
        <div className="flex items-center justify-between">
          <div className="flex items-baseline gap-2">
            <span className="text-foreground inline-flex items-center gap-1.5 text-xs font-semibold">
              <TvIcon sx={{ fontSize: 16 }} className="text-primary shrink-0" />
              Episodes Watched
            </span>
            <span className="font-handwriting text-accent text-base leading-none select-none">
              season log
            </span>
          </div>
          <span className="text-muted font-mono text-xs">
            {episodesSeen} / {episodeCount || "?"}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3.5">
          <div>
            <label className="text-muted mb-1 block text-xs font-medium">Watched</label>
            <input
              type="number"
              min="0"
              value={episodesSeen}
              onChange={(e) => setEpisodesSeen(Math.max(0, Number(e.target.value)))}
              onBlur={(e) => commit({ episodes_seen: Math.max(0, Number(e.target.value)) })}
              className="bg-surface-elevated border-border hover:border-primary/50 focus:border-primary focus:ring-primary/35 text-foreground h-[38px] w-full rounded-xl border px-3.5 font-mono text-[13px] transition-all focus:ring-2 focus:outline-none"
            />
          </div>
          <div>
            <label className="text-muted mb-1 block text-xs font-medium">Total episodes</label>
            <input
              type="number"
              min="0"
              value={episodeCount}
              onChange={(e) => setEpisodeCount(Math.max(0, Number(e.target.value)))}
              onBlur={(e) => commit({ episode_count: Math.max(0, Number(e.target.value)) })}
              className="bg-surface-elevated border-border hover:border-primary/50 focus:border-primary focus:ring-primary/35 text-foreground h-[38px] w-full rounded-xl border px-3.5 font-mono text-[13px] transition-all focus:ring-2 focus:outline-none"
            />
          </div>
        </div>
      </div>
    )
  }

  const today = new Date().toISOString().slice(0, 10)
  const sortedSeasons = Object.entries(seasonProgress).sort(([a], [b]) => {
    if (a === "0") return 1
    if (b === "0") return -1
    return Number(a) - Number(b)
  })

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <span className="text-foreground inline-flex items-center gap-1.5 text-xs font-semibold">
            <TvIcon sx={{ fontSize: 16 }} className="text-primary shrink-0" />
            Episode Guide
          </span>
          <span className="font-handwriting text-accent text-base leading-none select-none">
            season log
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setHideWatched((v) => !v)}
            className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              hideWatched
                ? "bg-primary/15 text-primary border-primary/35"
                : "bg-surface border-border text-muted hover:text-foreground hover:border-primary/40"
            }`}
          >
            {hideWatched ? "Showing Unwatched" : "Hide Watched"}
          </button>

          {sortedSeasons.some(
            ([sNum, sData]) =>
              sNum !== "0" &&
              sData.episodes &&
              Object.values(sData.episodes).some((ep) => !ep.watched)
          ) && (
            <button
              type="button"
              onClick={markAllRegularSeasonsWatched}
              className="bg-surface border-border text-muted hover:text-primary hover:border-primary/40 cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors"
            >
              Mark Regular Seasons
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-3">
        {sortedSeasons.map(([seasonNumber, data]) => {
          const isExpanded = expandedSeason === seasonNumber
          const allEpisodes = Object.entries(data.episodes || {}).sort(
            ([a], [b]) => Number(a) - Number(b)
          )
          const hasDetailedEpisodes = allEpisodes.length > 0
          const totalInSeason = allEpisodes.length
          const watchedInSeason = allEpisodes.filter(([, ep]) => ep.watched).length
          const allSeasonWatched = totalInSeason > 0 && watchedInSeason === totalInSeason
          const seasonPct = totalInSeason > 0 ? Math.round((watchedInSeason / totalInSeason) * 100) : 0
          const visibleEpisodes = hideWatched
            ? allEpisodes.filter(([, ep]) => !ep.watched)
            : allEpisodes

          return (
            <div
              key={seasonNumber}
              className="bg-surface/90 border-border flex flex-col overflow-hidden rounded-2xl border shadow-xs"
            >
              <div
                className="hover:bg-surface-elevated/60 flex cursor-pointer items-center justify-between gap-3 px-4 py-3.5 transition-colors"
                onClick={() => setExpandedSeason(isExpanded ? null : seasonNumber)}
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-foreground text-sm font-semibold">
                      {seasonNumber === "0" ? "Specials" : `Season ${seasonNumber}`}
                    </span>
                    {hasDetailedEpisodes && (
                      <VaultTooltip
                        label={
                          allSeasonWatched
                            ? "Unmark all episodes in this season"
                            : "Mark all episodes in this season as watched"
                        }
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            toggleAllEpisodes(seasonNumber, !allSeasonWatched)
                          }}
                          className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-semibold transition-all ${
                            allSeasonWatched
                              ? "bg-primary text-primary-fg border-primary shadow-xs"
                              : "bg-surface-elevated text-muted hover:text-primary hover:border-primary border-border"
                          }`}
                        >
                          {allSeasonWatched ? (
                            <>
                              <CheckIcon sx={{ fontSize: 11 }} />
                              <span>Completed</span>
                            </>
                          ) : (
                            "Select All"
                          )}
                        </button>
                      </VaultTooltip>
                    )}
                  </div>
                  {totalInSeason > 0 && (
                    <div className="bg-surface-elevated border-border h-1.5 w-full max-w-52 overflow-hidden rounded-full border">
                      <div
                        className="bg-primary h-full rounded-full transition-all duration-300"
                        style={{ width: `${seasonPct}%` }}
                      />
                    </div>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-2.5">
                  <span className="text-muted bg-surface-elevated border-border rounded-lg border px-2 py-0.5 font-mono text-[11px]">
                    {watchedInSeason} / {totalInSeason}
                  </span>
                  <KeyboardArrowDownIcon
                    sx={{ fontSize: 18 }}
                    className={`text-muted transition-transform ${isExpanded ? "" : "-rotate-90"}`}
                  />
                </div>
              </div>

              {isExpanded && hasDetailedEpisodes && (
                <div className="border-border divide-border flex flex-col divide-y border-t">
                  {visibleEpisodes.length === 0 ? (
                    <div className="text-muted p-4 text-center text-xs">
                      All episodes in this season are watched!
                    </div>
                  ) : (
                    visibleEpisodes.map(([epNum, ep]: [string, EpisodeData]) => {
                      const isUpcoming = Boolean(ep.air_date && ep.air_date > today)
                      return (
                        <button
                          key={epNum}
                          type="button"
                          role="checkbox"
                          aria-checked={ep.watched}
                          onClick={() => toggleEpisode(seasonNumber, epNum)}
                          className={`hover:bg-surface-elevated/70 group flex w-full cursor-pointer items-start gap-3 p-3.5 text-left transition-colors focus:outline-none ${
                            ep.watched ? "bg-primary/[0.03]" : ""
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                              ep.watched
                                ? "bg-primary border-primary text-primary-fg shadow-xs"
                                : "bg-surface-elevated border-border group-hover:border-primary/60 group-hover:bg-primary/10"
                            }`}
                          >
                            {ep.watched && <CheckIcon sx={{ fontSize: 13 }} />}
                          </span>

                          <div
                            className={`min-w-0 flex-1 space-y-1 ${ep.watched ? "opacity-65" : ""}`}
                          >
                            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                              <h4
                                className={`text-xs leading-snug font-semibold sm:text-[13px] ${
                                  ep.watched ? "text-muted line-through" : "text-foreground"
                                }`}
                              >
                                <span className="text-primary mr-1.5 font-mono text-[11px] font-bold">
                                  E{epNum.padStart(2, "0")}
                                </span>
                                {ep.title}
                              </h4>
                              <div className="flex shrink-0 items-center gap-1.5">
                                {isUpcoming && (
                                  <span className="bg-primary/12 text-primary border-primary/25 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold">
                                    Upcoming
                                  </span>
                                )}
                                {(ep.runtime_minutes || ep.air_date) && (
                                  <span className="text-muted font-mono text-[11px]">
                                    {[
                                      ep.runtime_minutes ? `${ep.runtime_minutes}m` : null,
                                      ep.air_date ? formatAirDate(ep.air_date) : null,
                                    ]
                                      .filter(Boolean)
                                      .join(" · ")}
                                  </span>
                                )}
                              </div>
                            </div>
                            {ep.overview && (
                              <p className="text-muted text-xs leading-relaxed">{ep.overview}</p>
                            )}
                          </div>
                        </button>
                      )
                    })
                  )}
                </div>
              )}
              {isExpanded && !hasDetailedEpisodes && (
                <div className="text-muted p-4 text-center text-xs">
                  Detailed episode data is not available for this season.
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
