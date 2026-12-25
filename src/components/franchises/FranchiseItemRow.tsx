/**
 * Memoized checklist row for a single franchise title (film, series season, or book)
 * with watched toggle, TMDB/book linking, and edit/delete actions.
 *
 * @packageDocumentation
 */
"use client"

import { memo } from "react"
import Image from "next/image"
import Link from "next/link"
import type { FranchiseVaultItem } from "@/lib/actions/franchiseQueries"
import TvIcon from "@mui/icons-material/Tv"
import MovieIcon from "@mui/icons-material/Movie"
import MenuBookIcon from "@mui/icons-material/MenuBook"
import OpenInNewIcon from "@mui/icons-material/OpenInNew"
import CheckIcon from "@mui/icons-material/Check"
import LinkIcon from "@mui/icons-material/Link"
import DeleteIcon from "@mui/icons-material/Delete"
import EditIcon from "@mui/icons-material/Edit"
import { VaultTooltip } from "@/components/ui/VaultTooltip"

/**
 * Formats a runtime in minutes into a clean human-readable duration (e.g. "2h 15m").
 */
export function formatRuntime(minutes: number): string {
  if (!minutes) return "N/A"
  const hrs = Math.floor(minutes / 60)
  const mins = minutes % 60
  if (hrs === 0) return `${mins}m`
  if (mins === 0) return `${hrs}h`
  return `${hrs}h ${mins}m`
}

interface FranchiseItemRowProps {
  item: FranchiseVaultItem
  index: number
  onLink: (item: FranchiseVaultItem) => void
  onToggleWatched: (item: FranchiseVaultItem) => void
  onEdit: (item: FranchiseVaultItem) => void
  onDelete: (item: FranchiseVaultItem) => void
}

export const FranchiseItemRow = memo(function FranchiseItemRow({
  item,
  index,
  onLink,
  onToggleWatched,
  onEdit,
  onDelete,
}: FranchiseItemRowProps) {
  const isUpcoming = item.isUpcoming || item.year >= 2026
  const isSeries = item.vaultType === "series"
  const isBook = item.vaultType === "book"
  const vaultSection = isSeries ? "Series" : isBook ? "Books" : "Movies"
  const vaultHref =
    item.inVault && item.vaultId
      ? `/${isSeries ? "series" : isBook ? "books" : "movies"}/${item.vaultId}`
      : null

  const hasMatch = isBook ? Boolean(item.googleBooksId) : Boolean(item.tmdbId)
  const matchLabel = isBook
    ? hasMatch
      ? "Matched"
      : "Connect Book"
    : item.tmdbId
      ? `#${item.tmdbId}`
      : "Connect TMDB"
  const matchTooltip = isBook
    ? hasMatch
      ? "Connected to book metadata (Click to re-match or disconnect)"
      : "Click to connect book metadata"
    : item.tmdbId
      ? `Connected to TMDB #${item.tmdbId} (Click to re-match or disconnect)`
      : "Click to connect to TMDB"

  const watchedLabel = isBook
    ? item.watched
      ? "Mark as unread (updates Vault database)"
      : "Mark as read (updates Vault database)"
    : item.watched
      ? "Mark as unwatched (updates Vault database)"
      : "Mark as watched (updates Vault database)"

  return (
    <div className="hover:bg-surface-elevated/40 flex items-center justify-between px-4 py-3.5 transition-colors sm:px-5">
      {/* Left: Index + Poster + Title + Metadata Badges */}
      <div className="flex min-w-0 items-start gap-3.5 pr-3 sm:items-center">
        <span className="text-muted/60 mt-0.5 w-6 shrink-0 text-center font-mono text-xs sm:mt-0">
          {(index + 1).toString().padStart(2, "0")}
        </span>

        {item.coverUrl && (
          <Image
            src={item.coverUrl}
            alt={item.title}
            width={30}
            height={44}
            unoptimized
            className="border-border/50 bg-surface-elevated hidden h-11 w-7.5 shrink-0 rounded-sm border object-cover shadow-2xs sm:block"
          />
        )}

        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            {vaultHref ? (
              <VaultTooltip label={`View in Vault (${vaultSection})`}>
                <Link
                  href={vaultHref}
                  className={`hover:text-primary flex items-center gap-1.5 text-xs tracking-tight transition-colors sm:text-sm ${
                    item.watched ? "text-muted font-medium" : "text-foreground font-semibold"
                  }`}
                >
                  <span>{item.title}</span>
                  <OpenInNewIcon
                    sx={{ fontSize: 13 }}
                    className="text-muted/60 hover:text-primary"
                  />
                </Link>
              </VaultTooltip>
            ) : (
              <span
                className={`text-xs tracking-tight transition-colors sm:text-sm ${
                  item.watched ? "text-muted font-medium" : "text-foreground font-semibold"
                }`}
              >
                {item.title}
              </span>
            )}

            {isUpcoming && (
              <span className="border-primary/30 bg-primary/10 text-primary rounded-md border px-2 py-0.5 text-[10px] font-medium">
                Upcoming
              </span>
            )}
          </div>

          {/* Sub-row: Era, Release Date, Type */}
          <div className="text-muted flex flex-wrap items-center gap-1.5 text-[11px]">
            <span
              className="bg-background border-border rounded-md border px-2 py-0.5 font-medium"
              title={item.era}
            >
              {item.era.includes(" — ") ? item.era.split(" — ")[1] : item.era}
            </span>
            <span>&bull;</span>
            <span className="font-mono">{item.releaseDate}</span>
            <span>&bull;</span>
            <span className="flex items-center gap-1">
              {isSeries ? (
                <TvIcon sx={{ fontSize: 13 }} className="text-primary/70" />
              ) : isBook ? (
                <MenuBookIcon sx={{ fontSize: 13 }} className="text-primary/70" />
              ) : (
                <MovieIcon sx={{ fontSize: 13 }} className="text-primary/70" />
              )}
              <span>{item.type}</span>
            </span>
          </div>
        </div>
      </div>

      {/* Right: Source Matcher, Length & Interactive Checkbox */}
      <div className="flex shrink-0 items-center gap-2.5 sm:gap-4">
        <div className="flex w-14 justify-center sm:w-28">
          <VaultTooltip label={matchTooltip}>
            <button
              type="button"
              onClick={() => onLink(item)}
              className={`flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold transition-all ${
                hasMatch
                  ? "border-border bg-background text-muted hover:border-primary/50 hover:text-foreground"
                  : "border-border bg-background text-muted hover:border-primary/40 hover:text-primary"
              }`}
            >
              <LinkIcon sx={{ fontSize: 13 }} />
              <span className="hidden sm:inline">{matchLabel}</span>
              <span className="sm:hidden">{hasMatch ? (isBook ? "Book" : "TMDB") : "Link"}</span>
            </button>
          </VaultTooltip>
        </div>

        <span className="text-muted hidden font-mono text-xs sm:block sm:w-16 sm:text-right">
          {isBook ? (item.totalPages ? `${item.totalPages} pg` : "—") : formatRuntime(item.runtime)}
        </span>

        <div className="flex w-10 justify-center">
          <VaultTooltip label={watchedLabel} placement="left">
            <button
              onClick={() => onToggleWatched(item)}
              className="border-border hover:border-primary flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg border-2 transition-all active:scale-90"
              style={{
                backgroundColor: item.watched ? "var(--color-primary)" : "transparent",
                borderColor: item.watched ? "var(--color-primary)" : "var(--color-border)",
              }}
              aria-label={watchedLabel}
            >
              {item.watched && <CheckIcon sx={{ fontSize: 15 }} className="text-white" />}
            </button>
          </VaultTooltip>
        </div>

        {/* Row Actions: Edit & Delete */}
        <div className="border-border/60 flex w-14 items-center justify-end gap-0.5 pl-1 sm:border-l">
          <VaultTooltip label={`Edit "${item.title}" details`}>
            <button
              type="button"
              onClick={() => onEdit(item)}
              className="text-muted hover:text-foreground hover:bg-surface-elevated flex h-6 w-6 items-center justify-center rounded-md transition-colors"
              aria-label={`Edit "${item.title}" details`}
            >
              <EditIcon sx={{ fontSize: 13 }} />
            </button>
          </VaultTooltip>
          <VaultTooltip label={`Remove "${item.title}" from checklist`}>
            <button
              type="button"
              onClick={() => onDelete(item)}
              className="text-muted flex h-6 w-6 items-center justify-center rounded-md transition-colors hover:bg-red-500/10 hover:text-red-400"
              aria-label={`Remove "${item.title}" from checklist`}
            >
              <DeleteIcon sx={{ fontSize: 13 }} />
            </button>
          </VaultTooltip>
        </div>
      </div>
    </div>
  )
})
