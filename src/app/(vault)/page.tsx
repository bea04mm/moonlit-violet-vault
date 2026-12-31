/**
 * Main vault home page — leads with active watching/reading items,
 * followed by Favorites, Recently Added poster shelf, and a quiet collection summary.
 *
 * @packageDocumentation
 */
export const dynamic = "force-dynamic"
import { Suspense, ViewTransition } from "react"
import type { Metadata } from "next"
import Link from "next/link"
import {
  computeVaultStats,
  getInProgressData,
  getDashboardShelfData,
} from "@/lib/services/mediaService"
import { MediaGrid } from "@/components/media/MediaGrid"
import { MediaCard } from "@/components/media/MediaCard"
import { MediaCardSkeleton, Skeleton } from "@/components/ui/Skeleton"
import { PageHeader } from "@/components/layout/PageHeader"
import { FavoritesCarousel } from "@/components/media/FavoritesCarousel"
import { DailySuggestions } from "@/components/media/DailySuggestions"
import {
  hasAiredUnwatchedEpisode,
  isSeriesWaiting,
  getLastModifiedTime,
} from "@/lib/utils/formatters"
import ArrowForwardIcon from "@mui/icons-material/ArrowForward"

export const metadata: Metadata = {
  title: "Vault",
  description: "Personal media journal for movies, series, books, and recipes.",
}

function SectionTitle({ id, title, note }: { id: string; title: string; note: string }) {
  return (
    <div className="mb-3.5 flex flex-wrap items-baseline gap-2.5">
      <h2 id={id} className="font-display text-heading text-lg font-semibold tracking-tight">
        {title}
      </h2>
      <span className="font-handwriting text-accent -rotate-1 text-xl leading-none select-none">
        {note}
      </span>
    </div>
  )
}

function InProgressSkeleton() {
  return (
    <ViewTransition exit="vault-skeleton">
      <section aria-label="Loading active items">
        <div className="mb-3.5 flex items-baseline gap-2.5">
          <Skeleton className="h-6 w-28" />
          <Skeleton className="h-5 w-32" />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[...Array(6)].map((_, index) => (
            <div
              key={index}
              className="border-border bg-surface flex items-center gap-3.5 rounded-xl border p-3"
            >
              <Skeleton className="h-20 w-14 shrink-0 rounded-lg" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-16" />
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
                <Skeleton className="h-1 w-full rounded-full" />
              </div>
              <Skeleton className="h-8 w-8 shrink-0 rounded-lg" />
            </div>
          ))}
        </div>
      </section>
    </ViewTransition>
  )
}

function DashboardShelvesSkeleton() {
  return (
    <ViewTransition exit="vault-skeleton">
      <div className="space-y-10">
        <section aria-label="Loading fresh picks">
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-baseline gap-2.5">
              <Skeleton className="h-6 w-28" />
              <Skeleton className="h-5 w-28" />
            </div>
            <div className="flex items-center gap-2">
              <Skeleton className="h-8 w-24 rounded-xl" />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[...Array(8)].map((_, index) => (
              <div
                key={index}
                className="border-border bg-surface flex flex-col justify-between gap-3 rounded-xl border p-3"
              >
                <div className="flex items-start gap-3.5">
                  <Skeleton className="h-24 w-16 shrink-0 rounded-lg" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-3.5 w-16" />
                    <Skeleton className="h-4 w-4/5" />
                    <Skeleton className="h-3 w-full" />
                    <Skeleton className="h-3 w-3/4" />
                  </div>
                </div>
                <Skeleton className="h-7 w-full rounded-lg" />
              </div>
            ))}
          </div>
        </section>

        <section aria-label="Loading favorites">
          <div className="mb-3.5 flex items-baseline gap-2.5">
            <Skeleton className="h-6 w-24" />
            <Skeleton className="h-5 w-28" />
          </div>
          <div className="overflow-hidden">
            <div className="flex justify-center gap-4 pt-1 pb-2">
              {[...Array(7)].map((_, index) => (
                <div key={index} className="w-[42vw] shrink-0 sm:w-40 md:w-44">
                  <MediaCardSkeleton />
                </div>
              ))}
            </div>
          </div>
        </section>

        <section aria-label="Loading recently added">
          <div className="mb-3.5 flex items-baseline gap-2.5">
            <Skeleton className="h-6 w-32" />
            <Skeleton className="h-5 w-28" />
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
            {[...Array(5)].map((_, index) => (
              <div key={index} className={index === 4 ? "hidden xl:block" : ""}>
                <MediaCardSkeleton />
              </div>
            ))}
          </div>
        </section>
      </div>
    </ViewTransition>
  )
}

async function InProgressSection() {
  const { watchingItems, readingItems, watchedSeries } = await getInProgressData()
  const activeWatching = watchingItems.filter((i) => !isSeriesWaiting(i))
  const newlyAiredWatching = watchedSeries.filter((i) => hasAiredUnwatchedEpisode(i))
  const inProgressItems = [...activeWatching, ...newlyAiredWatching, ...readingItems]
    .sort((a, b) => getLastModifiedTime(b) - getLastModifiedTime(a) || a.id.localeCompare(b.id))
    .slice(0, 6)

  return (
    <ViewTransition enter="vault-content" default="none">
      <section aria-labelledby="in-progress-heading">
        <SectionTitle id="in-progress-heading" title="In Progress" note="currently in rotation" />

        {inProgressItems.length === 0 ? (
          <div className="border-border bg-surface/60 rounded-xl border px-6 py-8 text-center">
            <p className="font-handwriting text-accent text-2xl select-none">
              nothing queued right now
            </p>
            <p className="text-muted mt-1 text-xs">
              Mark a movie, series, or book as watching or reading to keep it handy here.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {inProgressItems.map((item, index) => (
              <MediaCard key={item.id} item={item} variant="focus" priority={index < 3} />
            ))}
          </div>
        )}
      </section>
    </ViewTransition>
  )
}

async function DashboardShelvesSection() {
  const { summaryRows, favoriteItems, recentItems } = await getDashboardShelfData()
  const stats = computeVaultStats(summaryRows)
  const existingTitles = summaryRows.map((i) => i.title)
  const tasteHints = favoriteItems.flatMap((i) => i.genres ?? []).slice(0, 10)

  return (
    <ViewTransition enter="vault-content" default="none">
      <div className="space-y-10">
        {/* Daily AI Suggestions */}
        <DailySuggestions existingTitles={existingTitles} tasteHints={tasteHints} />

        {/* Favorites */}
        <section aria-labelledby="favorites-heading">
          <SectionTitle id="favorites-heading" title="Favorites" note="all-time picks" />
          {favoriteItems.length === 0 ? (
            <div className="text-muted bg-surface/60 border-border rounded-xl border p-8 text-center text-xs">
              <span className="font-handwriting text-accent block text-2xl select-none">
                no favorites yet
              </span>
              Add favorite movies, series, books, or recipes to pin them to this shelf.
            </div>
          ) : (
            <FavoritesCarousel items={favoriteItems} />
          )}
        </section>

        {/* Recently Added */}
        <section aria-labelledby="recent-heading">
          <SectionTitle id="recent-heading" title="Recently Added" note="fresh on the shelf" />
          <MediaGrid
            items={recentItems}
            emptyMessage="Vault is empty. Import from Goodreads or add something!"
            className="[&>*:nth-child(n+5)]:hidden xl:[&>*:nth-child(n+5)]:block"
          />
        </section>

        {/* Quiet Editorial Index Footer */}
        <footer className="border-border-subtle text-muted flex flex-wrap items-center justify-between gap-3 border-t pt-5 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px]">
            <Link href="/movies" className="hover:text-foreground transition-colors">
              <strong className="text-heading font-semibold">{stats.totalMovies}</strong> movies (
              {stats.watchedMovies} watched)
            </Link>
            <span className="opacity-35">·</span>
            <Link href="/series" className="hover:text-foreground transition-colors">
              <strong className="text-heading font-semibold">{stats.totalSeries}</strong> series
            </Link>
            <span className="opacity-35">·</span>
            <Link href="/books" className="hover:text-foreground transition-colors">
              <strong className="text-heading font-semibold">{stats.totalBooks}</strong> books (
              {stats.readBooks} read)
            </Link>
            <span className="opacity-35">·</span>
            <Link href="/recipes" className="hover:text-foreground transition-colors">
              <strong className="text-heading font-semibold">{stats.totalRecipes}</strong> recipes (
              {stats.cookedRecipes} cooked)
            </Link>
          </div>
          <Link
            href="/analytics"
            className="text-primary hover:text-primary-hover inline-flex items-center gap-1 text-xs font-medium transition-colors"
          >
            <span>Analytics &amp; Wrapped</span>
            <ArrowForwardIcon sx={{ fontSize: 13 }} />
          </Link>
        </footer>
      </div>
    </ViewTransition>
  )
}

/**
 * Renders the main Dashboard page with independent Suspense boundaries so
 * above-the-fold In Progress items stream in before lower shelves finish loading.
 */
export default function DashboardPage() {
  return (
    <div className="space-y-8">
      <PageHeader
        title="Vault"
        accent="personal shelf"
        description="Movies, series, books, and recipes in one place."
      />
      <div className="space-y-10">
        <Suspense fallback={<InProgressSkeleton />}>
          <InProgressSection />
        </Suspense>
        <Suspense fallback={<DashboardShelvesSkeleton />}>
          <DashboardShelvesSection />
        </Suspense>
      </div>
    </div>
  )
}
