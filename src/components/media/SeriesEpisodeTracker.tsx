/**
 * Lazy-loaded TV series episode guide and season accordion for `ProgressLogger`,
 * supporting per-episode, per-season, and regular-season bulk watched toggles.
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

export interface SeriesEpisodeTrackerProps {
  initialSeasonProgress: Record<string, SeasonData>
  initialEpisodesSeen: number
  initialEpisodeCount: number
  status: MediaStatus
  onStatusChange: (status: MediaStatus) => void
  onCommit: (updates: Partial<MediaItem>) => void | Promise<void>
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
      <div className="border-border space-y-4 border-t pt-4">
        <div className="flex items-center justify-between">
          <span className="text-foreground text-xs font-medium">Episodes Watched</span>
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
    <div className="border-border space-y-4 border-t pt-4">
      <div className="border-border mb-2 flex items-center justify-between gap-2 border-b pb-2">
        <label className="text-foreground mb-1 block text-xs font-semibold">Episode guide</label>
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

          return (
            <div
              key={seasonNumber}
              className="bg-surface border-border flex flex-col overflow-hidden rounded-xl border"
            >
              <div
                className="hover:bg-surface-elevated flex cursor-pointer items-center justify-between p-3 transition-colors"
                onClick={() => setExpandedSeason(isExpanded ? null : seasonNumber)}
              >
                <div className="flex items-center gap-2.5">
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
                            : "bg-surface-elevated text-muted hover:text-primary hover:border-primary border-border"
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
                <div className="flex items-center gap-3">
                  <span className="text-muted bg-surface-elevated border-border rounded border px-2 py-0.5 font-mono text-[11px]">
                    {watchedEpisodesInSeason} / {totalEpisodesInSeason}
                  </span>
                  <KeyboardArrowDownIcon
                    sx={{ fontSize: 16 }}
                    className={`text-muted transition-transform ${isExpanded ? "" : "-rotate-90"}`}
                  />
                </div>
              </div>

              {isExpanded && hasDetailedEpisodes && (
                <div className="border-border divide-border bg-surface-elevated/40 flex flex-col divide-y border-t">
                  {Object.entries(data.episodes)
                    .sort(([a], [b]) => Number(a) - Number(b))
                    .map(([epNum, ep]: [string, EpisodeData]) => (
                      <div
                        key={epNum}
                        className={`hover:bg-surface-elevated flex cursor-pointer gap-2.5 p-2.5 transition-colors ${
                          ep.watched ? "opacity-55" : ""
                        }`}
                      >
                        {/* Checkbox */}
                        <div className="pt-0.5">
                          <button
                            type="button"
                            onClick={() => toggleEpisode(seasonNumber, epNum)}
                            className={`focus:ring-primary focus:ring-offset-surface flex h-4 w-4 cursor-pointer items-center justify-center rounded border transition-colors focus:ring-2 focus:ring-offset-1 focus:outline-none ${
                              ep.watched
                                ? "bg-primary border-primary text-primary-fg shadow-xs"
                                : "bg-surface-elevated border-border hover:border-primary hover:bg-primary/10"
                            }`}
                          >
                            {ep.watched && <CheckIcon sx={{ fontSize: 12 }} />}
                          </button>
                        </div>

                        {/* Info */}
                        <div className="min-w-0 flex-1">
                          <div className="mb-0.5 flex items-start justify-between gap-2">
                            <h4
                              className={`truncate text-xs font-medium ${
                                ep.watched ? "text-muted line-through" : "text-foreground"
                              }`}
                            >
                              {epNum}. {ep.title}
                            </h4>
                            <div className="flex shrink-0 flex-col items-end gap-0.5">
                              {ep.runtime_minutes && (
                                <span className="text-muted font-mono text-[10px]">
                                  {ep.runtime_minutes}m
                                </span>
                              )}
                              {ep.air_date && (
                                <span className="text-muted text-[10px]">{ep.air_date}</span>
                              )}
                            </div>
                          </div>
                          {ep.overview && (
                            <p className="text-muted line-clamp-2 text-[11px] leading-relaxed">
                              {ep.overview}
                            </p>
                          )}
                        </div>
                      </div>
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
