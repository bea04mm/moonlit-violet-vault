/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * @module
 *
 * Server Actions for syncing, refreshing, and re-matching TMDB movie and
 * TV series metadata (seasons, episodes, directors, artwork, air dates).
 */
"use server"

import { revalidatePath } from "next/cache"
import { getMediaRepository } from "@/lib/repositories/mediaRepository"
import type { MediaItem, SeasonData } from "@/lib/supabase/database.types"
import type { TmdbSeason, TmdbEpisode } from "@/types"

const TMDB_API_KEY = process.env.TMDB_API_KEY

/**
 * Fetches detailed episode data for each season of a TV series from TMDB.
 * Preserves existing watched state from `existingProgress` so we never lose
 * the user's progress when re-syncing.
 */
export async function fetchTmdbSeasonProgress(
  tmdbId: string | number,
  existingProgress: Record<string, SeasonData> | null = null,
  seasonsList: TmdbSeason[]
): Promise<Record<string, SeasonData>> {
  const newProgress: Record<string, SeasonData> = existingProgress ? { ...existingProgress } : {}

  const seasonPromises = seasonsList
    .filter((s: TmdbSeason) => s.episode_count > 0)
    .map(async (s: TmdbSeason) => {
      const sNum = s.season_number.toString()
      const url = `https://api.themoviedb.org/3/tv/${tmdbId}/season/${s.season_number}?api_key=${TMDB_API_KEY}`
      let seasonRes = await fetch(url)
      if (seasonRes.status === 429) {
        await new Promise((r) => setTimeout(r, 1000))
        seasonRes = await fetch(url)
      }

      if (seasonRes.ok) {
        const seasonData = await seasonRes.json()
        const episodes: Record<string, any> = {}
        let watchedCount = 0

        if (seasonData.episodes) {
          seasonData.episodes.forEach((ep: TmdbEpisode) => {
            const epNum = ep.episode_number.toString()
            const wasWatched = newProgress[sNum]?.episodes?.[epNum]?.watched || false
            if (wasWatched) watchedCount++

            episodes[epNum] = {
              title: ep.name,
              air_date: ep.air_date,
              runtime_minutes: ep.runtime || null,
              overview: ep.overview,
              watched: wasWatched,
            }
          })
        }

        return {
          seasonNumber: sNum,
          data: {
            total: s.episode_count,
            watched: watchedCount,
            episodes,
          },
        }
      }
      return null
    })

  const resolvedSeasons = await Promise.all(seasonPromises)
  resolvedSeasons.forEach((rs) => {
    if (rs) newProgress[rs.seasonNumber] = rs.data as SeasonData
  })

  return newProgress
}

/**
 * Marks episodes watched in `seasonProgress` (ignoring Specials `"0"`):
 * - If `markAllRegular` is true, marks every regular season watched.
 * - Otherwise, if `nextSeason` & `nextEpisode` are given, marks everything before `S{nextSeason}E{nextEpisode}`.
 */
export async function applySeasonProgress(
  seasonProgress: Record<string, SeasonData> | null,
  opts: { markAllRegular?: boolean; nextSeason?: number; nextEpisode?: number }
): Promise<{
  seasonProgress: Record<string, SeasonData> | null
  episodesSeen: number
  allAiredWatched: boolean
}> {
  if (!seasonProgress) return { seasonProgress: null, episodesSeen: 0, allAiredWatched: false }

  const today = new Date().toISOString().slice(0, 10)
  let episodesSeen = 0
  let airedTotal = 0
  let airedWatched = 0

  for (const [sNum, sData] of Object.entries(seasonProgress)) {
    if (sNum === "0" || !sData.episodes) continue
    const s = parseInt(sNum, 10)
    let watched = 0

    for (const [epNum, ep] of Object.entries(sData.episodes)) {
      const e = parseInt(epNum, 10)
      const isAired = !ep.air_date || ep.air_date <= today
      const shouldMark =
        (opts.markAllRegular && isAired) ||
        (opts.nextSeason !== undefined &&
          opts.nextEpisode !== undefined &&
          (s < opts.nextSeason || (s === opts.nextSeason && e < opts.nextEpisode)))

      if (shouldMark) ep.watched = true
      if (ep.watched) watched++
      if (isAired) {
        airedTotal++
        if (ep.watched) airedWatched++
      }
    }
    sData.watched = watched
    episodesSeen += watched
  }

  return {
    seasonProgress,
    episodesSeen,
    allAiredWatched: airedTotal > 0 && airedWatched >= airedTotal,
  }
}

/**
 * Syncs TV series seasons and episodes from TMDB.
 */
export async function syncSeriesSeasons(
  id: string,
  tmdbId: number,
  options?: { skipRevalidate?: boolean }
): Promise<void> {
  const repo = await getMediaRepository()
  const currentItem = await repo.findById(id)

  if (!currentItem || currentItem.type !== "series") return

  const res = await fetch(`https://api.themoviedb.org/3/tv/${tmdbId}?api_key=${TMDB_API_KEY}`)
  if (!res.ok) throw new Error("Failed to sync with TMDB.")

  const details = await res.json()
  const newEpisodeCount = details.number_of_episodes
  const newSeasonCount = details.number_of_seasons
  const tmdbStatus = details.status
  const nextEpisodeAirDate = details.next_episode_to_air?.air_date || null

  let newRuntimeMinutes = currentItem.runtime_minutes
  if (details.episode_run_time && details.episode_run_time.length > 0) {
    newRuntimeMinutes = details.episode_run_time[0]
  }

  // Merge existing progress with new seasons
  let newSeasonProgress: Record<string, SeasonData> = currentItem.season_progress
    ? { ...(currentItem.season_progress as Record<string, SeasonData>) }
    : {}

  if (details.seasons && Array.isArray(details.seasons)) {
    newSeasonProgress = await fetchTmdbSeasonProgress(tmdbId, newSeasonProgress, details.seasons)
  }

  const { allAiredWatched } = await applySeasonProgress(newSeasonProgress, {})
  const nextStatus =
    currentItem.status === "watched" && !allAiredWatched
      ? "watching"
      : currentItem.status === "watching" && allAiredWatched
        ? "watched"
        : currentItem.status

  await repo.update(id, {
    episode_count: newEpisodeCount,
    season_count: newSeasonCount,
    season_progress: newSeasonProgress,
    tmdb_status: tmdbStatus,
    next_episode_air_date: nextEpisodeAirDate,
    runtime_minutes: newRuntimeMinutes,
    status: nextStatus,
    last_synced_at: new Date().toISOString(),
    updated_at: currentItem.updated_at,
  })

  if (!options?.skipRevalidate) {
    revalidatePath("/", "layout")
  }
}

/**
 * Automatically syncs all TV series in the vault with TMDB to refresh episode counts,
 * new seasons, air dates, and status.
 * @param force - If true, syncs even if synced recently (<12 hours).
 */
export async function syncAllSeriesAction(force = false): Promise<{
  success: boolean
  syncedCount: number
  totalChecked: number
  message: string
}> {
  try {
    const repo = await getMediaRepository()
    const series = await repo.findByType("series", {
      columns: "id, title, tmdb_id, tmdb_status, last_synced_at, updated_at, cover_url, synopsis",
    })
    let syncedCount = 0
    const now = new Date()

    for (const item of series) {
      if (!item.tmdb_id) {
        if (TMDB_API_KEY) {
          try {
            const searchTitle = item.title.replace(/\s*\(Season \d+\)$/i, "").trim()
            const res = await fetch(
              `https://api.themoviedb.org/3/search/tv?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(
                searchTitle
              )}&language=en-US&page=1`
            )
            if (res.ok) {
              const data = await res.json()
              const match = data.results?.[0]
              if (match) {
                await repo.update(item.id, {
                  tmdb_id: match.id,
                  cover_url: match.poster_path
                    ? `https://image.tmdb.org/t/p/w500${match.poster_path}`
                    : item.cover_url,
                  synopsis: match.overview || item.synopsis,
                  last_synced_at: now.toISOString(),
                  updated_at: item.updated_at,
                })
                await syncSeriesSeasons(item.id, match.id, { skipRevalidate: true })
                syncedCount++
                continue
              }
            }
          } catch (e) {
            console.warn(`[SyncSeries] Auto-discovery for ${item.title}:`, e)
          }
        }
        continue
      }

      if (
        !force &&
        (item.tmdb_status === "Ended" || item.tmdb_status === "Canceled") &&
        item.last_synced_at
      ) {
        continue
      }

      let needsSync = force || !item.last_synced_at
      if (!needsSync && item.last_synced_at) {
        const lastSync = new Date(item.last_synced_at)
        const diffHours = (now.getTime() - lastSync.getTime()) / (1000 * 60 * 60)
        if (diffHours >= 12) {
          needsSync = true
        }
      }

      if (needsSync) {
        try {
          await syncSeriesSeasons(item.id, item.tmdb_id, { skipRevalidate: true })
          syncedCount++
        } catch (err) {
          console.warn(`[SyncSeries] Failed to sync ${item.title}:`, err)
        }
      }
    }

    if (syncedCount > 0) {
      revalidatePath("/series")
      revalidatePath("/")
    }

    return {
      success: true,
      syncedCount,
      totalChecked: series.length,
      message:
        syncedCount > 0
          ? `Synced ${syncedCount} series with latest TMDB episodes.`
          : `All ${series.length} series are already up to date.`,
    }
  } catch (error: any) {
    console.error("[SyncSeries] Error in syncAllSeriesAction:", error)
    return {
      success: false,
      syncedCount: 0,
      totalChecked: 0,
      message: error instanceof Error ? error.message : "Sync failed",
    }
  }
}

/**
 * Updates all movies in the vault with complete TMDB metadata (directors, genres, runtime, synopsis, covers).
 */
export async function syncAllMoviesAction(forceAll: boolean = false): Promise<{
  success: boolean
  updatedCount: number
  totalChecked: number
  message: string
}> {
  if (!TMDB_API_KEY) {
    return {
      success: false,
      updatedCount: 0,
      totalChecked: 0,
      message: "TMDB_API_KEY is not configured.",
    }
  }

  const repo = await getMediaRepository()
  const allMovies = await repo.findAll({
    type: "movie",
    columns:
      "id, title, tmdb_id, director, genres, runtime_minutes, cover_url, synopsis, release_year, updated_at",
  })

  let updatedCount = 0

  for (const item of allMovies) {
    const needsUpdate =
      forceAll ||
      !item.director ||
      !item.genres ||
      item.genres.length === 0 ||
      !item.runtime_minutes ||
      !item.cover_url

    if (!needsUpdate) continue

    try {
      let tmdbId = item.tmdb_id

      if (!tmdbId) {
        const searchRes = await fetch(
          `https://api.themoviedb.org/3/search/movie?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(
            item.title
          )}&language=en-US&page=1`
        )
        if (searchRes.ok) {
          const searchData = await searchRes.json()
          if (searchData.results?.length > 0) {
            tmdbId = searchData.results[0].id
          }
        }
      }

      if (!tmdbId) continue

      const res = await fetch(
        `https://api.themoviedb.org/3/movie/${tmdbId}?api_key=${TMDB_API_KEY}&append_to_response=credits`
      )
      if (!res.ok) continue

      const details = await res.json()
      const director = details.credits?.crew?.find((c: any) => c.job === "Director")?.name || null
      const genres = details.genres ? details.genres.map((g: any) => g.name) : []
      const coverUrl = details.poster_path
        ? `https://image.tmdb.org/t/p/w500${details.poster_path}`
        : null

      const updates: Partial<MediaItem> = {
        tmdb_id: tmdbId,
        last_synced_at: new Date().toISOString(),
        updated_at: item.updated_at,
      }
      if (director) updates.director = director
      if (details.runtime && !item.runtime_minutes) updates.runtime_minutes = details.runtime
      if (details.overview && !item.synopsis) updates.synopsis = details.overview
      if (genres.length > 0 && (!item.genres || item.genres.length === 0)) updates.genres = genres
      if (coverUrl && !item.cover_url) updates.cover_url = coverUrl
      if (details.release_date && !item.release_year) {
        updates.release_year = parseInt(details.release_date.substring(0, 4))
      }
      if (details.status) updates.tmdb_status = details.status

      await repo.update(item.id, updates)
      updatedCount++
    } catch (e) {
      console.warn(`Failed to update movie ${item.title}:`, e)
    }
  }

  if (updatedCount > 0) {
    revalidatePath("/movies")
    revalidatePath("/")
  }

  return {
    success: true,
    updatedCount,
    totalChecked: allMovies.length,
    message:
      updatedCount > 0
        ? `Updated ${updatedCount} movies with TMDB metadata & directors.`
        : `All ${allMovies.length} movies are already up to date.`,
  }
}

/**
 * Re-matches an existing movie or series item to a different TMDB ID, replacing its
 * metadata/artwork/seasons while preserving user status, rating, notes, and favorites.
 */
export async function rematchTmdbItemAction(
  id: string,
  newTmdbId: number,
  type: "movie" | "series"
): Promise<void> {
  if (!TMDB_API_KEY) throw new Error("TMDB_API_KEY is missing from environment variables.")

  const repo = await getMediaRepository()
  const existing = await repo.findById(id)
  if (!existing) throw new Error("Item not found.")

  const endpoint = type === "movie" ? `/movie/${newTmdbId}` : `/tv/${newTmdbId}`
  const res = await fetch(
    `https://api.themoviedb.org/3${endpoint}?api_key=${TMDB_API_KEY}&append_to_response=credits`
  )
  if (!res.ok) throw new Error(`TMDB lookup failed (${res.status})`)

  const details = await res.json()
  const genres = details.genres ? details.genres.map((g: any) => g.name) : []
  const coverUrl = details.poster_path
    ? `https://image.tmdb.org/t/p/w500${details.poster_path}`
    : null
  const dateStr = type === "movie" ? details.release_date : details.first_air_date
  const releaseYear = dateStr ? parseInt(dateStr.substring(0, 4), 10) : null

  const updates: Partial<MediaItem> = {
    type,
    tmdb_id: newTmdbId,
    title: type === "movie" ? details.title : details.name,
    original_title: type === "movie" ? details.original_title : details.original_name,
    cover_url: coverUrl,
    synopsis: details.overview || null,
    genres,
    release_year: releaseYear,
    tmdb_status: details.status || null,
    last_synced_at: new Date().toISOString(),
  }

  if (type === "movie") {
    updates.runtime_minutes = details.runtime || null
    updates.director = details.credits?.crew?.find((c: any) => c.job === "Director")?.name || null
    updates.season_progress = null
    updates.season_count = null
    updates.episode_count = null
    updates.episodes_seen = 0
  } else {
    updates.episode_count = details.number_of_episodes || null
    updates.season_count = details.number_of_seasons || null
    updates.next_episode_air_date = details.next_episode_to_air?.air_date || null
    updates.runtime_minutes = details.episode_run_time?.[0] || null
    updates.director =
      details.created_by?.map((c: any) => c.name).join(", ") ||
      details.credits?.crew?.find((c: any) => c.job === "Director")?.name ||
      null

    if (Array.isArray(details.seasons)) {
      const rawSeasons = await fetchTmdbSeasonProgress(newTmdbId, null, details.seasons)
      const { seasonProgress, episodesSeen } = await applySeasonProgress(rawSeasons, {
        markAllRegular: existing.status === "watched",
      })
      updates.season_progress = seasonProgress
      updates.episodes_seen = episodesSeen
    }
  }

  await repo.update(id, updates)
  revalidatePath("/", "layout")
}

/**
 * Refreshes an individual movie's metadata (director, genres, runtime, synopsis, artwork) from TMDB.
 */
export async function refreshMovieMetadataAction(id: string): Promise<{
  success: boolean
  message: string
  director?: string | null
}> {
  if (!TMDB_API_KEY) {
    return { success: false, message: "TMDB_API_KEY is not configured." }
  }

  const repo = await getMediaRepository()
  const item = await repo.findById(id)
  if (!item || item.type !== "movie") {
    return { success: false, message: "Movie not found." }
  }

  try {
    let tmdbId = item.tmdb_id

    if (!tmdbId) {
      const searchRes = await fetch(
        `https://api.themoviedb.org/3/search/movie?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(
          item.title
        )}&language=en-US&page=1`
      )
      if (searchRes.ok) {
        const searchData = await searchRes.json()
        if (searchData.results?.length > 0) {
          tmdbId = searchData.results[0].id
        }
      }
    }

    if (!tmdbId) {
      return { success: false, message: "Could not find a match on TMDB for this movie." }
    }

    const res = await fetch(
      `https://api.themoviedb.org/3/movie/${tmdbId}?api_key=${TMDB_API_KEY}&append_to_response=credits`
    )
    if (!res.ok) {
      return { success: false, message: "Failed to fetch movie details from TMDB." }
    }

    const details = await res.json()
    const director = details.credits?.crew?.find((c: any) => c.job === "Director")?.name || null
    const genres = details.genres ? details.genres.map((g: any) => g.name) : []
    const coverUrl = details.poster_path
      ? `https://image.tmdb.org/t/p/w500${details.poster_path}`
      : null

    const updates: Partial<MediaItem> = {
      tmdb_id: tmdbId,
    }
    if (director) updates.director = director
    if (details.runtime) updates.runtime_minutes = details.runtime
    if (details.overview) updates.synopsis = details.overview
    if (genres.length > 0) updates.genres = genres
    if (coverUrl) updates.cover_url = coverUrl
    if (details.release_date) {
      updates.release_year = parseInt(details.release_date.substring(0, 4))
    }
    if (details.status) updates.tmdb_status = details.status

    await repo.update(item.id, updates)
    revalidatePath(`/movies/${id}`)
    revalidatePath("/movies")
    revalidatePath("/")

    return {
      success: true,
      message: `Updated "${item.title}" from TMDB.`,
      director,
    }
  } catch (err: any) {
    return { success: false, message: err?.message || "Failed to update movie." }
  }
}

/**
 * Refreshes an individual TV series' metadata, creator credits, artwork, and
 * season/episode guide from TMDB while preserving existing watched progress.
 */
export async function refreshSeriesMetadataAction(id: string): Promise<{
  success: boolean
  message: string
}> {
  if (!TMDB_API_KEY) {
    return { success: false, message: "TMDB_API_KEY is not configured." }
  }

  const repo = await getMediaRepository()
  const item = await repo.findById(id)
  if (!item || item.type !== "series") {
    return { success: false, message: "Series not found." }
  }

  try {
    let tmdbId = item.tmdb_id

    if (!tmdbId) {
      const searchRes = await fetch(
        `https://api.themoviedb.org/3/search/tv?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(
          item.title
        )}&language=en-US&page=1`
      )
      if (searchRes.ok) {
        const searchData = await searchRes.json()
        if (searchData.results?.length > 0) {
          tmdbId = searchData.results[0].id
        }
      }
    }

    if (!tmdbId) {
      return { success: false, message: "Could not find a match on TMDB for this series." }
    }

    const res = await fetch(
      `https://api.themoviedb.org/3/tv/${tmdbId}?api_key=${TMDB_API_KEY}&append_to_response=credits`
    )
    if (!res.ok) {
      return { success: false, message: "Failed to fetch series details from TMDB." }
    }

    const details = await res.json()
    const creator =
      details.created_by?.map((c: any) => c.name).join(", ") ||
      details.credits?.crew?.find((c: any) => c.job === "Director")?.name ||
      null
    const genres = details.genres ? details.genres.map((g: any) => g.name) : []
    const coverUrl = details.poster_path
      ? `https://image.tmdb.org/t/p/w500${details.poster_path}`
      : null

    const updates: Partial<MediaItem> = {
      tmdb_id: tmdbId,
      last_synced_at: new Date().toISOString(),
    }
    if (creator) updates.director = creator
    if (details.episode_run_time?.length > 0) updates.runtime_minutes = details.episode_run_time[0]
    if (details.overview) updates.synopsis = details.overview
    if (genres.length > 0) updates.genres = genres
    if (coverUrl) updates.cover_url = coverUrl
    if (details.first_air_date) {
      updates.release_year = parseInt(details.first_air_date.substring(0, 4), 10)
    }
    if (details.status) updates.tmdb_status = details.status
    updates.next_episode_air_date = details.next_episode_to_air?.air_date || null
    if (details.number_of_seasons) updates.season_count = details.number_of_seasons
    if (details.number_of_episodes) updates.episode_count = details.number_of_episodes

    if (Array.isArray(details.seasons)) {
      const mergedProgress = await fetchTmdbSeasonProgress(
        tmdbId,
        (item.season_progress as Record<string, SeasonData>) || null,
        details.seasons
      )
      updates.season_progress = mergedProgress
      updates.episodes_seen = Object.entries(mergedProgress)
        .filter(([sNum]) => sNum !== "0")
        .reduce(
          (acc, [, s]) => acc + Object.values(s.episodes || {}).filter((ep) => ep.watched).length,
          0
        )
    }

    await repo.update(item.id, updates)
    revalidatePath(`/series/${id}`)
    revalidatePath("/series")
    revalidatePath("/")

    return {
      success: true,
      message: `Updated "${item.title}" from TMDB.`,
    }
  } catch (err: any) {
    return { success: false, message: err?.message || "Failed to update series." }
  }
}
