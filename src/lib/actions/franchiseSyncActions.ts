/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Server Actions for franchise Vault synchronization, TMDB/Google Books enrichment,
 * manual linking/unlinking, and watched progress toggles.
 *
 * @packageDocumentation
 */
"use server"

import { revalidatePath } from "next/cache"
import { createClient } from "@/lib/supabase/server"
import { getMediaRepository, LIST_COLUMNS } from "@/lib/repositories/mediaRepository"
import type { FranchiseItem } from "@/data/franchises/franchiseData"
import type { MediaItem, MediaType, MediaStatus, SeasonData } from "@/lib/supabase/database.types"
import { resolveFranchiseMediaType } from "@/lib/utils/franchiseTitle"
import { searchGoogleBooks } from "@/lib/actions/bookActions"
import {
  normalizeTitle,
  extractSeasonNumber,
  computeSeriesRuntime,
  loadFranchiseRow,
  persistFranchiseItems,
  buildVaultLookupMap,
  findVaultMatch,
  fetchTmdbMetadata,
  fetchManualLinkMetadata,
  type TmdbSearchResultItem,
} from "./franchiseHelpers"

export type { TmdbSearchResultItem } from "./franchiseHelpers"

function revalidateVaultPaths(extraPaths: string[] = []) {
  revalidatePath("/movies")
  revalidatePath("/series")
  revalidatePath("/books")
  revalidatePath("/franchises")
  revalidatePath("/")
  extraPaths.forEach((p) => revalidatePath(p))
}

function mapTmdbSearchItem(item: any, type: MediaType): TmdbSearchResultItem {
  const dateStr = item.release_date || item.first_air_date
  return {
    id: item.id,
    title: type === "movie" ? item.title : item.name,
    year: dateStr ? parseInt(dateStr.substring(0, 4)) : undefined,
    coverUrl: item.poster_path ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : undefined,
    overview: item.overview,
    mediaType: type,
  }
}

/**
 * Enriches all franchise items in the Vault and active checklist that are missing TMDB metadata or cover images.
 * Supports targeting a specific franchise (e.g. Marvel, DC, Wizarding World) or vault-wide.
 */
export async function enrichAllFranchiseItemsAction(universe?: string): Promise<{
  success: boolean
  enrichedCount: number
  totalChecked: number
  message: string
}> {
  try {
    const repo = await getMediaRepository()
    const allVaultItems = await repo.findAll({ columns: `${LIST_COLUMNS}, synopsis` })
    const supabase = await createClient()

    let catalogItems: FranchiseItem[] = []
    let franchiseName = "Franchise"

    if (universe) {
      const data = await loadFranchiseRow(supabase as any, universe)
      if (!data) {
        return {
          success: false,
          enrichedCount: 0,
          totalChecked: 0,
          message: "Franchise not found.",
        }
      }
      catalogItems = Array.isArray(data.items) ? (data.items as FranchiseItem[]) : []
      franchiseName = data.short_name || data.name || universe
    }

    const vaultMap = buildVaultLookupMap(allVaultItems)
    let enrichedCount = 0

    // If a universe checklist is targeted, enrich its checklist items and any linked vault records
    if (universe) {
      let catalogModified = false

      for (let i = 0; i < catalogItems.length; i++) {
        const item = catalogItems[i]
        const mediaType = resolveFranchiseMediaType(item.type)
        const vaultMatch = findVaultMatch(vaultMap, item, mediaType)

        // Enrich if missing metadata in checklist OR in vault
        const needsChecklistEnrich =
          !item.coverUrl || (mediaType !== "book" && !item.tmdbId)
        const needsVaultEnrich =
          vaultMatch &&
          (!vaultMatch.cover_url ||
            (mediaType === "book" ? !vaultMatch.google_books_id : !vaultMatch.tmdb_id))

        if (needsChecklistEnrich || needsVaultEnrich) {
          const tmdbData = await fetchTmdbMetadata(item.title, mediaType, item.year)
          if (tmdbData.tmdb_id || tmdbData.google_books_id || tmdbData.cover_url) {
            if (tmdbData.cover_url && item.coverUrl !== tmdbData.cover_url) {
              item.coverUrl = tmdbData.cover_url
              catalogModified = true
            }
            if (tmdbData.tmdb_id && item.tmdbId !== tmdbData.tmdb_id) {
              item.tmdbId = tmdbData.tmdb_id
              catalogModified = true
            }
            const nextRuntime =
              mediaType === "series"
                ? computeSeriesRuntime(
                    tmdbData.season_progress as Record<string, SeasonData> | null,
                    tmdbData.runtime_minutes,
                    tmdbData.episode_count,
                    extractSeasonNumber(item.type),
                    item.runtime
                  )
                : tmdbData.runtime_minutes || item.runtime
            if (nextRuntime && item.runtime !== nextRuntime) {
              item.runtime = nextRuntime
              catalogModified = true
            }

            if (vaultMatch) {
              await repo.update(vaultMatch.id, tmdbData)
            }
            enrichedCount++
          }
        }
      }

      // Persist enriched poster URLs and TMDB IDs into Supabase franchises table
      if (catalogModified) {
        await persistFranchiseItems(supabase as any, universe, catalogItems)
      }
    } else {
      // General vault-wide enrichment fallback for all franchise-tagged vault items
      const franchiseVaultItems = allVaultItems.filter(
        (item) =>
          (item.type === "movie" || item.type === "series" || item.type === "book") &&
          (!item.cover_url ||
            (item.type === "book" ? !item.google_books_id : !item.tmdb_id))
      )

      for (const item of franchiseVaultItems) {
        const tmdbData = await fetchTmdbMetadata(
          item.title,
          item.type,
          item.release_year || undefined
        )
        if (Object.keys(tmdbData).length > 0) {
          await repo.update(item.id, tmdbData)
          enrichedCount++
        }
      }
    }

    revalidateVaultPaths(universe ? [`/franchises/${universe}`] : [])

    return {
      success: true,
      enrichedCount,
      totalChecked: universe ? catalogItems.length : allVaultItems.length,
      message: `Enriched ${enrichedCount} ${franchiseName} titles with metadata and artwork.`,
    }
  } catch (error: any) {
    console.error("[enrichAllFranchiseItemsAction] Error:", error)
    return {
      success: false,
      enrichedCount: 0,
      totalChecked: 0,
      message: error instanceof Error ? error.message : "Failed to enrich franchise items",
    }
  }
}

/**
 * Searches TMDB or Google Books for manual connection/re-matching.
 * Supports keyword search as well as direct numeric TMDB IDs.
 */
export async function searchTmdbForLinking(
  query: string,
  type: MediaType
): Promise<TmdbSearchResultItem[]> {
  if (!query.trim()) return []
  const cleanQuery = query.trim()

  if (type === "book") {
    try {
      const books = await searchGoogleBooks(cleanQuery)
      return (books || []).slice(0, 8).map((b: any) => {
        const info = b.volumeInfo || {}
        const yearMatch = String(info.publishedDate || "").match(/\d{4}/)
        return {
          id: b.id,
          title: info.title || cleanQuery,
          year: yearMatch ? parseInt(yearMatch[0], 10) : undefined,
          coverUrl: info.imageLinks?.thumbnail?.replace("http://", "https://"),
          overview: info.description,
          mediaType: "book" as const,
        }
      })
    } catch {
      return []
    }
  }

  const apiKey = process.env.TMDB_API_KEY
  if (!apiKey) return []

  // 1. Direct numeric TMDB ID lookup
  if (/^\d+$/.test(cleanQuery)) {
    try {
      const endpoint = type === "movie" ? `/movie/${cleanQuery}` : `/tv/${cleanQuery}`
      const res = await fetch(`https://api.themoviedb.org/3${endpoint}?api_key=${apiKey}`)
      if (res.ok) {
        const item = await res.json()
        return [mapTmdbSearchItem(item, type)]
      }
    } catch (e) {
      console.warn("[searchTmdbForLinking] Direct ID lookup failed:", e)
    }
  }

  // 2. Keyword Search
  try {
    const endpoint = type === "movie" ? "/search/movie" : "/search/tv"
    const res = await fetch(
      `https://api.themoviedb.org/3${endpoint}?api_key=${apiKey}&query=${encodeURIComponent(cleanQuery)}&language=en-US&page=1`
    )
    if (!res.ok) return []
    const data = await res.json()
    return (data.results || []).slice(0, 10).map((item: any) => mapTmdbSearchItem(item, type))
  } catch (err) {
    console.warn("[searchTmdbForLinking] Search error:", err)
    return []
  }
}

/**
 * Manually connects a franchise checklist item to a specific TMDB or Google Books item chosen by the user.
 * Fetches high-res poster artwork, runtime, synopsis, cast, and episode logs,
 * and updates or creates the vault record in Supabase.
 */
export async function manuallyConnectFranchiseTmdbAction(params: {
  universe: string
  franchiseTitle: string
  franchiseEra: string
  mediaType: MediaType
  tmdbId?: number
  bookId?: string
  seasonNumber?: number
  vaultId?: string
}): Promise<{
  success: boolean
  vaultId?: string
  coverUrl?: string
  runtime?: number
  totalPages?: number
  message: string
}> {
  const apiKey = process.env.TMDB_API_KEY
  if (params.mediaType !== "book" && !apiKey) {
    return { success: false, message: "TMDB API key is missing." }
  }

  try {
    const repo = await getMediaRepository()
    const supabase = await createClient()
    const franchiseRow = await loadFranchiseRow(supabase as any, params.universe)
    const franchiseTag = franchiseRow?.short_name || params.universe
    const requiredTags = [franchiseTag, params.franchiseEra]

    const {
      coverUrl,
      synopsis,
      genres,
      runtimeMinutes,
      director,
      author,
      totalPages,
      releaseYear,
      seasonCount,
      episodeCount,
      seasonProgress,
      tmdbStatus,
    } = await fetchManualLinkMetadata({
      franchiseTitle: params.franchiseTitle,
      mediaType: params.mediaType,
      tmdbId: params.tmdbId,
      bookId: params.bookId,
      seasonNumber: params.seasonNumber,
      apiKey,
    })

    let finalVaultId = params.vaultId

    if (finalVaultId) {
      await repo.update(finalVaultId, {
        tmdb_id: params.tmdbId ?? null,
        google_books_id: params.bookId ?? null,
        cover_url: coverUrl || null,
        synopsis: synopsis || null,
        genres: genres || null,
        runtime_minutes: runtimeMinutes || null,
        director: director || null,
        author: author || null,
        total_pages: totalPages || null,
        release_year: releaseYear,
        season_count: seasonCount,
        episode_count: episodeCount,
        season_progress: seasonProgress,
        tmdb_status: tmdbStatus || null,
        ingestion_source: "api_enrichment",
      })
    } else {
      const all = await repo.findAll({
        type: params.mediaType,
        columns: `${LIST_COLUMNS}, synopsis, season_progress`,
      })
      const norm = normalizeTitle(params.franchiseTitle)
      const existing = all.find(
        (i) => i.type === params.mediaType && normalizeTitle(i.title) === norm
      )

      if (existing) {
        finalVaultId = existing.id
        await repo.update(existing.id, {
          tmdb_id: params.tmdbId ?? existing.tmdb_id,
          google_books_id: params.bookId ?? existing.google_books_id,
          cover_url: coverUrl || null,
          synopsis: synopsis || existing.synopsis,
          genres: genres || existing.genres,
          runtime_minutes: runtimeMinutes || existing.runtime_minutes,
          director: director || existing.director,
          author: author || existing.author,
          total_pages: totalPages || existing.total_pages,
          season_count: seasonCount ?? existing.season_count,
          episode_count: episodeCount ?? existing.episode_count,
          season_progress: seasonProgress || existing.season_progress,
          tmdb_status: tmdbStatus || existing.tmdb_status,
          ingestion_source: "api_enrichment",
        })
      } else {
        const inserted = await repo.insert({
          type: params.mediaType,
          title: params.franchiseTitle,
          release_year: releaseYear || 2026,
          runtime_minutes: params.mediaType === "book" ? null : runtimeMinutes || 120,
          status: params.mediaType === "book" ? "want_to_read" : "want_to_watch",
          tags: requiredTags,
          tmdb_id: params.tmdbId ?? null,
          google_books_id: params.bookId ?? null,
          cover_url: coverUrl || null,
          synopsis: synopsis || null,
          genres: genres || null,
          director: director || null,
          author: author || null,
          total_pages: totalPages || null,
          season_count: seasonCount,
          episode_count: episodeCount,
          season_progress: seasonProgress,
          tmdb_status: tmdbStatus || null,
          ingestion_source: "api_enrichment",
        })
        finalVaultId = inserted.id
      }
    }

    revalidateVaultPaths()

    const computedRuntime =
      params.mediaType === "series"
        ? computeSeriesRuntime(
            seasonProgress,
            runtimeMinutes,
            episodeCount,
            params.seasonNumber ?? extractSeasonNumber(params.franchiseTitle),
            runtimeMinutes || 0
          )
        : runtimeMinutes

    return {
      success: true,
      vaultId: finalVaultId,
      coverUrl,
      runtime: computedRuntime,
      totalPages,
      message:
        params.mediaType === "book"
          ? `Connected "${params.franchiseTitle}" to book metadata!`
          : `Successfully connected "${params.franchiseTitle}" to TMDB (ID: ${params.tmdbId})!`,
    }
  } catch (err: any) {
    console.error("[manuallyConnectFranchiseTmdbAction] Error:", err)
    return {
      success: false,
      message: err.message || "Failed to connect item",
    }
  }
}

/**
 * Disconnects an existing TMDB or book metadata match from a vault franchise title.
 */
export async function disconnectFranchiseTmdbAction(vaultId: string): Promise<{
  success: boolean
  message: string
}> {
  try {
    const repo = await getMediaRepository()
    await repo.update(vaultId, {
      tmdb_id: null,
      google_books_id: null,
      cover_url: null,
      ingestion_source: "manual",
    })

    revalidateVaultPaths()

    return { success: true, message: "Disconnected TMDB match." }
  } catch (err: any) {
    return { success: false, message: err.message || "Failed to disconnect TMDB." }
  }
}

/**
 * Populates all franchise titles from the master checklists directly into the personal Vault.
 * Movies appear in Movies (/movies), Series in Series (/series), and Books in Books (/books).
 */
export async function populateFranchiseToVaultAction(universe: string): Promise<{
  success: boolean
  createdCount: number
  updatedCount: number
  message: string
}> {
  try {
    const repo = await getMediaRepository()
    const existing = await repo.findAll({ columns: LIST_COLUMNS })

    const existingMap = buildVaultLookupMap(existing)
    const seenSeries = new Set<string>()
    existing.forEach((item) => {
      if (item.type === "series") seenSeries.add(normalizeTitle(item.title))
    })

    const supabase = await createClient()
    const data = await loadFranchiseRow(supabase as any, universe)
    if (!data) {
      return {
        success: false,
        createdCount: 0,
        updatedCount: 0,
        message: "Franchise not found.",
      }
    }

    const catalog: FranchiseItem[] = Array.isArray(data.items)
      ? (data.items as FranchiseItem[])
      : []
    const franchiseTag = data.short_name || data.name || universe

    const toInsert: Partial<MediaItem>[] = []
    let updatedCount = 0

    for (let i = 0; i < catalog.length; i++) {
      const item = catalog[i]
      const norm = normalizeTitle(item.title)
      const mediaType = resolveFranchiseMediaType(item.type)
      const matched = findVaultMatch(existingMap, item, mediaType)

      // Prevent creating multiple vault items for different seasons of the same TV show
      if (mediaType === "series") {
        if (seenSeries.has(norm)) continue
        seenSeries.add(norm)
      }

      const requiredTags = [franchiseTag, item.era]

      if (matched) {
        const currentTags = matched.tags || []
        const mergedTags = Array.from(new Set([...currentTags, ...requiredTags]))
        const updates: Partial<MediaItem> = {}
        if (mergedTags.length !== currentTags.length) {
          updates.tags = mergedTags
        }
        if (
          !matched.cover_url ||
          (mediaType === "book" ? !matched.google_books_id : !matched.tmdb_id)
        ) {
          const tmdbData = await fetchTmdbMetadata(item.title, mediaType, item.year)
          Object.assign(updates, tmdbData)
        }
        if (Object.keys(updates).length > 0) {
          await repo.update(matched.id, updates)
          updatedCount++
        }
      } else {
        const tmdbData = await fetchTmdbMetadata(item.title, mediaType, item.year)
        toInsert.push({
          type: mediaType,
          title: item.title,
          release_year: item.year,
          runtime_minutes:
            mediaType === "book" ? null : item.runtime || (mediaType === "movie" ? 120 : 300),
          status: item.watched
            ? mediaType === "book"
              ? "read"
              : "watched"
            : mediaType === "book"
              ? "want_to_read"
              : "want_to_watch",
          synopsis: `${item.era} — ${item.type} (${item.releaseDate})`,
          tags: requiredTags,
          ingestion_source: "api_enrichment",
          sort_order: i,
          season_count: mediaType === "series" ? 1 : null,
          episode_count: mediaType === "series" ? 8 : null,
          ...tmdbData,
        })
      }
    }

    let createdCount = 0
    if (toInsert.length > 0) {
      const inserted = await repo.batchInsert(toInsert)
      createdCount = inserted.length
    }

    revalidateVaultPaths()

    return {
      success: true,
      createdCount,
      updatedCount,
      message: `Successfully populated ${createdCount} titles into your Vault (${updatedCount} updated). Movies appear in Movies, Series in Series, and Books in Books!`,
    }
  } catch (error: any) {
    console.error("[populateFranchiseToVaultAction] Error:", error)
    return {
      success: false,
      createdCount: 0,
      updatedCount: 0,
      message: error instanceof Error ? error.message : "Failed to populate franchise into vault",
    }
  }
}

/**
 * Toggles watched status directly on the vault item in Supabase.
 * For TV Series with specific seasons, checks off all episodes of that season
 * and updates overall show progress accordingly.
 */
export async function toggleVaultItemWatchedAction(
  vaultId: string,
  newWatched: boolean,
  mediaType: MediaType,
  seasonNumber?: number | null
): Promise<{ success: boolean; newStatus: MediaStatus }> {
  try {
    const repo = await getMediaRepository()
    const item = await repo.findById(vaultId)
    if (!item) return { success: false, newStatus: newWatched ? "watched" : "want_to_watch" }

    // If toggling a specific season of a TV series
    if (mediaType === "series" && seasonNumber && item.season_progress) {
      const seasonProgress = { ...(item.season_progress as Record<string, SeasonData>) }
      const sKey = String(seasonNumber)
      const sData = seasonProgress[sKey]

      if (sData) {
        const updatedEpisodes: Record<string, any> = {}
        const total = sData.total || Object.keys(sData.episodes || {}).length || 0

        Object.entries(sData.episodes || {}).forEach(([epNum, ep]) => {
          updatedEpisodes[epNum] = {
            ...ep,
            watched: newWatched,
          }
        })

        seasonProgress[sKey] = {
          ...sData,
          watched: newWatched ? total : 0,
          episodes: updatedEpisodes,
        }

        let totalWatched = 0
        const totalEpisodes = item.episode_count || 0
        Object.values(seasonProgress).forEach((s) => {
          totalWatched += s.watched || 0
        })

        let newStatus: MediaStatus = "want_to_watch"
        if (totalEpisodes > 0 && totalWatched >= totalEpisodes) {
          newStatus = "watched"
        } else if (totalWatched > 0) {
          newStatus = "watching"
        }

        await repo.update(vaultId, {
          season_progress: seasonProgress,
          episodes_seen: totalWatched,
          status: newStatus,
          date_completed: newStatus === "watched" ? new Date().toISOString() : null,
        })

        revalidateVaultPaths([`/series/${vaultId}`])

        return { success: true, newStatus }
      }
    }

    // Default movie, book, or general item toggle
    const newStatus: MediaStatus =
      mediaType === "book"
        ? newWatched
          ? "read"
          : "want_to_read"
        : newWatched
          ? "watched"
          : "want_to_watch"
    await repo.update(vaultId, {
      status: newStatus,
      date_completed: newWatched ? new Date().toISOString() : null,
    })

    revalidateVaultPaths([`/series/${vaultId}`, `/books/${vaultId}`])

    return { success: true, newStatus }
  } catch (err) {
    console.error("[toggleVaultItemWatchedAction] Error:", err)
    return { success: false, newStatus: newWatched ? "watched" : "want_to_watch" }
  }
}

/**
 * Persists a watched toggle directly on a franchise checklist item in Supabase
 * for entries that are not yet linked to a personal Vault record.
 */
export async function toggleFranchiseItemWatchedAction(
  universe: string,
  itemId: string,
  newWatched: boolean
): Promise<{ success: boolean }> {
  try {
    const supabase = await createClient()
    const row = await loadFranchiseRow(supabase as any, universe)
    if (!row || !Array.isArray(row.items)) return { success: false }

    const updatedItems = (row.items as FranchiseItem[]).map((item) =>
      item.id === itemId ? { ...item, watched: newWatched } : item
    )
    await persistFranchiseItems(supabase as any, universe, updatedItems)
    return { success: true }
  } catch (err) {
    console.error("[toggleFranchiseItemWatchedAction] Error:", err)
    return { success: false }
  }
}
