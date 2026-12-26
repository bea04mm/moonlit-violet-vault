/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * @module
 *
 * Business-logic layer that sits between the repository and the UI.
 * This service orchestrates multiple repository calls, performs aggregations,
 * and computes derived data (analytics, vault stats, "Wrapped" summary).
 *
 * All functions here are async server-side functions — they call the media
 * repository which itself calls Supabase. Never import this file in Client Components;
 * use server actions in `lib/actions/` as the boundary instead.
 */

import { cache } from "react"
import {
  getMediaRepository,
  LIST_COLUMNS,
  type MediaFilters,
} from "@/lib/repositories/mediaRepository"
import { parseCreators } from "@/lib/utils/formatters"
import type { MediaItem } from "@/lib/supabase/database.types"

// ─── Dashboard Stats ──────────────────────────────────────────────────────────

/**
 * Aggregated counts shown on the main vault dashboard.
 * All fields are plain numbers so they can be safely passed as props to Client Components.
 */
export interface VaultStats {
  totalMovies: number
  totalSeries: number
  totalBooks: number
  totalRecipes: number
  watchedMovies: number
  readBooks: number
  cookedRecipes: number
  /**
   * Series + movies currently being watched.
   */
  currentlyWatching: number
  /**
   * Books currently being read.
   */
  currentlyReading: number
}

/**
 * Computes aggregated vault stats from a list of items with `type` and `status`.
 */
export function computeVaultStats(
  items: Pick<MediaItem, "type" | "status">[]
): VaultStats {
  let totalMovies = 0
  let totalSeries = 0
  let totalBooks = 0
  let totalRecipes = 0
  let watchedMovies = 0
  let readBooks = 0
  let cookedRecipes = 0
  let currentlyWatching = 0
  let currentlyReading = 0

  for (const item of items) {
    if (item.type === "movie") {
      totalMovies++
      if (item.status === "watched") watchedMovies++
    } else if (item.type === "series") {
      totalSeries++
    } else if (item.type === "book") {
      totalBooks++
      if (item.status === "read") readBooks++
    } else if (item.type === "recipe") {
      totalRecipes++
      if (item.status === "cooked") cookedRecipes++
    }

    if (item.status === "watching") currentlyWatching++
    if (item.status === "reading") currentlyReading++
  }

  return {
    totalMovies,
    totalSeries,
    totalBooks,
    totalRecipes,
    watchedMovies,
    readBooks,
    cookedRecipes,
    currentlyWatching,
    currentlyReading,
  }
}

/**
 * Business logic layer — sits between repositories and UI.
 * Handles aggregation, formatting helpers, and domain logic.
 */
export async function getVaultStats(): Promise<VaultStats> {
  const repo = await getMediaRepository()
  const allItems = await repo.findAll({ columns: "type, status" })
  return computeVaultStats(allItems)
}

/**
 * Fetches a list of media items based on filters.
 */
export async function getMediaList(filters?: MediaFilters): Promise<MediaItem[]> {
  /**
   * The repository instance used for data access.
   */
  const repo = await getMediaRepository()
  return repo.findAll(filters)
}

/**
 * Fetches a single media item by ID, deduplicated per server request via React `cache()`
 * so `generateMetadata` and the page component share a single DB query.
 */
export const getMediaItem = cache(async (id: string): Promise<MediaItem | null> => {
  const repo = await getMediaRepository()
  return repo.findById(id)
})

const PROGRESS_COLUMNS = `${LIST_COLUMNS}, season_progress`

/**
 * Fetches above-the-fold In Progress items (watching, reading, and watched series
 * with newly aired unwatched episodes) using a single repository client.
 */
export async function getInProgressData() {
  const repo = await getMediaRepository()
  const [watchingItems, readingItems, watchedSeries] = await Promise.all([
    repo.findAll({
      status: "watching",
      sortBy: "date_added",
      sortOrder: "desc",
      columns: PROGRESS_COLUMNS,
    }),
    repo.findAll({
      status: "reading",
      sortBy: "date_added",
      sortOrder: "desc",
      columns: LIST_COLUMNS,
    }),
    repo.findAll({ type: "series", status: "watched", columns: PROGRESS_COLUMNS }),
  ])

  return { watchingItems, readingItems, watchedSeries }
}

/**
 * Fetches lower dashboard shelves (stats summary, favorites, and recently added)
 * so they can stream independently after In Progress renders.
 */
export async function getDashboardShelfData() {
  const repo = await getMediaRepository()
  const [summaryRows, favoriteItems, recentItems] = await Promise.all([
    repo.findAll({ columns: "type, status, title" }),
    repo.findAll({
      isFavorite: true,
      sortBy: "date_added",
      sortOrder: "desc",
      columns: LIST_COLUMNS,
    }),
    repo.findAll({ sortBy: "date_added", sortOrder: "desc", limit: 5, columns: LIST_COLUMNS }),
  ])

  return { summaryRows, favoriteItems, recentItems }
}

/**
 * Aggregated analytics data.
 */
export interface AnalyticsData {
  timeInvested: {
    moviesHours: number
    seriesHours: number
    booksHours: number
    booksPages: number
  }
  paceSummary: {
    completedThisYear: number
    completedThisMonth: number
    avgRating: number | null
    readingPacePagesPerHour: number | null
    readingSessionsCount: number
  }
  monthlyCompletions: {
    month: string
    completed: number
  }[]
  topGenres: {
    name: string
    count: number
  }[]
  topCreators: {
    name: string
    role: string
    count: number
  }[]
  libraryDistribution: {
    name: string
    value: number
    fill: string
  }[]
  statusDistribution: {
    name: string
    value: number
    fill: string
  }[]
}

/**
 * Declaration for calculateSeriesWatchedMinutes.
 */
function calculateSeriesWatchedMinutes(item: MediaItem): number {
  if (item.season_progress && Object.values(item.season_progress).some((s: any) => s.episodes)) {
    /**
     * Declaration for mins.
     */
    let mins = 0
    Object.values(item.season_progress).forEach((season: any) => {
      if (season.episodes) {
        Object.values(season.episodes).forEach((ep: any) => {
          if (ep.watched) {
            mins += ep.runtime_minutes || item.runtime_minutes || 45
          }
        })
      }
    })
    return mins
  }
  // Fallback estimate
  const epRuntime = item.runtime_minutes || 45
  return (item.episodes_seen || 0) * epRuntime
}

/**
 * Builds all analytics data from the full vault in a single pass.
 * Aggregates time invested, library distribution, and status breakdown
 * for rendering in AnalyticsCharts.
 */
const ANALYTICS_COLUMNS =
  "type, status, runtime_minutes, season_progress, episodes_seen, pages_read, reading_time_minutes, reading_sessions, date_completed, genres, tags, author, director, user_rating"

export async function getAnalyticsData(): Promise<AnalyticsData> {
  const repo = await getMediaRepository()
  const allItems = await repo.findAll({ columns: ANALYTICS_COLUMNS })

  let moviesHours = 0
  let seriesHours = 0
  let booksPages = 0
  let booksHours = 0
  let timedPages = 0
  let timedMinutes = 0
  let readingSessionsCount = 0

  let totalMovies = 0
  let totalSeries = 0
  let totalBooks = 0
  let totalRecipes = 0

  let ratingSum = 0
  let ratingCount = 0
  let completedThisYear = 0
  let completedThisMonth = 0

  const now = new Date()
  const currentYear = now.getFullYear()
  const currentMonthKey = `${currentYear}-${String(now.getMonth() + 1).padStart(2, "0")}`

  const monthBuckets: { key: string; month: string; completed: number }[] = []
  for (let offset = 5; offset >= 0; offset--) {
    const d = new Date(currentYear, now.getMonth() - offset, 1)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
    const month = d.toLocaleDateString("en-US", { month: "short" })
    monthBuckets.push({ key, month, completed: 0 })
  }
  const monthBucketMap = new Map(monthBuckets.map((b) => [b.key, b]))

  const genreMap = new Map<string, { name: string; count: number }>()
  const creatorMap = new Map<string, { name: string; role: string; count: number }>()

  const statusMap: Record<string, number> = {
    Completed: 0,
    "In Progress": 0,
    "Plan to Watch/Read": 0,
    "Dropped / On Hold": 0,
  }

  allItems.forEach((item) => {
    // 1. Time Invested & Reading Pace
    if (item.type === "movie" && item.status === "watched") {
      moviesHours += (item.runtime_minutes || 120) / 60
    }
    if (item.type === "series") {
      seriesHours += calculateSeriesWatchedMinutes(item) / 60
    }
    if (item.type === "book") {
      booksPages += item.pages_read || 0
      booksHours += (item.reading_time_minutes || 0) / 60
      if (item.reading_time_minutes && item.reading_time_minutes > 0 && item.pages_read > 0) {
        timedPages += item.pages_read
        timedMinutes += item.reading_time_minutes
      }
      if (Array.isArray(item.reading_sessions)) {
        readingSessionsCount += item.reading_sessions.length
      }
    }

    // 2. Library Distribution
    if (item.type === "movie") totalMovies++
    if (item.type === "series") totalSeries++
    if (item.type === "book") totalBooks++
    if (item.type === "recipe") totalRecipes++

    // 3. Status Distribution & Completion Timeline
    const isCompleted = ["watched", "read", "cooked"].includes(item.status)
    if (isCompleted) statusMap["Completed"]++
    else if (["watching", "reading"].includes(item.status)) statusMap["In Progress"]++
    else if (["want_to_watch", "want_to_read", "want_to_cook"].includes(item.status))
      statusMap["Plan to Watch/Read"]++
    else statusMap["Dropped / On Hold"]++

    if (isCompleted && item.date_completed) {
      const ym = item.date_completed.slice(0, 7)
      if (ym.startsWith(String(currentYear))) completedThisYear++
      if (ym === currentMonthKey) completedThisMonth++
      const bucket = monthBucketMap.get(ym)
      if (bucket) bucket.completed++
    }

    // 4. Ratings
    if (item.user_rating && item.user_rating > 0) {
      const norm = item.user_rating > 5 ? item.user_rating / 2 : item.user_rating
      ratingSum += norm
      ratingCount++
    }

    // 5. Top Genres & Tags
    const itemSeenGenres = new Set<string>()
    for (const raw of [...(item.genres || []), ...(item.tags || [])]) {
      const clean = raw?.trim()
      if (!clean) continue
      const key = clean.toLowerCase()
      if (itemSeenGenres.has(key)) continue
      itemSeenGenres.add(key)
      const prev = genreMap.get(key)
      if (prev) prev.count++
      else genreMap.set(key, { name: clean, count: 1 })
    }

    // 6. Top Creators (Authors, Directors, Show Creators, Recipe Sources)
    const creatorRaw = item.author || item.director
    if (creatorRaw) {
      const role =
        item.type === "book"
          ? "Author"
          : item.type === "movie"
            ? "Director"
            : item.type === "series"
              ? "Creator"
              : "Source"
      for (const name of parseCreators(creatorRaw)) {
        const key = `${role}:${name.toLowerCase()}`
        const prev = creatorMap.get(key)
        if (prev) prev.count++
        else creatorMap.set(key, { name, role, count: 1 })
      }
    }
  })

  const topGenres = [...genreMap.values()].sort((a, b) => b.count - a.count).slice(0, 6)
  const topCreators = [...creatorMap.values()].sort((a, b) => b.count - a.count).slice(0, 6)

  return {
    timeInvested: {
      moviesHours: Math.round(moviesHours),
      seriesHours: Math.round(seriesHours),
      booksHours: Math.round(booksHours),
      booksPages,
    },
    paceSummary: {
      completedThisYear,
      completedThisMonth,
      avgRating: ratingCount > 0 ? Math.round((ratingSum / ratingCount) * 10) / 10 : null,
      readingPacePagesPerHour:
        timedMinutes > 0 && timedPages > 0 ? Math.round((timedPages / timedMinutes) * 60) : null,
      readingSessionsCount,
    },
    monthlyCompletions: monthBuckets.map(({ month, completed }) => ({ month, completed })),
    topGenres,
    topCreators,
    libraryDistribution: [
      { name: "Movies", value: totalMovies, fill: "var(--type-movie, #c084fc)" },
      { name: "Series", value: totalSeries, fill: "var(--type-series, #a5b4fc)" },
      { name: "Books", value: totalBooks, fill: "var(--type-book, #5eead4)" },
      { name: "Recipes", value: totalRecipes, fill: "var(--type-recipe, #f472b6)" },
    ].filter((d) => d.value > 0),
    statusDistribution: [
      {
        name: "Completed",
        value: statusMap["Completed"],
        fill: "var(--status-completed, #6ee7b7)",
      },
      {
        name: "In Progress",
        value: statusMap["In Progress"],
        fill: "var(--status-in-progress, #f9a8d4)",
      },
      {
        name: "Plan to",
        value: statusMap["Plan to Watch/Read"],
        fill: "var(--status-plan, #7dd3fc)",
      },
      {
        name: "Dropped/Hold",
        value: statusMap["Dropped / On Hold"],
        fill: "var(--status-on-hold, #c084fc)",
      },
    ].filter((d) => d.value > 0),
  }
}

/**
 * Data for the Vault Wrapped slideshow.
 */
export interface VaultWrappedData {
  year: number
  totalFinished: number
  moviesFinished: number
  seriesFinished: number
  booksFinished: number
  recipesFinished: number
  moviesHours: number
  seriesHours: number
  booksPages: number
  topGenres: { name: string; count: number }[]
  topItems: MediaItem[]
}

/**
 * Fetches and calculates stats for a given year Vault Wrapped.
 */
export async function getVaultWrappedStats(year: number): Promise<VaultWrappedData> {
  const repo = await getMediaRepository()
  const allItems = await repo.findAll({ columns: PROGRESS_COLUMNS })

  // For the sake of the portfolio presentation, we summarize all "completed" items.
  // In a real app with strict date_read columns, we would filter by `year`.
  const finishedItems = allItems.filter((item) =>
    ["watched", "read", "cooked"].includes(item.status)
  )

  /**
   * Total number of finished movies.
   */
  let moviesFinished = 0
  /**
   * Total number of finished series.
   */
  let seriesFinished = 0
  /**
   * Total number of finished books.
   */
  let booksFinished = 0
  /**
   * Total number of finished recipes.
   */
  let recipesFinished = 0

  /**
   * Declaration for moviesHours.
   */
  let moviesHours = 0
  /**
   * Declaration for seriesHours.
   */
  let seriesHours = 0
  /**
   * Declaration for booksPages.
   */
  let booksPages = 0

  /**
   * Map accumulating counts to determine top genres.
   */
  const genreCount: Record<string, number> = {}
  /**
   * Array collecting the user's top-rated or favorite items.
   */
  const topItems: MediaItem[] = []

  finishedItems.forEach((item) => {
    if (item.type === "movie") {
      moviesFinished++
      moviesHours += (item.runtime_minutes || 120) / 60
    }
    if (item.type === "series") {
      seriesFinished++
      seriesHours += calculateSeriesWatchedMinutes(item) / 60
    }
    if (item.type === "book") {
      booksFinished++
      booksPages += item.total_pages || item.pages_read || 300
    }
    if (item.type === "recipe") {
      recipesFinished++
    }

    // Tally genres
    if (item.genres && Array.isArray(item.genres)) {
      item.genres.forEach((g) => {
        if (!g) return
        // Clean up genre string (e.g. remove spaces around)
        const cleanG = g.trim()
        genreCount[cleanG] = (genreCount[cleanG] || 0) + 1
      })
    }

    // Top items: favorites or highly rated (4.5+)
    if (item.is_favorite || (item.user_rating && item.user_rating >= 4.5)) {
      topItems.push(item)
    }
  })

  // Sort genres by frequency
  const topGenres = Object.entries(genreCount)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, count]) => ({ name, count }))

  // Sort top items by rating (desc) and take top 6
  topItems.sort((a, b) => (b.user_rating || 0) - (a.user_rating || 0))

  return {
    year,
    totalFinished: finishedItems.length,
    moviesFinished,
    seriesFinished,
    booksFinished,
    recipesFinished,
    moviesHours: Math.round(moviesHours),
    seriesHours: Math.round(seriesHours),
    booksPages,
    topGenres,
    topItems: topItems.slice(0, 6),
  }
}
