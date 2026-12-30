/**
 * Reusable animated placeholder components for loading states.
 *
 * @packageDocumentation
 */
import { ViewTransition } from "react"
import { PageHeader } from "@/components/layout/PageHeader"
import type { MediaType } from "@/lib/supabase/database.types"

/**
 * The properties available to customize a generic Skeleton.
 */
export interface SkeletonProps {
  className?: string
}

/**
 * A basic generic loading placeholder with a subtle violet pulsing animation.
 *
 * @param props - Customization properties.
 * @param props.className - Tailwind classes to specify width, height, and overrides.
 */
export function Skeleton({ className = "" }: SkeletonProps) {
  return (
    <div
      className={`border-border-subtle bg-surface-elevated/80 animate-skeleton rounded-lg border ${className}`}
      aria-hidden="true"
    />
  )
}

/**
 * Animated loading skeleton — used in Suspense fallbacks.
 */
export function MediaCardSkeleton() {
  return (
    <div className="flex flex-col">
      <Skeleton className="aspect-2/3 w-full rounded-xl" />
      <div className="mt-2.5 space-y-1.5 px-0.5">
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-3.5 w-3/5" />
      </div>
    </div>
  )
}

/**
 * Animated loading skeleton for a compact list-row media card.
 */
export function MediaCardRowSkeleton() {
  return (
    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <Skeleton className="h-12 w-8 shrink-0 rounded" />
        <div className="min-w-0 space-y-1.5">
          <Skeleton className="h-4 w-48 max-w-full" />
          <Skeleton className="h-3 w-32 max-w-full" />
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <Skeleton className="hidden h-5 w-16 rounded sm:block" />
        <Skeleton className="h-7 w-7 rounded-md" />
      </div>
    </div>
  )
}

/**
 * Suspense fallback skeleton matching the Franchises Hub layout.
 */
export function FranchisesIndexSkeleton() {
  return (
    <ViewTransition exit="vault-skeleton">
      <div className="space-y-8 pb-16" aria-label="Loading franchises">
        <PageHeader
          title="Franchises"
          accent="watchlists"
          description="Chronological viewing checklists linked to my vault."
          action={<Skeleton className="h-9 w-36 shrink-0 rounded-xl" />}
        />

        <div className="border-border-subtle flex flex-wrap items-center justify-between gap-3 border-b pb-3">
          <div className="flex flex-wrap items-center gap-4">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-4 w-28" />
          </div>
          <div className="flex items-center gap-4">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-4 w-16" />
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Skeleton className="h-10 w-full rounded-xl sm:flex-1" />
          <Skeleton className="h-10 w-44 shrink-0 rounded-xl" />
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {[...Array(6)].map((_, i) => (
            <div
              key={i}
              className="bg-surface border-border flex flex-col justify-between rounded-xl border p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <Skeleton className="h-5 w-3/4" />
                    <Skeleton className="h-5 w-1/2" />
                  </div>
                  <div className="flex items-center gap-1">
                    <Skeleton className="h-6 w-6 rounded-sm" />
                    <Skeleton className="h-6 w-6 rounded-sm" />
                  </div>
                </div>
                <Skeleton className="mt-2 h-3 w-full" />
                <Skeleton className="mt-1.5 h-3 w-2/3" />
                <div className="mt-4 flex items-center gap-1.5 py-1">
                  {[...Array(5)].map((_, j) => (
                    <Skeleton key={j} className="h-16 w-11 shrink-0 rounded-md" />
                  ))}
                </div>
              </div>
              <div className="border-border/50 mt-5 space-y-3 border-t pt-3">
                <div className="flex items-center justify-between">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-3 w-16" />
                </div>
                <Skeleton className="h-1.5 w-full rounded-full" />
                <div className="flex items-center justify-between pt-1">
                  <Skeleton className="h-3 w-14" />
                  <Skeleton className="h-3 w-24" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </ViewTransition>
  )
}

/**
 * Suspense fallback skeleton matching an individual franchise checklist dashboard.
 */
export function FranchiseDetailSkeleton() {
  return (
    <ViewTransition exit="vault-skeleton">
      <div className="space-y-6 pb-16" aria-label="Loading franchise checklist">
        <div className="flex items-center justify-between">
          <Skeleton className="h-8 w-32 rounded-xl" />
          <div className="flex items-center gap-2">
            <Skeleton className="h-8 w-28 rounded-lg" />
            <Skeleton className="h-8 w-32 rounded-lg" />
          </div>
        </div>

        <div className="border-border mb-6 flex flex-col justify-between gap-4 border-b pb-4 lg:flex-row lg:items-end">
          <div className="space-y-1.5">
            <div className="flex items-baseline gap-2.5 pt-1">
              <Skeleton className="h-9 w-72 max-w-full rounded-xl sm:h-10" />
              <Skeleton className="h-5 w-16 rounded-md" />
            </div>
            <Skeleton className="h-4 w-96 max-w-full" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Skeleton className="h-8 w-32 rounded-xl" />
            <Skeleton className="h-8 w-36 rounded-xl" />
            <Skeleton className="h-8 w-28 rounded-xl" />
            <Skeleton className="h-8 w-24 rounded-xl" />
          </div>
        </div>

        <div className="border-border bg-surface rounded-xl border p-4 sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-2.5">
              <Skeleton className="h-8 w-16 sm:h-9" />
              <Skeleton className="h-4 w-36" />
            </div>
            <div className="flex items-center gap-4">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-4 w-20" />
            </div>
          </div>
          <Skeleton className="mt-3 h-2 w-full rounded-full" />
        </div>

        <div className="bg-surface border-border space-y-4 rounded-2xl border p-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <Skeleton className="h-9 w-full rounded-xl sm:w-80" />
            <Skeleton className="h-9 w-64 rounded-xl" />
          </div>
          <div className="border-border flex flex-wrap items-center justify-between gap-3 border-t pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <Skeleton className="h-8 w-72 rounded-xl" />
              <Skeleton className="h-8 w-56 rounded-xl" />
              <Skeleton className="h-8 w-24 rounded-xl" />
            </div>
            <div className="flex items-center gap-2">
              <Skeleton className="h-8 w-24 rounded-xl" />
              <Skeleton className="h-8 w-24 rounded-xl" />
            </div>
          </div>
        </div>

        <div className="bg-surface border-border overflow-hidden rounded-2xl border">
          <div className="border-border bg-background/70 flex items-center justify-between border-b px-4 py-3 sm:px-5">
            <Skeleton className="h-4 w-32" />
            <div className="flex shrink-0 items-center gap-2.5 sm:gap-4">
              <Skeleton className="h-4 w-14 sm:w-28" />
              <Skeleton className="hidden h-4 sm:block sm:w-16" />
              <Skeleton className="h-4 w-10" />
              <Skeleton className="h-4 w-14" />
            </div>
          </div>
          <div className="divide-border divide-y">
            {[...Array(7)].map((_, i) => (
              <div key={i} className="flex items-center justify-between px-4 py-3.5 sm:px-5">
                <div className="flex min-w-0 flex-1 items-center gap-3.5 pr-3">
                  <Skeleton className="h-3 w-6 shrink-0" />
                  <Skeleton className="hidden h-11 w-7.5 shrink-0 rounded-sm sm:block" />
                  <div className="space-y-2">
                    <Skeleton className="h-4 w-48 sm:w-64" />
                    <div className="flex items-center gap-2">
                      <Skeleton className="h-4 w-28 rounded-md" />
                      <Skeleton className="h-3 w-20" />
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2.5 sm:gap-4">
                  <div className="flex w-14 justify-center sm:w-28">
                    <Skeleton className="h-5 w-14 rounded-md sm:w-20" />
                  </div>
                  <Skeleton className="hidden h-4 sm:block sm:w-16" />
                  <div className="flex w-10 justify-center">
                    <Skeleton className="h-6 w-6 rounded-lg" />
                  </div>
                  <div className="flex w-14 justify-end gap-1">
                    <Skeleton className="h-6 w-6 rounded-md" />
                    <Skeleton className="h-6 w-6 rounded-md" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </ViewTransition>
  )
}

/**
 * Suspense fallback skeleton matching the Analytics dashboard layout.
 */
export function AnalyticsSkeleton() {
  return (
    <ViewTransition exit="vault-skeleton">
      <div className="space-y-6" aria-label="Loading analytics">
        {/* Vault Wrapped Launcher */}
        <div className="bg-surface border-border flex items-center justify-between rounded-xl border p-5 sm:p-6">
          <div className="space-y-2">
            <div className="flex items-baseline gap-2">
              <Skeleton className="h-7 w-48 sm:h-8" />
              <Skeleton className="h-4 w-24" />
            </div>
            <Skeleton className="h-4 w-80 max-w-full" />
          </div>
          <Skeleton className="hidden h-9 w-9 shrink-0 rounded-full sm:block" />
        </div>

        {/* Time Invested */}
        <section className="pt-2">
          <Skeleton className="mb-3 h-5 w-28" />
          <div className="border-border bg-surface divide-border grid grid-cols-2 divide-x divide-y rounded-xl border sm:grid-cols-4 sm:divide-y-0">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="flex flex-col justify-between p-4">
                <div className="mb-2 flex items-center justify-between">
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-5 w-5 rounded-md" />
                </div>
                <Skeleton className="h-8 w-14" />
              </div>
            ))}
          </div>
        </section>

        {/* Distributions */}
        <section>
          <Skeleton className="mt-6 mb-3 h-5 w-28" />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {[...Array(2)].map((_, i) => (
              <div
                key={i}
                className="bg-surface border-border flex flex-col justify-between rounded-xl border p-5"
              >
                <div>
                  <Skeleton className="mb-4 h-4 w-36" />
                  <div className="flex h-60 items-center justify-center">
                    {i === 0 ? (
                      <Skeleton className="h-40 w-40 rounded-full" />
                    ) : (
                      <div className="flex h-44 w-full items-end justify-around gap-3 px-4">
                        {["h-24", "h-36", "h-16", "h-28", "h-12"].map((heightClass, j) => (
                          <Skeleton key={j} className={`${heightClass} w-10 rounded-t-md`} />
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <div className="border-border-subtle mt-3 flex flex-wrap justify-center gap-3 border-t pt-3">
                  {[...Array(4)].map((_, j) => (
                    <Skeleton key={j} className="h-4 w-16" />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Pace & Ratings */}
        <section>
          <Skeleton className="mt-6 mb-3 h-5 w-32" />
          <div className="border-border bg-surface divide-border grid grid-cols-2 divide-x divide-y rounded-xl border sm:grid-cols-4 sm:divide-y-0">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="flex flex-col justify-between p-4">
                <div className="mb-2 flex items-center justify-between">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-5 w-5 rounded-md" />
                </div>
                <Skeleton className="h-8 w-16" />
              </div>
            ))}
          </div>
        </section>

        {/* Taste & Activity */}
        <section>
          <Skeleton className="mt-6 mb-3 h-5 w-32" />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="bg-surface border-border space-y-4 rounded-xl border p-5">
              <Skeleton className="h-4 w-40" />
              <div className="flex h-48 items-end justify-around gap-2 px-2">
                {["h-20", "h-32", "h-14", "h-36", "h-24", "h-28"].map((h, j) => (
                  <Skeleton key={j} className={`${h} w-7 rounded-t-md`} />
                ))}
              </div>
            </div>
            {[...Array(2)].map((_, i) => (
              <div key={i} className="bg-surface border-border space-y-3 rounded-xl border p-5">
                <Skeleton className="h-4 w-36" />
                <div className="space-y-2.5 pt-1">
                  {[...Array(5)].map((_, j) => (
                    <Skeleton key={j} className="h-7 w-full rounded-lg" />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </ViewTransition>
  )
}

/**
 * Loading skeleton matching the interactive Book Reading Hub card.
 */
export function BookProgressHubSkeleton() {
  return (
    <div className="border-border bg-surface shadow-card overflow-hidden rounded-2xl border">
      <div className="space-y-3.5 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-3.5 w-36" />
          <Skeleton className="h-3.5 w-24" />
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-3">
            <Skeleton className="h-9 w-16" />
            <Skeleton className="h-4 w-24" />
          </div>
          <Skeleton className="h-3.5 w-20" />
        </div>
        <Skeleton className="h-2.5 w-full rounded-full" />
      </div>
      <div className="border-border-subtle bg-surface-elevated/40 flex flex-wrap items-center justify-between gap-2.5 border-t px-4 py-3 sm:px-5">
        <div className="flex items-center gap-1.5">
          <Skeleton className="h-8.5 w-44 rounded-xl" />
          <Skeleton className="h-8.5 w-14 rounded-xl" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-8.5 w-20 rounded-xl" />
          <Skeleton className="h-8.5 w-20 rounded-xl" />
        </div>
      </div>
    </div>
  )
}

/**
 * Loading skeleton matching the Book Reading Journal timeline.
 */
export function BookJournalSkeleton() {
  return (
    <div className="border-border relative ml-3 space-y-4 border-l">
      {[...Array(3)].map((_, i) => (
        <div key={i} className="relative pl-6">
          <div className="bg-surface-elevated border-border absolute top-3.5 -left-1.25 h-2.5 w-2.5 rounded-full border" />
          <div className="bg-surface border-border space-y-2 rounded-xl border p-3.5">
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-4 w-32" />
              <div className="flex items-center gap-1.5">
                <Skeleton className="h-5 w-16 rounded-full" />
                <Skeleton className="h-5 w-12 rounded-full" />
              </div>
            </div>
            <Skeleton className="h-3.5 w-4/5" />
          </div>
        </div>
      ))}
    </div>
  )
}

/**
 * Loading skeleton matching the Series Progress & Up Next hero card.
 */
export function SeriesUpNextSkeleton() {
  return (
    <div className="border-border bg-surface shadow-card overflow-hidden rounded-2xl border">
      <div className="space-y-3.5 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-3.5 w-32" />
          <Skeleton className="h-3.5 w-20" />
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-3">
            <Skeleton className="h-9 w-16" />
            <Skeleton className="h-4 w-28" />
          </div>
          <Skeleton className="h-3.5 w-24" />
        </div>
        <Skeleton className="h-2.5 w-full rounded-full" />
      </div>
      <div className="border-border-subtle bg-surface-elevated/40 flex items-center justify-between gap-3 border-t px-4 py-3 sm:px-5">
        <div className="flex flex-1 items-center gap-2.5">
          <Skeleton className="h-7 w-16 rounded-lg" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-4 w-44 max-w-full" />
            <Skeleton className="h-3 w-20" />
          </div>
        </div>
        <Skeleton className="h-8.5 w-28 shrink-0 rounded-xl" />
      </div>
    </div>
  )
}

/**
 * Loading skeleton matching the Series Episode Guide accordion.
 */
export function SeriesEpisodeTrackerSkeleton() {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-4 w-16" />
        </div>
        <div className="flex items-center gap-1.5">
          <Skeleton className="h-6.5 w-22 rounded-lg" />
          <Skeleton className="h-6.5 w-32 rounded-lg" />
        </div>
      </div>
      <div className="flex flex-col gap-3">
        {[...Array(3)].map((_, i) => (
          <div
            key={i}
            className="bg-surface/90 border-border flex items-center justify-between gap-3 rounded-2xl border px-4 py-3.5"
          >
            <div className="flex-1 space-y-2">
              <div className="flex items-center gap-2">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-5 w-16 rounded-lg" />
              </div>
              <Skeleton className="h-1.5 w-full max-w-52 rounded-full" />
            </div>
            <Skeleton className="h-6 w-14 rounded-lg" />
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * Loading skeleton matching MediaDetail across movies, series, books, and recipes
 * (compact side-by-side hero on mobile, sticky sidebar on desktop).
 */
export function MediaDetailSkeleton({ type = "series" }: { type?: MediaType } = {}) {
  const isBook = type === "book"
  const isSeries = type === "series"
  const isRecipe = type === "recipe"

  return (
    <ViewTransition exit="vault-skeleton">
      <div
        className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 pb-16 sm:px-6 md:pb-10"
        aria-label="Loading item details"
      >
        {/* Mobile Breathable Header Skeleton */}
        <div className="space-y-4 md:hidden">
          <div className="flex w-full items-center justify-between gap-2">
            <Skeleton className="h-8 w-20 rounded-lg" />
            <div className="flex items-center gap-2">
              {isRecipe && <Skeleton className="h-8 w-28 rounded-lg" />}
              <Skeleton className="h-8 w-24 rounded-lg" />
            </div>
          </div>
          <div className="flex items-start gap-4">
            <Skeleton className="aspect-2/3 w-24 shrink-0 rounded-xl sm:w-28" />
            <div className="min-w-0 flex-1 space-y-2 pt-0.5">
              <Skeleton className="h-6 w-4/5 rounded-lg" />
              <Skeleton className="h-3.5 w-32" />
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-6 w-24 rounded-full" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-9 flex-1 rounded-xl" />
            {!isRecipe && <Skeleton className="h-9 flex-1 rounded-xl" />}
            {!isRecipe && <Skeleton className="h-9 w-9 shrink-0 rounded-xl" />}
          </div>
        </div>

        <div className="flex w-full flex-col items-start gap-6 md:flex-row md:gap-8 lg:gap-10">
          {/* Desktop Sidebar Skeleton (Poster + Properties Sheet + Action Row) */}
          <div className="hidden shrink-0 flex-col gap-3.5 md:flex md:w-60 lg:w-64">
            <Skeleton className="aspect-2/3 w-full rounded-xl" />
            <div className="border-border bg-surface shadow-card divide-border-subtle divide-y overflow-hidden rounded-xl border">
              <div className="flex items-center justify-between px-3.5 py-2.5">
                <Skeleton className="h-3.5 w-12" />
                <Skeleton className="h-5 w-20 rounded-full" />
              </div>
              {!isRecipe && (
                <div className="flex items-center justify-between px-3.5 py-2.5">
                  <Skeleton className="h-3.5 w-10" />
                  <Skeleton className="h-3.5 w-24" />
                </div>
              )}
              <div className="flex items-center justify-between px-3.5 py-2.5">
                <Skeleton className="h-3.5 w-14" />
                <Skeleton className="h-3.5 w-28" />
              </div>
              {isBook && (
                <div className="flex items-center justify-between px-3.5 py-2.5">
                  <Skeleton className="h-3.5 w-10" />
                  <Skeleton className="h-3.5 w-24" />
                </div>
              )}
              <div className="flex flex-wrap gap-1.5 p-3">
                {[...Array(4)].map((_, i) => (
                  <Skeleton key={i} className="h-5 w-16 rounded-md" />
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Skeleton className="h-9 flex-1 rounded-xl" />
              {!isRecipe && <Skeleton className="h-9 flex-1 rounded-xl" />}
              {!isRecipe && <Skeleton className="h-9 w-9 shrink-0 rounded-xl" />}
            </div>
          </div>

          <div className="flex w-full min-w-0 flex-1 flex-col gap-6">
            <div className="hidden space-y-4 md:block">
              <div className="flex w-full items-center justify-between gap-2">
                <Skeleton className="h-8 w-20 rounded-lg" />
                <div className="flex items-center gap-2">
                  {isRecipe && <Skeleton className="h-8 w-28 rounded-lg" />}
                  <Skeleton className="h-8 w-24 rounded-lg" />
                </div>
              </div>
              <Skeleton className="h-10 w-3/4 rounded-xl" />
            </div>

            {isBook && <BookProgressHubSkeleton />}

            {isSeries && <SeriesUpNextSkeleton />}

            <div className="border-border flex gap-6 border-b pb-3">
              <Skeleton className="h-4 w-20" />
              {(isBook || isSeries) && <Skeleton className="h-4 w-24" />}
              <Skeleton className="h-4 w-28" />
            </div>

            {isRecipe ? (
              <div className="space-y-4">
                <div className="border-border bg-surface flex items-center justify-between gap-2 rounded-xl border px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <Skeleton className="h-4 w-20" />
                    <Skeleton className="h-5 w-16 rounded-md" />
                    <Skeleton className="h-5 w-16 rounded-md" />
                  </div>
                  <Skeleton className="h-7.5 w-24 rounded-lg" />
                </div>
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                  <div className="border-border bg-surface shadow-card space-y-2.5 rounded-xl border p-4 lg:col-span-5">
                    <Skeleton className="h-4 w-24" />
                    {[...Array(5)].map((_, i) => (
                      <Skeleton key={i} className="h-5 w-full rounded-md" />
                    ))}
                  </div>
                  <div className="border-border bg-surface shadow-card space-y-3 rounded-xl border p-4 lg:col-span-7">
                    <Skeleton className="h-4 w-28" />
                    {[...Array(4)].map((_, i) => (
                      <Skeleton key={i} className="h-10 w-full rounded-xl" />
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="border-border bg-surface shadow-card space-y-2.5 rounded-xl border p-5">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-3.5 w-full" />
                <Skeleton className="h-3.5 w-full" />
                <Skeleton className="h-3.5 w-4/5" />
              </div>
            )}
          </div>
        </div>
      </div>
    </ViewTransition>
  )
}

/**
 * Loading skeleton matching the recipe editor form.
 */
export function RecipeFormSkeleton() {
  return (
    <ViewTransition exit="vault-skeleton">
      <div className="mx-auto max-w-2xl space-y-5 py-2" aria-label="Loading recipe editor">
        <div className="border-border mb-5 space-y-2 border-b pb-3.5 sm:mb-6 sm:pb-4">
          <Skeleton className="h-8 w-44 rounded-xl sm:h-9" />
          <Skeleton className="h-3.5 w-72 max-w-full" />
        </div>
        <div className="bg-surface border-border space-y-5 rounded-xl border p-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Skeleton className="h-10 w-full rounded-xl" />
            <Skeleton className="h-10 w-full rounded-xl" />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Skeleton className="h-10 w-full rounded-xl" />
            <Skeleton className="h-10 w-full rounded-xl" />
            <Skeleton className="h-10 w-full rounded-xl" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-10 flex-1 rounded-xl" />
            <Skeleton className="h-10 w-24 shrink-0 rounded-xl" />
          </div>
          <Skeleton className="h-28 w-full rounded-xl" />
          <Skeleton className="h-32 w-full rounded-xl" />
          <div className="flex justify-end gap-2 pt-2">
            <Skeleton className="h-9 w-24 rounded-xl" />
            <Skeleton className="h-9 w-32 rounded-xl" />
          </div>
        </div>
      </div>
    </ViewTransition>
  )
}

/**
 * Loading skeleton matching the full-screen Vault Wrapped presentation intro.
 */
export function WrappedSkeleton() {
  return (
    <ViewTransition exit="vault-skeleton">
      <div
        className="flex min-h-[75vh] flex-col items-center justify-center space-y-6 px-6 py-8 text-center"
        aria-label="Loading Vault Wrapped"
      >
        <Skeleton className="h-16 w-16 rounded-xl" />
        <Skeleton className="h-12 w-72 rounded-xl" />
        <Skeleton className="h-4 w-80 max-w-full" />
        <Skeleton className="mt-4 h-10 w-40 rounded-lg" />
      </div>
    </ViewTransition>
  )
}
