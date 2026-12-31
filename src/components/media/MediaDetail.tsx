/**
 * Full detail view for a single vault item (movie, series, book, or recipe).
 * Renders a breathable editorial header on mobile and a 2-column layout on `md+`
 * with a viewport-fixed left metadata sidebar alongside the scrollable main column.
 *
 * @packageDocumentation
 */
"use client"

import { useState, useEffect, ViewTransition } from "react"
import dynamic from "next/dynamic"
import Image from "next/image"
import Link from "next/link"
import { useRouter } from "next/navigation"
import ReactMarkdown from "react-markdown"
import { toast } from "sonner"
import type { MediaItem, MediaStatus } from "@/lib/supabase/database.types"
import { Badge } from "@/components/ui/Badge"
import { VaultTooltip } from "@/components/ui/VaultTooltip"
import {
  BookProgressHubSkeleton,
  BookJournalSkeleton,
  SeriesEpisodeTrackerSkeleton,
  SeriesUpNextSkeleton,
  Skeleton,
} from "@/components/ui/Skeleton"
import { STATUS_LABELS, STATUS_COLORS, TYPE_LABELS, TYPE_COLORS } from "@/lib/constants"
import {
  formatRating,
  getCoverPlaceholder,
  getOptimizedCoverUrl,
  formatSynopsis,
  hasAiredUnwatchedEpisode,
  isSeriesWaiting,
  parseCreators,
} from "@/lib/utils/formatters"
import { ProgressLogger } from "./ProgressLogger"
import { DeleteButton } from "./DeleteButton"
import { updateMediaProgress } from "@/lib/actions/mediaActions"
import {
  refreshMovieMetadataAction,
  refreshSeriesMetadataAction,
} from "@/lib/actions/mediaSyncActions"
import { refreshBookDetails } from "@/lib/actions/bookActions"
import FavoriteIcon from "@mui/icons-material/Favorite"
import FavoriteBorderIcon from "@mui/icons-material/FavoriteBorder"
import StarIcon from "@mui/icons-material/Star"
import SyncIcon from "@mui/icons-material/Sync"
import RateReviewIcon from "@mui/icons-material/RateReview"
import EditOutlinedIcon from "@mui/icons-material/EditOutlined"
import OpenInNewIcon from "@mui/icons-material/OpenInNew"

const BookMatchFixer = dynamic(
  () => import("./BookMatchFixer").then((m) => m.BookMatchFixer),
  { ssr: false, loading: () => <Skeleton className="h-9 w-full rounded-xl" /> }
)
const BookProgressPanel = dynamic(
  () => import("./BookProgressPanel").then((m) => m.BookProgressPanel),
  { ssr: false, loading: () => <BookProgressHubSkeleton /> }
)
const BookReadingJournal = dynamic(
  () => import("./BookReadingJournal").then((m) => m.BookReadingJournal),
  { ssr: false, loading: () => <BookJournalSkeleton /> }
)
const SeriesUpNextCard = dynamic(
  () => import("./SeriesUpNextCard").then((m) => m.SeriesUpNextCard),
  { ssr: false, loading: () => <SeriesUpNextSkeleton /> }
)
const SeriesEpisodeTracker = dynamic(
  () => import("./SeriesEpisodeTracker").then((m) => m.SeriesEpisodeTracker),
  { ssr: false, loading: () => <SeriesEpisodeTrackerSkeleton /> }
)
const TmdbMatchFixer = dynamic(
  () => import("./TmdbMatchFixer").then((m) => m.TmdbMatchFixer),
  { ssr: false, loading: () => <Skeleton className="h-9 w-full rounded-xl" /> }
)
const RecipeKitchenSection = dynamic(
  () => import("./RecipeKitchenSection").then((m) => m.RecipeKitchenSection),
  { ssr: false, loading: () => <Skeleton className="h-48 w-full rounded-xl" /> }
)

export interface MediaDetailProps {
  item: MediaItem
}

const CREATOR_LINK_CONFIG: Record<
  MediaItem["type"],
  { path: string; param: string; label: string; targetLabel: string }
> = {
  book: { path: "/books", param: "author", label: "Author", targetLabel: "books" },
  movie: { path: "/movies", param: "director", label: "Director", targetLabel: "movies" },
  series: { path: "/series", param: "director", label: "Creator", targetLabel: "series" },
  recipe: { path: "/recipes", param: "author", label: "Source", targetLabel: "recipes" },
}

const STATUS_CYCLES: Record<string, MediaStatus[]> = {
  movie: ["want_to_watch", "watched"],
  series: ["want_to_watch", "watching", "watched"],
  book: ["want_to_read", "reading", "read"],
  recipe: ["want_to_cook", "cooked"],
}

/**
 * Main detail view component for any media type.
 */
export function MediaDetail({ item }: MediaDetailProps) {
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])

  const router = useRouter()
  const [activeTab, setActiveTab] = useState<"overview" | "journal" | "episodes" | "progress">(
    "overview"
  )
  const [isFavorite, setIsFavorite] = useState<boolean>(item.is_favorite)
  const [currentStatus, setCurrentStatus] = useState<MediaStatus>(item.status)
  const [isRefreshing, setIsRefreshing] = useState(false)

  const coverSrc = getOptimizedCoverUrl(item.cover_url) ?? getCoverPlaceholder(item.title)

  const handleCycleStatus = async () => {
    const cycle = STATUS_CYCLES[item.type] || ["want_to_watch", "watched"]
    const currentIndex = cycle.indexOf(currentStatus)
    const nextStatus = cycle[(currentIndex + 1) % cycle.length] || cycle[0]
    setCurrentStatus(nextStatus)
    try {
      await updateMediaProgress(item.id, { status: nextStatus }, item.type)
      toast.success(`Status updated to ${STATUS_LABELS[nextStatus]}`)
      router.refresh()
    } catch {
      toast.error("Failed to update status")
      setCurrentStatus(currentStatus)
    }
  }

  const handleRefreshMetadata = async () => {
    setIsRefreshing(true)
    try {
      const res =
        item.type === "movie"
          ? await refreshMovieMetadataAction(item.id)
          : item.type === "series"
            ? await refreshSeriesMetadataAction(item.id)
            : await refreshBookDetails(item.id)
      if (res.success) {
        toast.success(res.message)
        router.refresh()
      } else {
        toast.error(res.message)
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to refresh metadata")
    } finally {
      setIsRefreshing(false)
    }
  }

  const formatDuration = (mins: number) =>
    mins >= 60 ? `${Math.floor(mins / 60)}h${mins % 60 ? ` ${mins % 60}m` : ""}` : `${mins}m`

  const recipeTotalMins =
    item.type === "recipe"
      ? (item.prep_time_minutes || 0) + (item.cook_time_minutes || 0)
      : 0

  const seriesAvgEpMins =
    item.type === "series"
      ? (() => {
          const epMins = item.season_progress
            ? Object.values(item.season_progress).flatMap((s) =>
                Object.values(s.episodes || {})
                  .map((e) => e.runtime_minutes)
                  .filter((m): m is number => Boolean(m && m > 0))
              )
            : []
          return epMins.length > 0
            ? Math.round(epMins.reduce((a, b) => a + b, 0) / epMins.length)
            : item.runtime_minutes || null
        })()
      : null

  const runtimeLabel =
    item.type === "movie" && item.runtime_minutes
      ? formatDuration(item.runtime_minutes)
      : item.type === "series" && seriesAvgEpMins
        ? `${formatDuration(seriesAvgEpMins)}/ep`
        : item.type === "recipe" && (recipeTotalMins > 0 || item.recipe_yield)
          ? [
              recipeTotalMins > 0 ? formatDuration(recipeTotalMins) : null,
              item.recipe_yield || null,
            ]
              .filter(Boolean)
              .join(" · ")
          : null

  const yearAndLength = [item.release_year ? String(item.release_year) : null, runtimeLabel]
    .filter(Boolean)
    .join(" · ")

  const creatorText = item.author ?? item.director ?? ""
  const linkConfig = CREATOR_LINK_CONFIG[item.type]
  const recipeSourceUrl =
    item.type === "recipe" && /^https?:\/\//i.test(creatorText.trim())
      ? creatorText.trim()
      : null
  const creators = creatorText ? parseCreators(creatorText) : []
  const targetTab =
    item.type === "book" && currentStatus === "dropped"
      ? "dropped"
      : currentStatus === "dropped" || currentStatus === "on_hold"
        ? item.type === "book"
          ? "want_to_read"
          : "want_to_watch"
        : item.type === "series" && isSeriesWaiting({ ...item, status: currentStatus })
          ? "waiting"
          : item.type === "series" && currentStatus === "watched"
            ? hasAiredUnwatchedEpisode(item)
              ? "watching"
              : "ended"
            : currentStatus

  const creatorNodes = recipeSourceUrl ? (
    <a
      href={recipeSourceUrl}
      target="_blank"
      rel="noreferrer"
      className="text-primary hover:text-accent decoration-primary/35 min-w-0 text-right font-medium underline underline-offset-4 transition-colors [overflow-wrap:anywhere]"
    >
      <span>{creators[0] || "Recipe Link"}</span>
      <OpenInNewIcon sx={{ fontSize: 12 }} className="ml-1 inline-block align-[-1px]" />
    </a>
  ) : creators.length > 0 ? (
      <span className="text-right">
        {creators.map((creator, index) => (
          <span key={creator}>
            {index > 0 && ", "}
            <VaultTooltip label={`Filter ${linkConfig.targetLabel} by ${creator}`}>
              <Link
                href={`${linkConfig.path}?tab=${targetTab}&${linkConfig.param}=${encodeURIComponent(creator)}`}
                className="text-primary hover:text-accent decoration-primary/35 font-medium underline underline-offset-4 transition-colors"
              >
                {creator}
              </Link>
            </VaultTooltip>
          </span>
        ))}
      </span>
    ) : null

  const unifiedTags = (() => {
    const seen = new Set<string>()
    const list: string[] = []
    for (const raw of [...(item.genres ?? []), ...(item.tags ?? [])]) {
      const clean = raw?.trim()
      if (!clean) continue
      const key = clean.toLowerCase()
      if (!seen.has(key)) {
        seen.add(key)
        list.push(clean)
      }
    }
    return list
  })()

  const renderTags = (centered = false) =>
    unifiedTags.length > 0 ? (
      <div className={`flex flex-wrap items-center gap-1.5 ${centered ? "justify-center" : ""}`}>
        {unifiedTags.map((label) => (
          <span
            key={label}
            className="bg-primary/10 border-primary/25 text-primary rounded-md border px-2 py-0.5 text-[11px] font-medium"
          >
            {label}
          </span>
        ))}
      </div>
    ) : null

  const statusPill = (
    <VaultTooltip label="Click to cycle status">
      <button
        type="button"
        onClick={handleCycleStatus}
        className="inline-flex cursor-pointer items-center transition-opacity hover:opacity-85 focus:outline-none"
      >
        <Badge className={STATUS_COLORS[currentStatus]}>{STATUS_LABELS[currentStatus]}</Badge>
      </button>
    </VaultTooltip>
  )

  const reviewCard = item.user_notes ? (
    <div className="border-border border-l-primary bg-surface shadow-card min-w-0 overflow-hidden rounded-xl border border-l-2 p-4">
      <div className="mb-1.5 flex items-baseline gap-2">
        <RateReviewIcon sx={{ fontSize: 15 }} className="text-primary translate-y-[1px]" />
        <h3 className="text-heading text-sm font-semibold">Review</h3>
        <span className="font-handwriting text-accent text-lg leading-none select-none">
          personal notes
        </span>
      </div>
      <p className="text-foreground/90 max-w-3xl text-sm leading-relaxed whitespace-pre-line italic [overflow-wrap:anywhere]">
        &ldquo;{item.user_notes}&rdquo;
      </p>
    </div>
  ) : null

  const ACTION_BTN_CLASS =
    "bg-surface hover:bg-surface-elevated border-border hover:border-primary/40 text-foreground hover:text-primary flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold shadow-2xs transition-all active:scale-95"

  const favoriteButton = (
    <button
      type="button"
      onClick={async () => {
        const newFav = !isFavorite
        setIsFavorite(newFav)
        await updateMediaProgress(item.id, { is_favorite: newFav }, item.type)
      }}
      className={
        isFavorite
          ? "flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3 text-xs font-semibold text-red-500 shadow-2xs transition-all hover:bg-red-500/20 active:scale-95 dark:text-red-400"
          : ACTION_BTN_CLASS
      }
    >
      {isFavorite ? (
        <FavoriteIcon sx={{ fontSize: 15 }} className="shrink-0 text-red-500" />
      ) : (
        <FavoriteBorderIcon sx={{ fontSize: 15 }} className="text-primary shrink-0" />
      )}
      <span>{isFavorite ? "Favorited" : "Favorite"}</span>
    </button>
  )

  const matchFixer =
    item.type === "book" ? (
      <BookMatchFixer item={item} />
    ) : item.type !== "recipe" ? (
      <TmdbMatchFixer item={item} />
    ) : null

  const refreshButton =
    item.type !== "recipe" ? (
      <VaultTooltip
        label={
          item.type === "book"
            ? "Refresh book cover and metadata"
            : "Refresh metadata, episodes, and artwork from TMDB"
        }
        enabled={!isRefreshing}
      >
        <button
          type="button"
          onClick={handleRefreshMetadata}
          disabled={isRefreshing}
          aria-label="Refresh metadata"
          className="bg-surface hover:bg-surface-elevated border-border hover:border-primary/40 text-foreground hover:text-primary flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border shadow-2xs transition-all active:scale-95 disabled:opacity-50"
        >
          <SyncIcon
            sx={{ fontSize: 15 }}
            className={isRefreshing ? "text-primary animate-spin" : "text-primary"}
          />
        </button>
      </VaultTooltip>
    ) : null

  const actionStrip = (
    <div className="flex shrink-0 items-center gap-2">
      <div className="min-w-0 flex-1">{favoriteButton}</div>
      {matchFixer && <div className="min-w-0 flex-1">{matchFixer}</div>}
      {refreshButton}
    </div>
  )

  const seriesTotalEpisodes = item.episode_count || 0
  const hasExternalLinks = Boolean(item.tmdb_id || item.google_books_id || item.goodreads_id)

  const topToolbar = (
    <div className="flex w-full items-center justify-between gap-2">
      <button
        type="button"
        onClick={() => router.back()}
        className="border-border bg-surface text-muted hover:text-foreground hover:bg-surface-elevated hover:border-primary/40 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium shadow-2xs transition-all active:scale-95"
      >
        <span className="text-sm leading-none">←</span>
        <span>Back</span>
      </button>

      <div className="flex items-center gap-2">
        {item.type === "recipe" && (
          <Link
            href={`/recipes/${item.id}/edit`}
            className="border-primary/30 bg-primary/10 text-primary hover:bg-primary/20 hover:border-primary/50 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold shadow-2xs transition-all active:scale-95"
          >
            <EditOutlinedIcon sx={{ fontSize: 14 }} />
            <span>Edit Recipe</span>
          </Link>
        )}
        <DeleteButton id={item.id} type={item.type} />
      </div>
    </div>
  )

  return (
    <ViewTransition enter="vault-content" default="none">
      <article className="relative flex min-h-[calc(100vh-4rem)] flex-col">
        {/* Atmospheric cover backdrop wash */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-80 overflow-hidden md:h-72"
        >
          <Image
            src={coverSrc}
            alt=""
            fill
            sizes="100vw"
            unoptimized
            className="scale-110 object-cover opacity-25 blur-3xl dark:opacity-30"
          />
          <div className="from-background/10 via-background/75 to-background absolute inset-0 bg-linear-to-b" />
        </div>

        {/* Main Content */}
        <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-4 pb-16 sm:px-6 md:pb-10">
          {/* Mobile Breathable Editorial Header (< md) */}
          <div className="space-y-4 md:hidden">
            {topToolbar}

            <div className="flex items-start gap-4">
              <div className="border-border/80 bg-surface-elevated relative aspect-2/3 w-24 shrink-0 overflow-hidden rounded-xl border shadow-md sm:w-28">
                <Image
                  src={coverSrc}
                  alt={`Cover for ${item.title}`}
                  fill
                  className="object-cover"
                  sizes="112px"
                  priority
                  unoptimized
                />
              </div>

              <div className="min-w-0 flex-1 space-y-2 pt-0.5">
                <div className="space-y-0.5">
                  <h1 className="font-display text-heading text-xl leading-snug font-bold tracking-tight sm:text-2xl">
                    {item.title}
                  </h1>
                  {item.original_title && item.original_title !== item.title && (
                    <p className="text-muted truncate text-xs italic">{item.original_title}</p>
                  )}
                </div>

                {creatorNodes && (
                  <p className="text-muted text-xs [&>span]:text-left">{creatorNodes}</p>
                )}

                {(yearAndLength || item.isbn) && (
                  <p className="text-muted font-mono text-[11px]">
                    {[yearAndLength || null, item.isbn ? `ISBN ${item.isbn}` : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {statusPill}
                  {item.user_rating && (
                    <span className="text-primary inline-flex items-center gap-0.5 font-mono text-xs font-semibold">
                      <StarIcon sx={{ fontSize: 13 }} className="shrink-0" />
                      {formatRating(item.user_rating).split(" ")[0]}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {actionStrip}
          </div>

          {/* Desktop 2-Column Layout (md+) */}
          <div className="flex w-full flex-col items-start gap-6 md:flex-row md:gap-8 lg:gap-10">
            {/* Left Fixed Sidebar: Placeholder reserves column width while aside stays pinned to viewport */}
            <div className="hidden shrink-0 md:block md:w-60 lg:w-64">
              <aside className="fixed top-[5.5rem] z-20 flex w-60 flex-col gap-3 lg:w-64">
              <div className="border-border bg-surface-elevated shadow-card relative aspect-2/3 w-full shrink-0 overflow-hidden rounded-xl border">
                <Image
                  src={coverSrc}
                  alt={`Cover for ${item.title}`}
                  fill
                  className="object-cover"
                  sizes="(max-width: 1024px) 240px, 256px"
                  priority
                  unoptimized
                />
              </div>

              {/* Structured Linear-Style Properties Card */}
              <div className="border-border bg-surface shadow-card divide-border-subtle shrink-0 divide-y overflow-hidden rounded-xl border text-xs">
                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                  <span className="text-muted font-medium">Status</span>
                  <div className="flex items-center gap-1.5">
                    {statusPill}
                    <Badge className={TYPE_COLORS[item.type]}>{TYPE_LABELS[item.type]}</Badge>
                  </div>
                </div>

                {item.user_rating && (
                  <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                    <span className="text-muted font-medium">Rating</span>
                    <div className="flex items-center gap-1.5">
                      <div className="flex items-center text-primary">
                        {[1, 2, 3, 4, 5].map((s) => (
                          <StarIcon
                            key={s}
                            sx={{ fontSize: 13 }}
                            className={
                              s <= Math.round(item.user_rating || 0)
                                ? "text-primary"
                                : "text-muted/25"
                            }
                          />
                        ))}
                      </div>
                      <span className="text-foreground font-mono text-[11px] font-semibold">
                        {formatRating(item.user_rating)}
                      </span>
                    </div>
                  </div>
                )}

                {yearAndLength && (
                  <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <span className="text-muted shrink-0 font-medium">
                      {item.release_year ? "Year" : "Length"}
                    </span>
                    <span className="text-foreground font-mono text-[11px]">{yearAndLength}</span>
                  </div>
                )}

                {creatorNodes && (
                  <div className="flex items-start justify-between gap-3 px-3.5 py-2.5">
                    <span className="text-muted shrink-0 font-medium">{linkConfig.label}</span>
                    {creatorNodes}
                  </div>
                )}

                {item.type === "book" && item.isbn && (
                  <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <span className="text-muted shrink-0 font-medium">ISBN</span>
                    <span className="text-foreground font-mono text-[11px] select-all">
                      {item.isbn}
                    </span>
                  </div>
                )}

                {unifiedTags.length > 0 && <div className="p-3">{renderTags()}</div>}
              </div>

              {actionStrip}
              </aside>
            </div>

            {/* Right Main Column */}
            <div className="flex w-full min-w-0 flex-1 flex-col gap-6">
              {/* Desktop Editorial Title Header (Toolbar above Title inside right div) */}
              <div className="hidden space-y-4 md:block">
                {topToolbar}
                <div className="space-y-1">
                  <h1 className="font-display text-heading text-3xl leading-tight font-bold tracking-tight lg:text-4xl">
                    {item.title}
                  </h1>
                  {item.original_title && item.original_title !== item.title && (
                    <h2 className="text-muted text-sm italic">{item.original_title}</h2>
                  )}
                </div>
              </div>

              {/* Interactive Book Reading Hub */}
              {item.type === "book" && (
                <BookProgressPanel
                  item={item}
                  status={currentStatus}
                  onStatusChange={setCurrentStatus}
                />
              )}

              {/* Interactive Series Progress & Up Next Card */}
              {item.type === "series" && (
                <SeriesUpNextCard
                  item={item}
                  status={currentStatus}
                  onStatusChange={setCurrentStatus}
                />
              )}

              {/* Tabs Navigation */}
              <div className="border-border flex gap-6 border-b">
                <button
                  onClick={() => setActiveTab("overview")}
                  className={`relative -mb-px cursor-pointer border-b-2 pb-3 text-xs font-semibold transition-all ${
                    activeTab === "overview"
                      ? "text-primary border-primary z-10 font-bold"
                      : "text-muted hover:text-foreground hover:border-primary/40 border-transparent"
                  }`}
                >
                  {item.type === "recipe" ? "Recipe Details" : "Overview"}
                </button>
                {item.type === "book" && (
                  <button
                    onClick={() => setActiveTab("journal")}
                    className={`relative -mb-px inline-flex cursor-pointer items-center gap-1.5 border-b-2 pb-3 text-xs font-semibold transition-all ${
                      activeTab === "journal"
                        ? "text-primary border-primary z-10 font-bold"
                        : "text-muted hover:text-foreground hover:border-primary/40 border-transparent"
                    }`}
                  >
                    <span>Journal</span>
                    {item.reading_sessions && item.reading_sessions.length > 0 && (
                      <span className="bg-primary/15 text-primary rounded-full px-1.5 py-0.5 font-mono text-[10px] leading-none font-bold">
                        {item.reading_sessions.length}
                      </span>
                    )}
                  </button>
                )}
                {item.type === "series" && (
                  <button
                    onClick={() => setActiveTab("episodes")}
                    className={`relative -mb-px inline-flex cursor-pointer items-center gap-1.5 border-b-2 pb-3 text-xs font-semibold transition-all ${
                      activeTab === "episodes"
                        ? "text-primary border-primary z-10 font-bold"
                        : "text-muted hover:text-foreground hover:border-primary/40 border-transparent"
                    }`}
                  >
                    <span>Episodes</span>
                    {seriesTotalEpisodes > 0 && (
                      <span className="bg-primary/15 text-primary rounded-full px-1.5 py-0.5 font-mono text-[10px] leading-none font-bold">
                        {item.episodes_seen || 0}/{seriesTotalEpisodes}
                      </span>
                    )}
                  </button>
                )}
                <button
                  onClick={() => setActiveTab("progress")}
                  className={`relative -mb-px cursor-pointer border-b-2 pb-3 text-xs font-semibold transition-all ${
                    activeTab === "progress"
                      ? "text-primary border-primary z-10 font-bold"
                      : "text-muted hover:text-foreground hover:border-primary/40 border-transparent"
                  }`}
                >
                  Details &amp; Review
                </button>
              </div>

              {/* Tab Content */}
              <div>
                {activeTab === "overview" && (
                  <div className="space-y-6">
                    {/* Personal Review (full width before Synopsis / Ingredients) */}
                    {reviewCard}

                    {/* Synopsis */}
                    {item.synopsis && (
                      <div className="border-border bg-surface shadow-card rounded-xl border p-5">
                        <div className="mb-2.5 flex items-baseline gap-2">
                          <h3 className="text-heading text-sm font-semibold">Synopsis</h3>
                          <span className="font-handwriting text-accent text-lg leading-none select-none">
                            storyline
                          </span>
                        </div>
                        <div className="text-foreground/90 max-w-3xl text-sm leading-relaxed [overflow-wrap:anywhere]">
                          <ReactMarkdown
                            components={{
                              p: (props) => <p className="mb-3.5 last:mb-0" {...props} />,
                              strong: (props) => (
                                <strong className="text-foreground font-bold" {...props} />
                              ),
                              em: (props) => <em className="text-primary italic" {...props} />,
                              br: (props) => <br {...props} />,
                            }}
                          >
                            {formatSynopsis(item.synopsis)}
                          </ReactMarkdown>
                        </div>
                      </div>
                    )}

                    {/* Interactive Recipe Cooking Checklist */}
                    {item.type === "recipe" && <RecipeKitchenSection item={item} />}

                    {/* Mobile Tags (kept out of the hero so the top breathes) */}
                    {unifiedTags.length > 0 && (
                      <div className="md:hidden">{renderTags()}</div>
                    )}

                    {/* External Links */}
                    {hasExternalLinks && (
                      <div className="flex flex-wrap gap-2">
                        {item.tmdb_id && (
                          <a
                            href={`https://www.themoviedb.org/${item.type === "movie" ? "movie" : "tv"}/${item.tmdb_id}`}
                            target="_blank"
                            rel="noreferrer"
                            className="bg-surface border-border hover:border-primary/40 text-muted hover:text-primary inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium shadow-2xs transition-colors"
                          >
                            TMDB
                            <OpenInNewIcon sx={{ fontSize: 13 }} />
                          </a>
                        )}
                        {item.google_books_id && (() => {
                          const isOl =
                            item.google_books_id.startsWith("/works/") ||
                            item.google_books_id.startsWith("OL")
                          const href = isOl
                            ? `https://openlibrary.org${
                                item.google_books_id.startsWith("/")
                                  ? item.google_books_id
                                  : `/works/${item.google_books_id}`
                              }`
                            : `https://books.google.com/books?id=${item.google_books_id}`
                          return (
                            <a
                              href={href}
                              target="_blank"
                              rel="noreferrer"
                              className="bg-surface border-border hover:border-primary/40 text-muted hover:text-primary inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium shadow-2xs transition-colors"
                            >
                              {isOl ? "OpenLibrary" : "Google Books"}
                              <OpenInNewIcon sx={{ fontSize: 13 }} />
                            </a>
                          )
                        })()}
                        {item.goodreads_id && (
                          <a
                            href={`https://www.goodreads.com/book/show/${item.goodreads_id}`}
                            target="_blank"
                            rel="noreferrer"
                            className="bg-surface border-border hover:border-primary/40 text-muted hover:text-primary inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium shadow-2xs transition-colors"
                          >
                            Goodreads
                            <OpenInNewIcon sx={{ fontSize: 13 }} />
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {activeTab === "journal" && item.type === "book" && (
                  <div className="animate-fade-in">
                    <BookReadingJournal item={item} />
                  </div>
                )}

                {activeTab === "episodes" && item.type === "series" && (
                  <div className="animate-fade-in">
                    <SeriesEpisodeTracker
                      item={item}
                      status={currentStatus}
                      onStatusChange={setCurrentStatus}
                    />
                  </div>
                )}

                {activeTab === "progress" && (
                  <div className="animate-fade-in">
                    <ProgressLogger
                      item={item}
                      status={currentStatus}
                      onStatusChange={setCurrentStatus}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </article>
    </ViewTransition>
  )
}
