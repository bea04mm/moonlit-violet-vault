/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * @module
 *
 * Server Actions for bulk-importing books from a Goodreads CSV export.
 * Each CSV row is enriched with cover/synopsis data from Google Books
 * before being written to the vault — new books are inserted, existing
 * ones are updated so their covers stay fresh.
 *
 * Called from the Import page client component.
 */
"use server"

import { getMediaRepository, LIST_COLUMNS } from "@/lib/repositories/mediaRepository"
import type { MediaItem } from "@/lib/supabase/database.types"
import { revalidatePath } from "next/cache"
import {
  searchExternalMedia,
  searchTmdbMulti,
  addMediaToVault,
} from "./mediaActions"
import { searchGoogleBooks, fetchBookDetails } from "./bookActions"
import { applySeasonProgress } from "./mediaSyncActions"

/**
 * Normalized watchlist entry accepted by {@link previewWatchlistBatch} and {@link importWatchlistBatch}.
 */
export interface WatchlistImportItem {
  title: string
  type?: "movie" | "series" | "auto"
  status: "want_to_watch" | "watching" | "watched"
  year?: number
  rating?: number
  nextSeason?: number
  nextEpisode?: number
  tmdbId?: number
  allowUpdate?: boolean
}

/**
 * TMDB-resolved preview row returned by {@link previewWatchlistBatch} before importing.
 */
export interface WatchlistPreviewItem {
  inputTitle: string
  title: string
  type: "movie" | "series"
  status: "want_to_watch" | "watching" | "watched"
  year?: number
  tmdbId: number
  coverUrl?: string
  nextSeason?: number
  nextEpisode?: number
  rating?: number
  existing?: { id: string; title: string; year: number | null; status: string }
}

/**
 * Processes a batch of book records parsed from a Goodreads CSV file.
 * For each book the action:
 *  1. Checks for duplicates by ISBN or fuzzy title match.
 *  2. Enriches metadata (cover, synopsis, genres) from Google Books using a
 *     multi-strategy fallback: ISBN → Title+Author → Stripped Title → Title only.
 *  3. Inserts new books or updates existing ones.
 * @returns `{ success, inserted }` where `inserted` is the count of rows written.
 */
export async function importGoodreadsBatch(books: Partial<MediaItem>[]) {
  try {
    /**
     * The repository instance used to interact with the database.
     */
    const repo = await getMediaRepository()
    /**
     * A list of existing books in the database to check against for duplicates.
     */
    const existingBooks = await repo.findByType("book")

    /**
     * A counter tracking the number of books successfully inserted or updated.
     */
    let inserted = 0
    for (const book of books) {
      if (!book.title) continue

      // Strip parenthetical content (like series info) to improve duplicate matching
      const cleanBookTitle = book.title
        .replace(/\s*\(.*?\)\s*/g, "")
        .trim()
        .toLowerCase()

      // Look for existing copies to avoid duplicate entries and allow for cover updates
      const duplicate = existingBooks.find((e) => {
        if (e.isbn && book.isbn && e.isbn === book.isbn) return true
        const eTitle = e.title.toLowerCase()
        return (
          eTitle === book.title?.toLowerCase() ||
          eTitle === cleanBookTitle ||
          book.title?.toLowerCase().includes(eTitle)
        )
      })

      // Always enrich from Google Books, even if it exists, to get missing covers
      try {
        let items: any[] = []

        // 1. Try ISBN first if available
        if (book.isbn) {
          items = await searchGoogleBooks(`isbn:${book.isbn}`)
        }

        // 2. If no ISBN or ISBN failed, fallback to Title + Author fuzzy search
        const cleanTitle = book.title.replace(/\s*\(.*?\)\s*/g, "").trim() // Remove (Series #1) etc

        if (items.length === 0) {
          const queryStr = `${cleanTitle} ${book.author || ""}`.trim()
          items = await searchGoogleBooks(queryStr)
        }

        // 3. If still nothing, remove subtitles (everything after a colon ":") and try again with author
        if (items.length === 0 && cleanTitle.includes(":")) {
          const ultraCleanTitle = cleanTitle.split(":")[0].trim()
          const queryStr = `${ultraCleanTitle} ${book.author || ""}`.trim()
          items = await searchGoogleBooks(queryStr)
        }

        // 4. Last resort: Just the ultra clean title, no author
        if (items.length === 0) {
          const ultraCleanTitle = cleanTitle.split(":")[0].trim()
          items = await searchGoogleBooks(ultraCleanTitle)
        }

        // 5. Process the best result we found
        if (items && items.length > 0) {
          const best = items[0]
          try {
            const details = await fetchBookDetails(best.id)
            if (details) {
              book.google_books_id = best.id
              book.title = details.title || book.title
              book.cover_url = details.coverUrl || duplicate?.cover_url
              book.synopsis = details.synopsis || book.synopsis || duplicate?.synopsis
              book.genres = details.genres || book.genres || duplicate?.genres
              if (details.totalPages && !book.total_pages) book.total_pages = details.totalPages
              if (details.author && !book.author) book.author = details.author
              if (details.releaseYear && !book.release_year) book.release_year = details.releaseYear
            }
          } catch {
            const info = best.volumeInfo
            if (info) {
              let coverUrl = info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail || null
              if (coverUrl) {
                coverUrl = coverUrl.replace("zoom=1", "zoom=2").replace("http://", "https://")
              }
              book.title = info.title || book.title
              book.cover_url = coverUrl || duplicate?.cover_url
              book.synopsis = info.description || book.synopsis || duplicate?.synopsis
              book.genres = info.categories || book.genres || duplicate?.genres
              book.google_books_id = best.id
            }
          }
        }
      } catch (enrichError) {
        console.error("Enrichment error for", book.title, enrichError)
      }

      if (!duplicate) {
        await repo.insert(book)
        inserted++
      } else {
        // If it already exists, update it with the new cover/synopsis
        await repo.update(duplicate.id, book)
        inserted++ // Count updates as well for the progress bar
      }
    }

    revalidatePath("/books")
    revalidatePath("/")

    return { success: true, inserted }
  } catch (error: any) {
    /**
     * An extracted error message ensuring safe string serialization.
     */
    const message = error instanceof Error ? error.message : "An unknown error occurred"
    console.error("Batch import error:", message)
    return { success: false, error: message }
  }
}

/**
 * Normalises a title for duplicate comparison during watchlist imports.
 */
function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/\s*\(\d{4}\)\s*$/g, "")
    .replace(/[^a-z0-9]/g, "")
}

function cleanWatchlistTitle(title: string, year?: number) {
  let rawTitle = title.trim().replace(/\s+0$/, "").trim()
  let itemYear = year
  const bareYearMatch = rawTitle.match(/^(.+?)\s+((?:19|20)\d{2})$/)
  if (bareYearMatch && !itemYear) {
    rawTitle = bareYearMatch[1].trim()
    itemYear = parseInt(bareYearMatch[2], 10)
  }
  return { rawTitle, itemYear }
}

async function resolveWatchlistCandidate(item: WatchlistImportItem) {
  const { rawTitle, itemYear } = cleanWatchlistTitle(item.title, item.year)
  if (!rawTitle) return null

  if (item.tmdbId && (item.type === "movie" || item.type === "series")) {
    return {
      rawTitle,
      best: {
        externalId: String(item.tmdbId),
        type: item.type,
        title: rawTitle,
        releaseYear: itemYear,
      },
    }
  }

  const candidates =
    item.type === "movie" || item.type === "series"
      ? await searchExternalMedia(rawTitle, item.type)
      : await searchTmdbMulti(rawTitle)

  if (candidates.length === 0) return { rawTitle, best: null }

  const best =
    (itemYear
      ? candidates.find((c) => c.releaseYear && Math.abs(c.releaseYear - itemYear) <= 1)
      : undefined) ?? candidates[0]

  return { rawTitle, best }
}

function findExistingByTmdb(
  existing: MediaItem[],
  tmdbId: number,
  type: "movie" | "series",
  title: string,
  releaseYear?: number
) {
  const norm = normalizeTitle(title)
  return existing.find((e) => {
    if (e.type !== type) return false
    if (e.tmdb_id) return e.tmdb_id === tmdbId
    if (normalizeTitle(e.title) !== norm) return false
    return !releaseYear || !e.release_year || e.release_year === releaseYear
  })
}

/**
 * Resolves a batch of watchlist items against TMDB without writing to the vault,
 * so the user can review matched titles/years and duplicates before importing.
 */
export async function previewWatchlistBatch(items: WatchlistImportItem[]) {
  try {
    const repo = await getMediaRepository()
    const [existingMovies, existingSeries] = await Promise.all([
      repo.findByType("movie", {
        columns: "id, type, title, tmdb_id, release_year, status, user_rating",
      }),
      repo.findByType("series", {
        columns: "id, type, title, tmdb_id, release_year, status, user_rating",
      }),
    ])
    const existing = [...existingMovies, ...existingSeries]

    const resolved: WatchlistPreviewItem[] = []
    const failed: string[] = []

    for (const item of items) {
      if (!item.title?.trim()) continue
      try {
        const res = await resolveWatchlistCandidate(item)
        if (!res) continue
        if (!res.best) {
          failed.push(res.rawTitle)
          continue
        }
        const tmdbId = parseInt(res.best.externalId, 10)
        const type = res.best.type === "series" ? "series" : "movie"
        const match = findExistingByTmdb(existing, tmdbId, type, res.best.title, res.best.releaseYear)
        resolved.push({
          inputTitle: item.title,
          title: res.best.title,
          type,
          status: item.status,
          year: res.best.releaseYear,
          tmdbId,
          coverUrl: res.best.coverUrl,
          nextSeason: item.nextSeason,
          nextEpisode: item.nextEpisode,
          rating: item.rating,
          existing: match
            ? { id: match.id, title: match.title, year: match.release_year, status: match.status }
            : undefined,
        })
      } catch {
        failed.push(item.title)
      }
    }

    return { success: true, resolved, failed }
  } catch (error: any) {
    return {
      success: false,
      resolved: [] as WatchlistPreviewItem[],
      failed: [] as string[],
      error: error instanceof Error ? error.message : "Preview failed",
    }
  }
}

/**
 * Processes a batch of movies/series from JustWatch, CSV/JSON exports, or pasted lists.
 * Deduplicates strictly by resolved TMDB ID (never overwriting existing items unless `allowUpdate` is set).
 */
export interface DuplicateGroup {
  key: string
  title: string
  type: MediaItem["type"]
  year: number | null
  items: Array<{
    id: string
    title: string
    type: MediaItem["type"]
    status: MediaItem["status"]
    release_year: number | null
    episodes_seen: number
    user_rating: number | null
    is_favorite: boolean
    date_added: string
    cover_url: string | null
  }>
}

/**
 * Scans the entire vault for duplicate entries (matching TMDB ID, Google Books ID,
 * or normalized title + year within the same media type).
 */
export async function findDuplicateGroupsAction(): Promise<{
  success: boolean
  groups: DuplicateGroup[]
  error?: string
}> {
  try {
    const repo = await getMediaRepository()
    const all = await repo.findAll({ columns: LIST_COLUMNS })

    const byKey = new Map<string, MediaItem[]>()
    for (const item of all) {
      const key = item.tmdb_id
        ? `${item.type}:tmdb:${item.tmdb_id}`
        : item.google_books_id
          ? `${item.type}:gb:${item.google_books_id}`
          : `${item.type}:title:${normalizeTitle(item.title)}:${item.release_year ?? ""}`

      const list = byKey.get(key) ?? []
      list.push(item)
      byKey.set(key, list)
    }

    const statusScore: Record<string, number> = {
      watched: 4,
      read: 4,
      cooked: 4,
      watching: 3,
      reading: 3,
      on_hold: 2,
      want_to_watch: 1,
      want_to_read: 1,
      want_to_cook: 1,
      dropped: 0,
    }

    const groups: DuplicateGroup[] = []
    for (const [key, list] of byKey.entries()) {
      if (list.length < 2) continue
      // Sort best copy first (favorite, rating, episodes_seen, highest status)
      list.sort((a, b) => {
        if (a.is_favorite !== b.is_favorite) return a.is_favorite ? -1 : 1
        if ((b.user_rating ?? 0) !== (a.user_rating ?? 0)) {
          return (b.user_rating ?? 0) - (a.user_rating ?? 0)
        }
        if ((b.episodes_seen ?? 0) !== (a.episodes_seen ?? 0)) {
          return (b.episodes_seen ?? 0) - (a.episodes_seen ?? 0)
        }
        return (statusScore[b.status] ?? 0) - (statusScore[a.status] ?? 0)
      })

      groups.push({
        key,
        title: list[0].title,
        type: list[0].type,
        year: list[0].release_year,
        items: list.map((i) => ({
          id: i.id,
          title: i.title,
          type: i.type,
          status: i.status,
          release_year: i.release_year,
          episodes_seen: i.episodes_seen ?? 0,
          user_rating: i.user_rating,
          is_favorite: i.is_favorite,
          date_added: i.date_added,
          cover_url: i.cover_url,
        })),
      })
    }

    groups.sort((a, b) => a.title.localeCompare(b.title))
    return { success: true, groups }
  } catch (error: any) {
    return {
      success: false,
      groups: [],
      error: error instanceof Error ? error.message : "Failed to scan duplicates",
    }
  }
}

/**
 * Deletes the selected duplicate media IDs from the vault.
 */
export async function deleteDuplicateIdsAction(ids: string[]) {
  try {
    const repo = await getMediaRepository()
    for (let i = 0; i < ids.length; i += 20) {
      await Promise.all(ids.slice(i, i + 20).map((id) => repo.delete(id)))
    }
    revalidatePath("/", "layout")
    return { success: true, deleted: ids.length }
  } catch (error: any) {
    return {
      success: false,
      deleted: 0,
      error: error instanceof Error ? error.message : "Failed to delete duplicates",
    }
  }
}

export async function importWatchlistBatch(items: WatchlistImportItem[]) {
  try {
    const repo = await getMediaRepository()
    const [existingMovies, existingSeries] = await Promise.all([
      repo.findByType("movie", {
        columns: "id, type, title, tmdb_id, release_year, status, user_rating",
      }),
      repo.findByType("series", {
        columns: "id, type, title, tmdb_id, release_year, status, user_rating",
      }),
    ])
    const existing = [...existingMovies, ...existingSeries]

    let inserted = 0
    let updated = 0
    let skipped = 0
    const skippedDetails: string[] = []
    const failed: string[] = []

    for (const item of items) {
      if (!item.title?.trim()) continue

      try {
        const res = await resolveWatchlistCandidate(item)
        if (!res) continue
        if (!res.best) {
          failed.push(res.rawTitle)
          continue
        }

        const tmdbId = parseInt(res.best.externalId, 10)
        const type = res.best.type === "series" ? "series" : "movie"
        const match = findExistingByTmdb(existing, tmdbId, type, res.best.title, res.best.releaseYear)

        if (match) {
          if (item.allowUpdate) {
            const needsSeasonProgress =
              (item.status === "watched" || (item.nextSeason && item.nextEpisode)) &&
              match.type === "series"
            const fullMatch = needsSeasonProgress ? await repo.findById(match.id) : null
            const progressUpdate =
              fullMatch?.season_progress
                ? await applySeasonProgress(fullMatch.season_progress, {
                    markAllRegular: item.status === "watched",
                    nextSeason: item.nextSeason,
                    nextEpisode: item.nextEpisode,
                  })
                : null

            const resolvedStatus =
              item.status === "watching" && progressUpdate?.allAiredWatched
                ? "watched"
                : item.status

            await repo.update(match.id, {
              status: resolvedStatus,
              ...(item.rating && !match.user_rating ? { user_rating: item.rating } : {}),
              ...(progressUpdate?.seasonProgress
                ? {
                    season_progress: progressUpdate.seasonProgress,
                    episodes_seen: progressUpdate.episodesSeen,
                  }
                : {}),
            })
            match.status = resolvedStatus
            updated++
          } else {
            skipped++
            if (skippedDetails.length < 15) {
              skippedDetails.push(
                `${match.title} (${match.release_year ?? "?"} · ${match.type} · ${match.status})`
              )
            }
          }
          continue
        }

        await addMediaToVault(res.best, {
          status: item.status,
          userRating: item.rating,
          skipRevalidate: true,
          nextSeason: item.nextSeason,
          nextEpisode: item.nextEpisode,
        })

        existing.push({
          id: "",
          type,
          title: res.best.title,
          tmdb_id: tmdbId,
          release_year: res.best.releaseYear ?? null,
          status: item.status,
          user_rating: item.rating ?? null,
        } as MediaItem)
        inserted++
      } catch (err) {
        console.error("Watchlist import error for", item.title, err)
        failed.push(item.title)
      }
    }

    revalidatePath("/movies")
    revalidatePath("/series")
    revalidatePath("/")

    return { success: true, inserted, updated, skipped, skippedDetails, failed }
  } catch (error: any) {
    const message = error instanceof Error ? error.message : "An unknown error occurred"
    console.error("Watchlist batch import error:", message)
    return { success: false, error: message }
  }
}
