/**
 * Lazy-loaded TV series episode guide and season accordion for `ProgressLogger`,
 * with per-season progress bars, full-card episode watched toggles, full episode
 * overviews, and regular-season bulk watched actions.
 *
 * @packageDocumentation
 */
"use client"

import { useState } from "react"
import type { MediaItem, MediaStatus, SeasonData, EpisodeData } from "@/lib/supabase/database.types"
import { computeSeriesProgress } from "@/lib/utils/formatters"
import { VaultTooltip } from "@/components/ui/VaultTooltip"
import CheckIcon from "@mui/icons-material/Check"
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown"
import TvIcon from "@mui/icons-material/Tv"

export interface SeriesEpisodeTrackerProps {
  initialSeasonProgress: Record<string, SeasonData>
  initialEpisodesSeen: number
  initialEpisodeCount: number
  status: MediaStatus
  onStatusChange: (status: MediaStatus) => void
  onCommit: (updates: Partial<MediaItem>) => unknown
}

export function SeriesEpisodeTracker({
  initialSeasonProgress,
  initialEpisodesSeen,
  initialEpisodeCount,
  status,
  onStatusChange,
  onCommit,
}: SeriesEpisodeTrackerProps) {
  const [seasonProgress, setSeasonProgress] =
    useState<Record<string, SeasonData>>(initialSeasonProgress)
  const [episodesSeen, setEpisodesSeen] = useState<number>(initialEpisodesSeen)
  const [episodeCount, setEpisodeCount] = useState<number>(initialEpisodeCount)
  const [expandedSeason, setExpandedSeason] = useState<string | null>(null)

  const commitSeasonProgress = (newSeasonProgress: Record<string, SeasonData>) => {
    setSeasonProgress(newSeasonProgress)

    const { episodesSeen: finalEpisodesSeen, status: newStatus } = computeSeriesProgress(
      newSeasonProgress,
      status,
      initialEpisodeCount
    )
    if (newStatus !== status) {
      onStatusChange(newStatus)
    }

    setEpisodesSeen(finalEpisodesSeen)
    onCommit({
      season_progress: newSeasonProgress,
      episodes_seen: finalEpisodesSeen,
      status: newStatus,
    })
  }

  const toggleEpisode = (seasonNum: string, epNum: string) => {
    const sData = seasonProgress[seasonNum]
    const epData = sData?.episodes?.[epNum]
    if (!sData || !epData) return

    const newWatchedState = !epData.watched
    commitSeasonProgress({
      ...seasonProgress,
      [seasonNum]: {
        ...sData,
        watched: sData.watched + (newWatchedState ? 1 : -1),
        episodes: {
          ...sData.episodes,
          [epNum]: { ...epData, watched: newWatchedState },
        },
      },
    })
  }

  const toggleAllEpisodes = (seasonNum: string, markWatched: boolean) => {
    const sData = seasonProgress[seasonNum]
    if (!sData || !sData.episodes) return

    const updatedEpisodes: Record<string, EpisodeData> = {}
    let watchedCount = 0

    Object.entries(sData.episodes).forEach(([epNum, ep]) => {
      updatedEpisodes[epNum] = { ...ep, watched: markWatched }
      if (markWatched) watchedCount++
    })

    commitSeasonProgress({
      ...seasonProgress,
      [seasonNum]: {
        ...sData,
        watched: watchedCount,
        episodes: updatedEpisodes,
      },
    })
  }

  const markAllRegularSeasonsWatched = () => {
    const today = new Date().toISOString().slice(0, 10)
    const updated: Record<string, SeasonData> = {}
    for (const [sNum, sData] of Object.entries(seasonProgress)) {
      if (sNum === "0" || !sData.episodes) {
        updated[sNum] = sData
        continue
      }
      const episodes: Record<string, EpisodeData> = {}
      let watched = 0
      for (const [epNum, ep] of Object.entries(sData.episodes)) {
        const isAired = !ep.air_date || ep.air_date <= today
        episodes[epNum] = { ...ep, watched: isAired ? true : ep.watched }
        if (episodes[epNum].watched) watched++
      }
      updated[sNum] = { ...sData, watched, episodes }
    }
    commitSeasonProgress(updated)
  }

  if (Object.keys(seasonProgress).length === 0) {
    return (
      <div className="space-y-4">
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
              onChange={(e) => setEpisodesSeen(Number(e.target.value))}
              onBlur={(e) => onCommit({ episodes_seen: Number(e.target.value) })}
              className="bg-surface border-border hover:border-primary/50 focus:border-primary focus:ring-primary/35 text-foreground placeholder:text-muted h-[38px] w-full rounded-xl border px-3.5 font-mono text-[13px] transition-all focus:ring-2 focus:outline-none"
            />
          </div>
          <div>
            <label className="text-muted mb-1 block text-xs font-medium">Total episodes</label>
            <input
              type="number"
              min="0"
              value={episodeCount}
              onChange={(e) => setEpisodeCount(Number(e.target.value))}
              onBlur={(e) => onCommit({ episode_count: Number(e.target.value) })}
              className="bg-surface border-border hover:border-primary/50 focus:border-primary focus:ring-primary/35 text-foreground placeholder:text-muted h-[38px] w-full rounded-xl border px-3.5 font-mono text-[13px] transition-all focus:ring-2 focus:outline-none"
            />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="border-border mb-2 flex items-center justify-between gap-2 border-b pb-2.5">
        <div className="flex items-baseline gap-2">
          <span className="text-foreground inline-flex items-center gap-1.5 text-xs font-semibold">
            <TvIcon sx={{ fontSize: 16 }} className="text-primary shrink-0" />
            Episode guide
          </span>
          <span className="font-handwriting text-accent text-base leading-none select-none">
            season log
          </span>
        </div>
        <div className="flex items-center gap-2">
          {Object.entries(seasonProgress).some(
            ([sNum, sData]) =>
              sNum !== "0" &&
              sData.episodes &&
              Object.values(sData.episodes).some((ep) => !ep.watched)
          ) && (
            <button
              type="button"
              onClick={markAllRegularSeasonsWatched}
              className="bg-surface-elevated text-muted hover:text-primary hover:border-primary border-border cursor-pointer rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-colors"
            >
              Mark Regular Seasons
            </button>
          )}
          <span className="text-muted font-mono text-xs">
            {Object.values(seasonProgress).reduce(
              (acc, curr) =>
                acc + Object.values(curr.episodes || {}).filter((ep) => ep.watched).length,
              0
            )}{" "}
            /{" "}
            {Object.values(seasonProgress).reduce(
              (acc, curr) => acc + Object.keys(curr.episodes || {}).length,
              0
            )}
          </span>
        </div>
      </div>
      <div className="flex flex-col gap-2.5">
        {Object.entries(seasonProgress).map(([seasonNumber, data]) => {
          const isExpanded = expandedSeason === seasonNumber
          const hasDetailedEpisodes = data.episodes && Object.keys(data.episodes).length > 0
          const totalEpisodesInSeason = Object.keys(data.episodes || {}).length
          const watchedEpisodesInSeason = Object.values(data.episodes || {}).filter(
            (ep) => ep.watched
          ).length
          const allSeasonWatched =
            totalEpisodesInSeason > 0 && watchedEpisodesInSeason === totalEpisodesInSeason

          const seasonPct =
            totalEpisodesInSeason > 0
              ? Math.round((watchedEpisodesInSeason / totalEpisodesInSeason) * 100)
              : 0

          return (
            <div
              key={seasonNumber}
              className="bg-surface-elevated/35 border-border flex flex-col overflow-hidden rounded-xl border"
            >
              <div
                className="hover:bg-surface-elevated/80 flex cursor-pointer items-center justify-between gap-3 px-3.5 py-3 transition-colors"
                onClick={() => setExpandedSeason(isExpanded ? null : seasonNumber)}
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-foreground text-xs font-semibold">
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
                          className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-all ${
                            allSeasonWatched
                              ? "bg-primary text-primary-fg border-primary shadow-xs"
                              : "bg-surface text-muted hover:text-primary hover:border-primary border-border"
                          }`}
                        >
                          {allSeasonWatched ? (
                            <>
                              <CheckIcon sx={{ fontSize: 11 }} />
                              <span>All Watched</span>
                            </>
                          ) : (
                            "Select All"
                          )}
                        </button>
                      </VaultTooltip>
                    )}
                  </div>
                  {totalEpisodesInSeason > 0 && (
                    <div className="bg-surface border-border h-1 w-full max-w-48 overflow-hidden rounded-full border">
                      <div
                        className="bg-primary h-full rounded-full transition-all duration-300"
                        style={{ width: `${seasonPct}%` }}
                      />
                    </div>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-2.5">
                  <span className="text-muted bg-surface border-border rounded-md border px-2 py-0.5 font-mono text-[11px]">
                    {watchedEpisodesInSeason} / {totalEpisodesInSeason}
                  </span>
                  <KeyboardArrowDownIcon
                    sx={{ fontSize: 16 }}
                    className={`text-muted transition-transform ${isExpanded ? "" : "-rotate-90"}`}
                  />
                </div>
              </div>

              {isExpanded && hasDetailedEpisodes && (
                <div className="border-border divide-border bg-surface flex flex-col divide-y border-t">
                  {Object.entries(data.episodes)
                    .sort(([a], [b]) => Number(a) - Number(b))
                    .map(([epNum, ep]: [string, EpisodeData]) => (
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
                        {/* Check indicator */}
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

                        {/* Episode Info */}
                        <div className={`min-w-0 flex-1 space-y-1 ${ep.watched ? "opacity-65" : ""}`}>
                          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                            <h4
                              className={`text-xs leading-snug font-semibold ${
                                ep.watched ? "text-muted line-through" : "text-foreground"
                              }`}
                            >
                              <span className="text-primary mr-1.5 font-mono text-[11px] font-bold">
                                E{epNum.padStart(2, "0")}
                              </span>
                              {ep.title}
                            </h4>
                            {(ep.runtime_minutes || ep.air_date) && (
                              <span className="text-muted shrink-0 font-mono text-[10px]">
                                {[
                                  ep.runtime_minutes ? `${ep.runtime_minutes}m` : null,
                                  ep.air_date || null,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </span>
                            )}
                          </div>
                          {ep.overview && (
                            <p className="text-muted text-xs leading-relaxed">{ep.overview}</p>
                          )}
                        </div>
                      </button>
                    ))}
                </div>
              )}
              {isExpanded && !hasDetailedEpisodes && (
                <div className="text-muted p-3 text-center text-xs">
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
