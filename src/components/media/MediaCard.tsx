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
import { STATUS_LABELS, TYPE_LABELS } from "@/lib/constants"
import {
  computeSeriesProgress,
  formatEpisodeCountdown,
  formatRating,
  getCoverPlaceholder,
  getOptimizedCoverUrl,
  getUpcomingEpisodeDate,
  hasAiredUnwatchedEpisode,
  parseCreators,
} from "@/lib/utils/formatters"
import { memo, useOptimistic, useState, useTransition } from "react"
import { toast } from "sonner"
import { VaultTooltip } from "@/components/ui/VaultTooltip"
import { ConfirmDialog } from "@/components/ui/ConfirmDialog"
import StarIcon from "@mui/icons-material/Star"
import CheckIcon from "@mui/icons-material/Check"
import BookmarkBorderIcon from "@mui/icons-material/BookmarkBorder"
import { updateMediaProgress, deleteMediaFromVault } from "@/lib/actions/mediaActions"
import {
  getMetaSummary,
  getNextEpisodeInfo,
  MediaCardFocus,
  MediaCardRow,
} from "./MediaCardVariants"

export type MediaOptimisticUpdate =
  | { id: string; patch: Partial<MediaItem> }
  | { id: string; deleted: true }

export interface MediaCardProps {
  item: MediaItem
  priority?: boolean
  variant?: "shelf" | "row" | "focus"
  onOptimisticChange?: (update: MediaOptimisticUpdate) => void
}

const ROUTE_BY_TYPE: Record<MediaItem["type"], string> = {
  series: "series",
  book: "books",
  recipe: "recipes",
  movie: "movies",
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
  const isDashboard = usePathname() === "/"

  const href = `/${ROUTE_BY_TYPE[item.type]}/${item.id}`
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

  const nextEp = getNextEpisodeInfo(optimisticItem)
  const { currentS, currentE, seasonLeft, currentEpTitle } = nextEp
  const canQuickTick = isWatchingSeries && (Boolean(currentS) || !optimisticItem.season_progress)
  const rawCreator = optimisticItem.author ?? optimisticItem.director
  const creator =
    rawCreator && /^https?:\/\//i.test(rawCreator.trim())
      ? parseCreators(rawCreator)[0]
      : rawCreator
  const metaSummary = getMetaSummary(optimisticItem)
  const countdownLabel =
    optimisticItem.type === "series"
      ? formatEpisodeCountdown(getUpcomingEpisodeDate(optimisticItem))
      : null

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
        await updateMediaProgress(
          item.id,
          {
            episodes_seen: newCount,
            season_progress: newSeasonProgress,
            ...(statusChanged ? { status: newStatus } : {}),
          },
          item.type
        )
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
        await updateMediaProgress(item.id, { status: nextStatus }, item.type)
        toast.success(
          nextStatus === "watched" ? "Moved to Watched" : "Moved to To Watch"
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
        await deleteMediaFromVault(item.id, item.type)
        toast.success("Item removed from vault")
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Unknown error"
        toast.error("Failed to delete: " + msg)
      } finally {
        setIsUpdating(false)
      }
    })
  }

  const baseProps = {
    item: optimisticItem,
    href,
    coverSrc,
    priority,
    isWatchingSeries,
    canQuickTick,
    nextEp,
    creator,
    isUpdating,
    onQuickAddEpisode: handleQuickAddEpisode,
  }

  if (variant === "focus") {
    return (
      <MediaCardFocus
        {...baseProps}
        onQuickCompleteMovie={
          optimisticItem.type === "movie" && optimisticItem.status === "watching"
            ? handleQuickToggleMovieStatus
            : undefined
        }
      />
    )
  }

  if (variant === "row") {
    return (
      <>
        <MediaCardRow
          {...baseProps}
          hasNewEpisodes={hasNewEpisodes}
          isWaitingSeries={isWaitingSeries}
          hasRating={hasRating}
          metaSummary={metaSummary}
          onRequestDelete={() => setConfirmDeleteOpen(true)}
        />
        {confirmDeleteOpen && (
          <ConfirmDialog
            isOpen={confirmDeleteOpen}
            title={`Remove "${item.title}"?`}
            description="Delete this item from my vault? This action cannot be undone."
            confirmLabel={isUpdating ? "Deleting..." : "Yes, Delete"}
            isLoading={isUpdating}
            onCancel={() => setConfirmDeleteOpen(false)}
            onConfirm={confirmDelete}
          />
        )}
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

          {!isDashboard && !hasNewEpisodes && countdownLabel && (
            <span className="absolute top-2 left-2 rounded-md border border-white/15 bg-black/70 px-2 py-0.5 font-mono text-[10px] font-medium text-white backdrop-blur-xs">
              {countdownLabel}
            </span>
          )}

          {!isDashboard &&
            item.type === "movie" &&
            (item.status === "watched" || item.status === "want_to_watch") && (
              <VaultTooltip
                label={item.status === "watched" ? "Move to To Watch" : "Mark as Watched"}
                enabled={!isUpdating}
              >
                <button
                  type="button"
                  onClick={handleQuickToggleMovieStatus}
                  disabled={isUpdating}
                  aria-label={item.status === "watched" ? "Move to To Watch" : "Mark as Watched"}
                  className="hover:bg-primary hover:text-primary-fg absolute top-2 right-2 flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-white/15 bg-black/65 text-white opacity-100 backdrop-blur-xs transition-all sm:opacity-0 sm:group-hover:opacity-100 disabled:opacity-50"
                >
                  {item.status === "watched" ? <BookmarkBorderIcon sx={{ fontSize: 15 }} /> : <CheckIcon sx={{ fontSize: 15 }} />}
                </button>
              </VaultTooltip>
            )}

          {/* Overlaid Watching Quick-Tick Bar inside 2:3 bounds so shelf cards stay identical height */}
          {canQuickTick && !isDashboard && (
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-linear-to-t from-black/85 via-black/55 to-transparent px-2.5 pt-6 pb-2.5">
              <div className="min-w-0 text-white">
                <p className="font-mono text-[11px] font-semibold">
                  {currentS ? `S${currentS.padStart(2, "0")} E${currentE.toString().padStart(2, "0")}` : "Watching"}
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
                  {isUpdating ? <span className="text-[10px] font-bold">...</span> : <CheckIcon sx={{ fontSize: 15 }} />}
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
