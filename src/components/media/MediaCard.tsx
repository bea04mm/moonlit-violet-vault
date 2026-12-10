/**
 * @module
 *
 * Reusable media card for any vault item (movie, series, book, recipe).
 * Supports uniform 2:3 poster-shelf tiles (`shelf`), Home in-progress focus
 * cards (`focus`), and compact index rows (`row`).
 */
"use client"

import Image from "next/image"
import Link from "next/link"
import { usePathname } from "next/navigation"
import type { MediaItem } from "@/lib/supabase/database.types"
import { STATUS_LABELS, STATUS_COLORS, TYPE_LABELS } from "@/lib/constants"
import {
  computeSeriesProgress,
  formatRating,
  getCoverPlaceholder,
  getOptimizedCoverUrl,
  hasAiredUnwatchedEpisode,
} from "@/lib/utils/formatters"
import { memo, useOptimistic, useState, useTransition } from "react"
import { toast } from "sonner"
import { VaultTooltip } from "@/components/ui/VaultTooltip"
import { ConfirmDialog } from "@/components/ui/ConfirmDialog"
import StarIcon from "@mui/icons-material/Star"
import CheckIcon from "@mui/icons-material/Check"
import BookmarkBorderIcon from "@mui/icons-material/BookmarkBorder"
import AddIcon from "@mui/icons-material/Add"
import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined"
import ArrowForwardIcon from "@mui/icons-material/ArrowForward"
import { updateMediaProgress, deleteMediaFromVault } from "@/lib/actions/mediaActions"

export type MediaOptimisticUpdate =
  | { id: string; patch: Partial<MediaItem> }
  | { id: string; deleted: true }

export interface MediaCardProps {
  item: MediaItem
  priority?: boolean
  variant?: "shelf" | "row" | "focus"
  onOptimisticChange?: (update: MediaOptimisticUpdate) => void
}

function getNextEpisodeInfo(item: MediaItem) {
  let currentS = ""
  let currentE = 0
  let seasonLeft = 0
  let currentEpTitle = ""

  if (
    item.type === "series" &&
    (item.status === "watching" || item.status === "watched") &&
    item.season_progress
  ) {
    const today = new Date().toISOString().slice(0, 10)
    const sortedSeasons = Object.keys(item.season_progress)
      .filter((s) => s !== "0")
      .sort((a, b) => parseInt(a) - parseInt(b))

    for (const s of sortedSeasons) {
      const data = item.season_progress[s]
      const epEntries = data.episodes ? Object.entries(data.episodes) : []
      if (epEntries.length > 0) {
        const unwatchedAired = epEntries
          .filter(([, ep]) => !ep.watched && (!ep.air_date || ep.air_date <= today))
          .sort(([a], [b]) => Number(a) - Number(b))
        if (unwatchedAired.length > 0) {
          const [epKey, ep] = unwatchedAired[0]
          currentS = s
          currentE = Number(epKey)
          seasonLeft = unwatchedAired.length
          currentEpTitle = ep.title || ""
          break
        }
      } else if (data.watched < data.total) {
        currentS = s
        currentE = data.watched + 1
        seasonLeft = data.total - data.watched
        break
      }
    }
  }

  return { currentS, currentE, seasonLeft, currentEpTitle }
}

function getMetaSummary(item: MediaItem): string {
  const parts: string[] = []
  if (item.release_year) parts.push(String(item.release_year))

  if (item.type === "movie" && item.runtime_minutes) {
    parts.push(`${Math.floor(item.runtime_minutes / 60)}h ${item.runtime_minutes % 60}m`)
  } else if (item.type === "series") {
    const epRuntimes = item.season_progress
      ? Object.values(item.season_progress).flatMap((s) =>
          Object.values(s.episodes || {})
            .map((e) => e.runtime_minutes)
            .filter((m): m is number => Boolean(m && m > 0))
        )
      : []
    const avgEp = epRuntimes.length
      ? Math.round(epRuntimes.reduce((a, b) => a + b, 0) / epRuntimes.length)
      : item.runtime_minutes
    if (avgEp) {
      parts.push(
        avgEp >= 60 ? `${Math.floor(avgEp / 60)}h ${avgEp % 60}m/ep` : `${avgEp}m/ep`
      )
    }
  } else if (item.type === "book" && item.total_pages) {
    parts.push(
      item.status === "want_to_read"
        ? `${item.total_pages} pg`
        : `${item.pages_read || 0}/${item.total_pages} pg`
    )
  } else if (item.type === "recipe") {
    if (Array.isArray(item.ingredients) && item.ingredients.length > 0) {
      parts.push(`${item.ingredients.length} ing`)
    }
    if (Array.isArray(item.instructions) && item.instructions.length > 0) {
      parts.push(`${item.instructions.length} steps`)
    }
  }

  return parts.join(" · ")
}

/**
 * Reusable poster-shelf tile, home progress card, or compact list row.
 */
export const MediaCard = memo(function MediaCard({
  item,
  priority = false,
  variant = "shelf",
  onOptimisticChange,
}: MediaCardProps) {
  const [isUpdating, setIsUpdating] = useState(false)
  const [, startTransition] = useTransition()
  const [optimisticItem, setOptimisticItem] = useOptimistic(item)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const pathname = usePathname()
  const isDashboard = pathname === "/"

  const href = `/${
    item.type === "series"
      ? "series"
      : item.type === "book"
        ? "books"
        : item.type === "recipe"
          ? "recipes"
          : "movies"
  }/${item.id}`
  const coverSize = variant === "shelf" ? "card" : "thumb"
  const coverSrc =
    getOptimizedCoverUrl(item.cover_url, coverSize) ?? getCoverPlaceholder(item.title)

  const hasNewEpisodes =
    optimisticItem.type === "series" &&
    optimisticItem.status === "watched" &&
    hasAiredUnwatchedEpisode(optimisticItem)
  const isWatchingSeries =
    optimisticItem.type === "series" && (optimisticItem.status === "watching" || hasNewEpisodes)
  const isWaitingSeries =
    optimisticItem.type === "series" &&
    optimisticItem.status === "watched" &&
    optimisticItem.tmdb_status === "Returning Series" &&
    !hasNewEpisodes
  const hasRating = optimisticItem.user_rating !== null && optimisticItem.user_rating !== undefined

  const { currentS, currentE, seasonLeft, currentEpTitle } = getNextEpisodeInfo(optimisticItem)
  const canQuickTick = isWatchingSeries && (Boolean(currentS) || !optimisticItem.season_progress)
  const creator = optimisticItem.author ?? optimisticItem.director
  const metaSummary = getMetaSummary(optimisticItem)

  const handleQuickAddEpisode = (e?: React.SyntheticEvent | Event) => {
    e?.preventDefault()
    e?.stopPropagation()
    if (isUpdating || !canQuickTick) return

    const newSeasonProgress = optimisticItem.season_progress
      ? { ...optimisticItem.season_progress }
      : null
    if (newSeasonProgress && currentS) {
      const season = newSeasonProgress[currentS]
      const epKey = String(currentE)
      if (season.episodes?.[epKey]) {
        const updatedEpisodes = {
          ...season.episodes,
          [epKey]: { ...season.episodes[epKey], watched: true },
        }
        newSeasonProgress[currentS] = {
          ...season,
          episodes: updatedEpisodes,
          watched: Object.values(updatedEpisodes).filter((ep) => ep.watched).length,
        }
      } else {
        newSeasonProgress[currentS] = {
          ...season,
          watched: season.watched + 1,
        }
      }
    }

    const { episodesSeen: newCount, status: newStatus } = newSeasonProgress
      ? computeSeriesProgress(
          newSeasonProgress,
          optimisticItem.status,
          optimisticItem.episode_count
        )
      : {
          episodesSeen: optimisticItem.episodes_seen + 1,
          status:
            optimisticItem.episode_count &&
            optimisticItem.episodes_seen + 1 >= optimisticItem.episode_count
              ? ("watched" as const)
              : optimisticItem.status,
        }

    setIsUpdating(true)
    const nowIso = new Date().toISOString()
    const statusChanged = newStatus !== optimisticItem.status
    startTransition(async () => {
      const patch: Partial<MediaItem> = {
        episodes_seen: newCount,
        season_progress: newSeasonProgress,
        status: newStatus,
        updated_at: nowIso,
      }
      setOptimisticItem({ ...optimisticItem, ...patch })
      onOptimisticChange?.({ id: item.id, patch })
      try {
        await updateMediaProgress(item.id, {
          episodes_seen: newCount,
          season_progress: newSeasonProgress,
          ...(statusChanged ? { status: newStatus } : {}),
        })
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Unknown error"
        toast.error("Failed to update progress: " + msg)
      } finally {
        setIsUpdating(false)
      }
    })
  }

  const handleQuickToggleMovieStatus = (e: React.SyntheticEvent | Event) => {
    e.preventDefault()
    e.stopPropagation()
    if (isUpdating) return
    const nextStatus = item.status === "watched" ? "want_to_watch" : "watched"
    setIsUpdating(true)
    startTransition(async () => {
      const patch: Partial<MediaItem> = { status: nextStatus, updated_at: new Date().toISOString() }
      setOptimisticItem({ ...optimisticItem, ...patch })
      onOptimisticChange?.({ id: item.id, patch })
      try {
        await updateMediaProgress(item.id, { status: nextStatus })
        toast.success(
          nextStatus === "watched" ? "Moved to Watched" : "Moved to Want to Watch"
        )
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Failed to update status")
      } finally {
        setIsUpdating(false)
      }
    })
  }

  const confirmDelete = () => {
    setIsUpdating(true)
    setConfirmDeleteOpen(false)
    startTransition(async () => {
      onOptimisticChange?.({ id: item.id, deleted: true })
      try {
        await deleteMediaFromVault(item.id)
        toast.success("Item removed from vault")
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Unknown error"
        toast.error("Failed to delete: " + msg)
      } finally {
        setIsUpdating(false)
      }
    })
  }

  const deleteDialog = confirmDeleteOpen ? (
    <ConfirmDialog
      isOpen={confirmDeleteOpen}
      title={`Remove "${item.title}"?`}
      description="Delete this item from my vault? This action cannot be undone."
      confirmLabel={isUpdating ? "Deleting..." : "Yes, Delete"}
      isLoading={isUpdating}
      onCancel={() => setConfirmDeleteOpen(false)}
      onConfirm={confirmDelete}
    />
  ) : null

  if (variant === "focus") {
    const bookPct =
      item.type === "book" && item.total_pages
        ? Math.min(100, Math.round(((item.pages_read || 0) / item.total_pages) * 100))
        : null
    const seriesPct =
      optimisticItem.type === "series" && optimisticItem.episode_count
        ? Math.min(100, Math.round(((optimisticItem.episodes_seen || 0) / optimisticItem.episode_count) * 100))
        : null
    const progressPct = bookPct ?? seriesPct

    return (
      <div className="border-border bg-surface hover:border-primary/45 group flex items-center gap-3.5 rounded-xl border p-3 transition-colors">
        <Link href={href} className="flex min-w-0 flex-1 items-center gap-3.5 focus:outline-none">
          <div className="border-border bg-surface-elevated relative h-20 w-14 shrink-0 overflow-hidden rounded-lg border">
            <Image
              src={coverSrc}
              alt={`Cover for ${item.title}`}
              fill
              sizes="56px"
              unoptimized
              priority={priority}
              className="object-cover transition-transform duration-300 group-hover:scale-105"
            />
          </div>

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="font-handwriting text-accent text-base leading-none select-none">
                {item.type === "book" ? "reading" : "watching"}
              </span>
              {progressPct !== null && (
                <span className="text-muted font-mono text-[10px]">{progressPct}%</span>
              )}
            </div>

            <h3 className="font-display text-heading group-hover:text-primary truncate text-sm font-semibold transition-colors">
              {item.title}
            </h3>

            <p className="text-muted truncate font-mono text-[11px]">
              {isWatchingSeries && currentS
                ? `S${currentS.padStart(2, "0")} E${currentE.toString().padStart(2, "0")}${
                    currentEpTitle ? ` · ${currentEpTitle}` : ""
                  }`
                : item.type === "book" && item.total_pages
                  ? `${item.pages_read || 0} / ${item.total_pages} pages`
                  : creator || STATUS_LABELS[item.status]}
            </p>

            {progressPct !== null && (
              <div className="bg-surface-elevated h-1 w-full overflow-hidden rounded-full">
                <div
                  className="bg-primary h-full rounded-full transition-all"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            )}
          </div>
        </Link>

        {canQuickTick ? (
          <VaultTooltip
            label={currentS ? "Mark next episode watched" : "Log +1 episode"}
            enabled={!isUpdating}
            placement="left"
          >
            <button
              type="button"
              onClick={handleQuickAddEpisode}
              disabled={isUpdating}
              aria-label="Mark next episode watched"
              className="border-primary/30 bg-primary/12 text-primary hover:bg-primary hover:text-primary-fg flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border transition-colors disabled:opacity-50"
            >
              {isUpdating ? (
                <span className="font-mono text-[10px] font-bold">...</span>
              ) : (
                <CheckIcon sx={{ fontSize: 16 }} />
              )}
            </button>
          </VaultTooltip>
        ) : (
          <Link
            href={href}
            aria-label={`Open ${item.title}`}
            className="text-muted hover:text-primary flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors"
          >
            <ArrowForwardIcon sx={{ fontSize: 16 }} />
          </Link>
        )}
      </div>
    )
  }

  if (variant === "row") {
    return (
      <>
        <div className="group hover:bg-surface-hover flex items-center justify-between gap-3 px-3.5 py-2.5 transition-colors">
          <Link href={href} className="flex min-w-0 flex-1 items-center gap-3 focus:outline-none">
            <div className="border-border bg-surface-elevated relative h-12 w-8 shrink-0 overflow-hidden rounded border">
              <Image
                src={coverSrc}
                alt={`Cover for ${item.title}`}
                fill
                sizes="32px"
                unoptimized
                priority={priority}
                className="object-cover"
              />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display text-heading group-hover:text-primary truncate text-sm font-semibold transition-colors">
                  {item.title}
                </span>
                {hasNewEpisodes && (
                  <span className="border-primary/35 bg-primary/15 text-primary rounded px-1.5 py-0.5 text-[10px] font-semibold">
                    New episodes
                  </span>
                )}
                {isWaitingSeries && item.next_episode_air_date && (
                  <span className="border-border bg-surface-elevated text-muted rounded border px-1.5 py-0.5 font-mono text-[10px]">
                    {new Date(item.next_episode_air_date).toLocaleDateString()}
                  </span>
                )}
              </div>

              <div className="text-muted mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                {creator && <span className="max-w-48 truncate">{creator}</span>}
                {creator && metaSummary && <span className="opacity-40">·</span>}
                {metaSummary && <span className="font-mono text-[11px]">{metaSummary}</span>}
              </div>
            </div>
          </Link>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {isWatchingSeries && currentS && (
              <VaultTooltip
                label={
                  currentEpTitle
                    ? `Mark S${currentS}E${currentE}: ${currentEpTitle}`
                    : "Mark episode watched"
                }
                enabled={!isUpdating}
              >
                <button
                  type="button"
                  onClick={handleQuickAddEpisode}
                  disabled={isUpdating}
                  className="border-primary/30 bg-primary/12 text-primary hover:bg-primary hover:text-primary-fg inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors disabled:opacity-50"
                >
                  <span>
                    S{currentS.padStart(2, "0")} E{currentE.toString().padStart(2, "0")}
                  </span>
                  <CheckIcon sx={{ fontSize: 13 }} />
                </button>
              </VaultTooltip>
            )}

            {canQuickTick && !currentS && (
              <button
                type="button"
                onClick={handleQuickAddEpisode}
                disabled={isUpdating}
                className="border-primary/30 bg-primary/12 text-primary hover:bg-primary hover:text-primary-fg inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50"
              >
                <AddIcon sx={{ fontSize: 13 }} />
                <span>1 Ep</span>
              </button>
            )}

            <span
              className={`hidden rounded border px-2 py-0.5 text-[10px] font-medium sm:inline-flex ${STATUS_COLORS[item.status]}`}
            >
              {STATUS_LABELS[item.status]}
            </span>

            {hasRating && (
              <span className="text-primary inline-flex w-11 items-center justify-end gap-0.5 font-mono text-xs font-semibold">
                <StarIcon sx={{ fontSize: 13 }} />
                {formatRating(item.user_rating).split(" ")[0]}
              </span>
            )}

            <VaultTooltip label={`Remove "${item.title}"`}>
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(true)}
                aria-label={`Remove "${item.title}"`}
                className="text-muted hover:text-foreground hover:bg-surface-elevated flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition-colors"
              >
                <DeleteOutlinedIcon sx={{ fontSize: 15 }} />
              </button>
            </VaultTooltip>
          </div>
        </div>
        {deleteDialog}
      </>
    )
  }

  return (
    <div className="group flex flex-col">
      <Link href={href} className="focus:outline-none">
        {/* Uniform 2:3 Portrait Cover Frame */}
        <div className="border-border bg-surface-elevated group-hover:border-primary/60 relative aspect-2/3 w-full overflow-hidden rounded-xl border transition-colors duration-200">
          <Image
            src={coverSrc}
            alt={`Cover for ${item.title}`}
            fill
            sizes="(max-width: 640px) 46vw, (max-width: 1024px) 30vw, 220px"
            unoptimized
            priority={priority}
            className="object-cover transition-transform duration-300 ease-out group-hover:scale-[1.025]"
          />

          {/* Quiet corner markers */}
          {isDashboard && (
            <span className="absolute top-2 left-2 rounded-md border border-white/15 bg-black/65 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">
              {TYPE_LABELS[item.type]}
            </span>
          )}

          {!isDashboard && hasNewEpisodes && (
            <span className="bg-primary text-primary-fg absolute top-2 left-2 rounded-md px-2 py-0.5 text-[10px] font-semibold shadow-xs">
              New Ep
            </span>
          )}

          {!isDashboard && !hasNewEpisodes && isWaitingSeries && item.next_episode_air_date && (
            <span className="absolute top-2 left-2 rounded-md border border-white/15 bg-black/65 px-2 py-0.5 font-mono text-[10px] text-white backdrop-blur-xs">
              {new Date(item.next_episode_air_date).toLocaleDateString()}
            </span>
          )}

          {!isDashboard &&
            item.type === "movie" &&
            (item.status === "watched" || item.status === "want_to_watch") && (
              <VaultTooltip
                label={
                  item.status === "watched" ? "Move to Want to Watch" : "Mark as Watched"
                }
                enabled={!isUpdating}
              >
                <button
                  type="button"
                  onClick={handleQuickToggleMovieStatus}
                  disabled={isUpdating}
                  aria-label={
                    item.status === "watched" ? "Move to Want to Watch" : "Mark as Watched"
                  }
                  className="hover:bg-primary hover:text-primary-fg absolute top-2 right-2 flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-white/15 bg-black/65 text-white opacity-100 backdrop-blur-xs transition-all sm:opacity-0 sm:group-hover:opacity-100 disabled:opacity-50"
                >
                  {item.status === "watched" ? (
                    <BookmarkBorderIcon sx={{ fontSize: 15 }} />
                  ) : (
                    <CheckIcon sx={{ fontSize: 15 }} />
                  )}
                </button>
              </VaultTooltip>
            )}

          {/* Overlaid Watching Quick-Tick Bar inside 2:3 bounds so shelf cards stay identical height */}
          {canQuickTick && !isDashboard && (
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-linear-to-t from-black/85 via-black/55 to-transparent px-2.5 pt-6 pb-2.5">
              <div className="min-w-0 text-white">
                <p className="font-mono text-[11px] font-semibold">
                  {currentS
                    ? `S${currentS.padStart(2, "0")} E${currentE.toString().padStart(2, "0")}`
                    : "Watching"}
                </p>
                {currentS && (
                  <p className="truncate text-[10px] text-white/75">
                    {currentEpTitle || `${seasonLeft} left`}
                  </p>
                )}
              </div>
              <VaultTooltip label="Mark episode as watched" enabled={!isUpdating}>
                <button
                  type="button"
                  onClick={handleQuickAddEpisode}
                  disabled={isUpdating}
                  aria-label="Mark episode as watched"
                  className="bg-primary hover:bg-primary-hover text-primary-fg flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md shadow-xs transition-colors disabled:opacity-50"
                >
                  {isUpdating ? (
                    <span className="text-[10px] font-bold">...</span>
                  ) : (
                    <CheckIcon sx={{ fontSize: 15 }} />
                  )}
                </button>
              </VaultTooltip>
            </div>
          )}
        </div>

        {/* Uniform Two-Line Caption */}
        <div className="mt-2.5 space-y-0.5 px-0.5">
          <h3 className="font-display text-heading group-hover:text-primary line-clamp-1 text-sm leading-snug font-semibold transition-colors">
            {item.title}
          </h3>

          <div className="text-muted flex items-center justify-between gap-2 text-xs">
            <span className="truncate">
              {isDashboard
                ? [item.release_year, STATUS_LABELS[item.status]].filter(Boolean).join(" · ")
                : creator || metaSummary || STATUS_LABELS[item.status]}
            </span>
            {hasRating && (
              <span className="text-primary inline-flex shrink-0 items-center gap-0.5 font-mono text-[11px] font-semibold">
                <StarIcon sx={{ fontSize: 12 }} />
                {formatRating(item.user_rating).split(" ")[0]}
              </span>
            )}
          </div>

          {!isDashboard && creator && metaSummary && (
            <p className="text-muted/80 truncate font-mono text-[11px]">{metaSummary}</p>
          )}
        </div>
      </Link>
    </div>
  )
})
