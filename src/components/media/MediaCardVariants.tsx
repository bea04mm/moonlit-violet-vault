/**
 * Focus and compact row card variants plus pure episode/metadata summary helpers
 * extracted from `MediaCard`.
 *
 * @packageDocumentation
 */
"use client"

import Image from "next/image"
import Link from "next/link"
import type { MediaItem } from "@/lib/supabase/database.types"
import { STATUS_LABELS, STATUS_COLORS } from "@/lib/constants"
import {
  formatEpisodeCountdown,
  formatRating,
  getUpcomingEpisodeDate,
} from "@/lib/utils/formatters"
import { VaultTooltip } from "@/components/ui/VaultTooltip"
import StarIcon from "@mui/icons-material/Star"
import CheckIcon from "@mui/icons-material/Check"
import AddIcon from "@mui/icons-material/Add"
import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined"
import ArrowForwardIcon from "@mui/icons-material/ArrowForward"

export function getNextEpisodeInfo(item: MediaItem) {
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

export function getMetaSummary(item: MediaItem): string {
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

export type NextEpisodeInfo = ReturnType<typeof getNextEpisodeInfo>

interface MediaCardBaseProps {
  item: MediaItem
  href: string
  coverSrc: string
  priority: boolean
  isWatchingSeries: boolean
  canQuickTick: boolean
  nextEp: NextEpisodeInfo
  creator: string | null
  isUpdating: boolean
  onQuickAddEpisode: (e?: React.SyntheticEvent | Event) => void
  onQuickCompleteMovie?: (e: React.SyntheticEvent | Event) => void
}

export function MediaCardFocus({
  item,
  href,
  coverSrc,
  priority,
  isWatchingSeries,
  canQuickTick,
  nextEp,
  creator,
  isUpdating,
  onQuickAddEpisode,
  onQuickCompleteMovie,
}: MediaCardBaseProps) {
  const { currentS, currentE, currentEpTitle } = nextEp
  const bookPct =
    item.type === "book" && item.total_pages
      ? Math.min(100, Math.round(((item.pages_read || 0) / item.total_pages) * 100))
      : null
  const seriesPct =
    item.type === "series" && item.episode_count
      ? Math.min(100, Math.round(((item.episodes_seen || 0) / item.episode_count) * 100))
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

      {canQuickTick || onQuickCompleteMovie ? (
        <VaultTooltip
          label={
            onQuickCompleteMovie
              ? "Mark movie watched"
              : currentS
                ? "Mark next episode watched"
                : "Log +1 episode"
          }
          enabled={!isUpdating}
          placement="left"
        >
          <button
            type="button"
            onClick={onQuickCompleteMovie ?? onQuickAddEpisode}
            disabled={isUpdating}
            aria-label={onQuickCompleteMovie ? "Mark movie watched" : "Mark next episode watched"}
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

interface MediaCardRowProps extends MediaCardBaseProps {
  hasNewEpisodes: boolean
  isWaitingSeries: boolean
  hasRating: boolean
  metaSummary: string
  onRequestDelete: () => void
}

export function MediaCardRow({
  item,
  href,
  coverSrc,
  priority,
  hasNewEpisodes,
  isWaitingSeries,
  isWatchingSeries,
  canQuickTick,
  hasRating,
  nextEp,
  creator,
  metaSummary,
  isUpdating,
  onQuickAddEpisode,
  onRequestDelete,
}: MediaCardRowProps) {
  const { currentS, currentE, currentEpTitle } = nextEp
  const countdownLabel =
    item.type === "series" ? formatEpisodeCountdown(getUpcomingEpisodeDate(item)) : null
  return (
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
            {!hasNewEpisodes && (isWaitingSeries || item.status === "watching") && countdownLabel && (
              <span className="border-primary/30 bg-primary/10 text-primary rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium">
                {countdownLabel}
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
              onClick={onQuickAddEpisode}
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
            onClick={onQuickAddEpisode}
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
            onClick={onRequestDelete}
            aria-label={`Remove "${item.title}"`}
            className="text-muted hover:text-foreground hover:bg-surface-elevated flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition-colors"
          >
            <DeleteOutlinedIcon sx={{ fontSize: 15 }} />
          </button>
        </VaultTooltip>
      </div>
    </div>
  )
}
