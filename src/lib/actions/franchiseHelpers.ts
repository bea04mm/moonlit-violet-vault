/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Shared types, constants, and internal server-side helpers for franchise actions.
 * Not a `"use server"` module — imported only by franchise server action modules.
 *
 * @packageDocumentation
 */
import { revalidatePath } from "next/cache"
import type { FranchiseItem } from "@/data/franchises/franchiseData"
import type { MediaItem, MediaType, MediaStatus, SeasonData } from "@/lib/supabase/database.types"
import { resolveFranchiseMediaType } from "@/lib/utils/franchiseTitle"
import { searchGoogleBooks, fetchBookDetails } from "@/lib/actions/bookActions"

/**
 * Candidate Gemini models in order of preference.
 * Defaults to the Google-recommended modern model (gemini-3.8-flash) and gracefully falls
 * back if high-demand (503) or rate limits occur.
 */
export const GEMINI_MODELS = [
  "gemini-3.8-flash",
  "gemini-3-flash-preview",
  "gemini-3.5-flash-lite",
  "gemini-flash-latest",
] as const

/**
 * Lightweight column projection for franchise Vault matching.
 * Intentionally excludes `season_progress` (which can exceed 25 MB across all series);
 * call {@link hydrateMatchedSeriesProgress} to fetch `season_progress` only for matched shows.
 */
export const FRANCHISE_VAULT_COLUMNS =
  "id, type, title, status, cover_url, runtime_minutes, episode_count, tmdb_id, google_books_id, total_pages"

export interface FranchiseSummary {
  id: string
  name: string
  shortName: string
  tagline: string
  accentColor: string
  itemCount?: number
  createdAt?: string
  updatedAt?: string
}

export interface TmdbSearchResultItem {
  id: number | string
  title: string
  year?: number
  coverUrl?: string
  overview?: string
  mediaType: MediaType
}

export interface FranchiseVaultItem extends FranchiseItem {
  vaultId?: string
  vaultStatus?: MediaStatus
  inVault: boolean
  vaultType: MediaType
  coverUrl?: string | null
  tmdbId?: number | null
  googleBooksId?: string | null
  totalPages?: number | null
  seasonNumber?: number | null
}

export interface AiFranchiseSyncResult {
  success: boolean
  universe: string
  summary: string
  newItems: Array<{
    title: string
    releaseDate: string
    year: number
    type: string
    era: string
    runtime: number
    reason: string
  }>
  dateUpdates: Array<{
    title: string
    newReleaseDate: string
    newYear: number
    reason: string
  }>
  error?: string
}

export interface DiscoveredFranchiseTitle {
  title: string
  releaseDate: string
  year: number
  type: string
  era: string
  runtime: number
}

/**
 * Normalizes title for fuzzy comparison between franchise checklists and vault items.
 */
export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/^(the|a|an)\s+/, "")
    .replace(/[^\w\s]/g, "")
    .replace(/\s+/g, " ")
    .trim()
}

/**
 * Extracts a numeric season number from a type string (e.g. "Season 1", "Season 2", "Animated Series S1").
 */
export function extractSeasonNumber(typeStr: string): number | null {
  const match = typeStr.match(/season\s*(\d+)/i) || typeStr.match(/s(\d+)/i)
  return match ? parseInt(match[1], 10) : null
}

export function sumSeasonMinutes(sData: SeasonData | undefined, avgEpMinutes: number): number {
  if (!sData) return 0
  const episodes = sData.episodes ? Object.values(sData.episodes) : []
  if (episodes.length > 0) {
    const sum = episodes.reduce((acc, ep) => acc + (ep.runtime_minutes || avgEpMinutes), 0)
    if (sum > 0) return sum
  }
  return sData.total > 0 && avgEpMinutes > 0 ? sData.total * avgEpMinutes : 0
}

export function computeSeriesRuntime(
  seasonProgress: Record<string, SeasonData> | null | undefined,
  avgEpMinutes: number | null | undefined,
  episodeCount: number | null | undefined,
  seasonNum: number | null,
  fallback: number
): number {
  const avg = avgEpMinutes || 0
  if (seasonProgress) {
    if (seasonNum !== null) {
      const mins = sumSeasonMinutes(seasonProgress[String(seasonNum)], avg)
      if (mins > 0) return mins
    } else {
      const total = Object.entries(seasonProgress)
        .filter(([k]) => k !== "0")
        .reduce((acc, [, s]) => acc + sumSeasonMinutes(s, avg), 0)
      if (total > 0) return total
    }
  }
  if (episodeCount && avg > 0) return episodeCount * avg
  return fallback
}

export async function loadFranchiseRow(supabase: any, universe: string) {
  const { data } = await supabase.from("franchises").select("*").eq("id", universe).single()
  return data || null
}

export async function persistFranchiseItems(
  supabase: any,
  universe: string,
  items: FranchiseItem[]
) {
  const { error } = await supabase
    .from("franchises")
    .update({
      items,
      updated_at: new Date().toISOString(),
    })
    .eq("id", universe)

  if (error) throw new Error(error.message)

  revalidatePath("/franchises")
  revalidatePath(`/franchises/${universe}`)
}

export function mapRowToFranchiseSummary(d: any): FranchiseSummary {
  return {
    id: d.id,
    name: d.name,
    shortName: d.short_name || d.name,
    tagline: d.tagline || "",
    accentColor: d.accent_color || "#8B6CE8",
    itemCount: Array.isArray(d.items) ? d.items.length : 0,
    createdAt: d.created_at || undefined,
    updatedAt: d.updated_at || undefined,
  }
}

/**
 * Builds a lookup map indexing Vault items by `type:normalizedTitle`,
 * `type:tmdb:<tmdbId>` (when present), and bare `normalizedTitle`.
 */
export function buildVaultLookupMap(vaultItems: MediaItem[]): Map<string, MediaItem> {
  const vaultMap = new Map<string, MediaItem>()
  vaultItems.forEach((v) => {
    const norm = normalizeTitle(v.title)
    vaultMap.set(`${v.type}:${norm}`, v)
    if (v.tmdb_id) vaultMap.set(`${v.type}:tmdb:${v.tmdb_id}`, v)
    if (!vaultMap.has(norm)) vaultMap.set(norm, v)
  })
  return vaultMap
}

/**
 * Resolves a franchise checklist item to its matching Vault record.
 * Precedence: exact `type:title` -> `type:tmdb:<id>` fallback -> bare `title` fallback.
 */
export function findVaultMatch(
  vaultMap: Map<string, MediaItem>,
  item: Pick<FranchiseItem, "title" | "tmdbId">,
  mediaType: MediaType
): MediaItem | undefined {
  const norm = normalizeTitle(item.title)
  return (
    vaultMap.get(`${mediaType}:${norm}`) ||
    (item.tmdbId ? vaultMap.get(`${mediaType}:tmdb:${item.tmdbId}`) : undefined) ||
    vaultMap.get(norm)
  )
}

/**
 * Fetches `season_progress` only for series matched in the given catalog(s),
 * avoiding downloading tens of megabytes of episode JSON for unrelated Vault shows.
 */
export async function hydrateMatchedSeriesProgress(
  supabase: any,
  catalogItems: FranchiseItem[],
  vaultMap: Map<string, MediaItem>
): Promise<void> {
  const matchedById = new Map<string, MediaItem>()
  for (const cat of catalogItems) {
    const vaultType = resolveFranchiseMediaType(cat.type)
    if (vaultType !== "series") continue
    const match = findVaultMatch(vaultMap, cat, vaultType)
    if (match && match.type === "series" && !match.season_progress) {
      matchedById.set(match.id, match)
    }
  }

  const ids = Array.from(matchedById.keys())
  if (ids.length === 0) return

  const { data } = await supabase
    .from("media_items")
    .select("id, season_progress")
    .in("id", ids)

  if (!Array.isArray(data)) return
  for (const row of data) {
    const target = matchedById.get(row.id)
    if (target) target.season_progress = row.season_progress
  }
}

/**
 * Merges static/DB franchise catalog entries with live Vault status, posters, runtimes,
 * and per-season watched state. Call {@link hydrateMatchedSeriesProgress} beforehand
 * when `vaultMap` was built from {@link FRANCHISE_VAULT_COLUMNS}.
 */
export function mergeCatalogWithVault(
  catalogItems: FranchiseItem[],
  vaultMap: Map<string, MediaItem>
): { items: FranchiseVaultItem[]; inVaultCount: number } {
  let inVaultCount = 0

  const items: FranchiseVaultItem[] = catalogItems.map((cat) => {
    const vaultType = resolveFranchiseMediaType(cat.type)
    const vaultMatch = findVaultMatch(vaultMap, cat, vaultType)
    const seasonNum = extractSeasonNumber(cat.type)

    if (vaultMatch) {
      inVaultCount++
      let isWatched = vaultMatch.status === "watched" || vaultMatch.status === "read"
      let coverUrl = vaultMatch.cover_url || cat.coverUrl

      if (vaultType === "series" && seasonNum && vaultMatch.season_progress) {
        const sData = (vaultMatch.season_progress as Record<string, SeasonData>)[String(seasonNum)]
        if (sData) {
          isWatched = sData.total > 0 && sData.watched >= sData.total
          if (sData.poster_path) {
            coverUrl = `https://image.tmdb.org/t/p/w300${sData.poster_path}`
          }
        }
      }

      const computedRuntime =
        vaultType === "series"
          ? computeSeriesRuntime(
              vaultMatch.season_progress as Record<string, SeasonData> | null,
              vaultMatch.runtime_minutes,
              vaultMatch.episode_count,
              seasonNum,
              cat.runtime
            )
          : vaultMatch.runtime_minutes || cat.runtime

      return {
        ...cat,
        vaultId: vaultMatch.id,
        vaultStatus: vaultMatch.status,
        inVault: true,
        watched: isWatched,
        vaultType: vaultMatch.type,
        coverUrl,
        tmdbId: vaultMatch.tmdb_id || cat.tmdbId,
        googleBooksId: vaultMatch.google_books_id || null,
        totalPages: vaultMatch.total_pages || null,
        seasonNumber: seasonNum,
        runtime: computedRuntime,
      }
    }

    return {
      ...cat,
      inVault: false,
      watched: cat.watched,
      vaultType,
      seasonNumber: seasonNum,
      coverUrl: cat.coverUrl || null,
      tmdbId: cat.tmdbId || null,
    }
  })

  return { items, inVaultCount }
}

/**
 * Fetches deep TMDB or Google Books metadata for a media item (posters, synopsis, runtimes, cast, episodes).
 */
export async function fetchTmdbMetadata(
  title: string,
  type: MediaType,
  year?: number
): Promise<Partial<MediaItem>> {
  if (type === "book") {
    try {
      const results = await searchGoogleBooks(title.trim())
      const match = results?.[0]
      if (!match) return {}
      const info = match.volumeInfo || {}
      const details = match.id ? await fetchBookDetails(match.id, title) : null
      const coverUrl =
        details?.coverUrl ||
        info.imageLinks?.thumbnail?.replace("http://", "https://") ||
        undefined
      return {
        google_books_id: match.id || undefined,
        cover_url: coverUrl,
        synopsis: details?.synopsis || info.description || undefined,
        genres: details?.genres?.length ? details.genres : info.categories || undefined,
        total_pages: details?.totalPages || info.pageCount || undefined,
        author:
          details?.author ||
          (Array.isArray(info.authors) ? info.authors.join(", ") : undefined),
        ingestion_source: "api_enrichment",
      }
    } catch {
      return {}
    }
  }

  const apiKey = process.env.TMDB_API_KEY
  if (!apiKey) return {}

  try {
    if (type === "movie") {
      let searchTitle = title.trim()
      let movieMatch = null

      if (year) {
        const res = await fetch(
          `https://api.themoviedb.org/3/search/movie?api_key=${apiKey}&query=${encodeURIComponent(searchTitle)}&year=${year}`
        )
        if (res.ok) {
          const data = await res.json()
          movieMatch =
            data.results?.find((r: any) => r.release_date?.startsWith(String(year))) ||
            data.results?.[0]
        }
      }

      if (!movieMatch) {
        if (searchTitle.startsWith("Marvel One-Shot: ")) {
          searchTitle = searchTitle.replace("Marvel One-Shot: ", "")
        }
        const res = await fetch(
          `https://api.themoviedb.org/3/search/movie?api_key=${apiKey}&query=${encodeURIComponent(searchTitle)}`
        )
        if (res.ok) {
          const data = await res.json()
          movieMatch = year
            ? data.results?.find((r: any) => r.release_date?.startsWith(String(year))) ||
              data.results?.[0]
            : data.results?.[0]
        }
      }

      if (!movieMatch) return {}

      const detRes = await fetch(
        `https://api.themoviedb.org/3/movie/${movieMatch.id}?api_key=${apiKey}&append_to_response=credits`
      )
      if (!detRes.ok) return { tmdb_id: movieMatch.id }

      const details = await detRes.json()
      const director = details.credits?.crew?.find((c: any) => c.job === "Director")?.name || null
      const genres = details.genres ? details.genres.map((g: any) => g.name) : []
      const coverUrl = details.poster_path
        ? `https://image.tmdb.org/t/p/w500${details.poster_path}`
        : null

      return {
        tmdb_id: movieMatch.id,
        cover_url: coverUrl || undefined,
        synopsis: details.overview || undefined,
        genres: genres.length > 0 ? genres : undefined,
        runtime_minutes: details.runtime || undefined,
        director: director || undefined,
        tmdb_status: details.status || undefined,
        ingestion_source: "api_enrichment",
      }
    } else if (type === "series") {
      const seasonMatch = title.match(/\(Season (\d+)\)/i)
      const seasonNum = seasonMatch ? parseInt(seasonMatch[1]) : null
      const cleanTitle = title.replace(/\s*\(Season \d+\)/i, "").trim()

      const res = await fetch(
        `https://api.themoviedb.org/3/search/tv?api_key=${apiKey}&query=${encodeURIComponent(cleanTitle)}`
      )
      if (!res.ok) return {}

      const data = await res.json()
      const filtered = (data.results || []).filter(
        (r: any) => !r.name.toLowerCase().includes("podcast")
      )
      const seriesMatch = year
        ? filtered.find((r: any) => r.first_air_date?.startsWith(String(year))) || filtered[0]
        : filtered[0]

      if (!seriesMatch) return {}

      const detRes = await fetch(
        `https://api.themoviedb.org/3/tv/${seriesMatch.id}?api_key=${apiKey}`
      )
      if (!detRes.ok) return { tmdb_id: seriesMatch.id }

      const details = await detRes.json()
      const genres = details.genres ? details.genres.map((g: any) => g.name) : []
      let coverUrl = details.poster_path
        ? `https://image.tmdb.org/t/p/w500${details.poster_path}`
        : null
      let synopsis = details.overview
      let seasonCount = details.number_of_seasons || 1
      let episodeCount = details.number_of_episodes || 8
      let seasonProgress: any = null

      if (seasonNum !== null) {
        const seasonInfo = details.seasons?.find((s: any) => s.season_number === seasonNum)
        if (seasonInfo?.poster_path) {
          coverUrl = `https://image.tmdb.org/t/p/w500${seasonInfo.poster_path}`
        }
        if (seasonInfo?.overview) {
          synopsis = seasonInfo.overview
        }

        try {
          const sRes = await fetch(
            `https://api.themoviedb.org/3/tv/${seriesMatch.id}/season/${seasonNum}?api_key=${apiKey}`
          )
          if (sRes.ok) {
            const sData = await sRes.json()
            if (sData.episodes) {
              const epMap: Record<string, any> = {}
              sData.episodes.forEach((ep: any) => {
                epMap[String(ep.episode_number)] = {
                  title: ep.name,
                  air_date: ep.air_date,
                  runtime_minutes: ep.runtime || null,
                  overview: ep.overview,
                  watched: false,
                }
              })
              seasonProgress = {
                [String(seasonNum)]: {
                  total: sData.episodes.length,
                  watched: 0,
                  episodes: epMap,
                },
              }
              episodeCount = sData.episodes.length
              seasonCount = 1
            }
          }
        } catch {
          // ignore individual season fetch error
        }
      }

      return {
        tmdb_id: seriesMatch.id,
        cover_url: coverUrl || undefined,
        synopsis: synopsis || undefined,
        genres: genres.length > 0 ? genres : undefined,
        runtime_minutes: details.episode_run_time?.[0] || undefined,
        season_count: seasonCount,
        episode_count: episodeCount,
        season_progress: seasonProgress || undefined,
        tmdb_status: details.status || undefined,
        next_episode_air_date: details.next_episode_to_air?.air_date || undefined,
        ingestion_source: "api_enrichment",
        last_synced_at: new Date().toISOString(),
      }
    }
  } catch (err) {
    console.warn(`[fetchTmdbMetadata] Error for ${title}:`, err)
  }

  return {}
}

export interface ManualLinkMetadata {
  coverUrl?: string
  synopsis?: string
  genres?: string[]
  runtimeMinutes?: number
  director?: string
  author?: string
  totalPages?: number
  releaseYear?: number
  seasonCount: number | null
  episodeCount: number | null
  seasonProgress: any
  tmdbStatus?: string
}

/**
 * Fetches full TMDB or Google Books details for a manually selected item ID.
 */
export async function fetchManualLinkMetadata(params: {
  franchiseTitle: string
  mediaType: MediaType
  tmdbId?: number
  bookId?: string
  seasonNumber?: number
  apiKey?: string
}): Promise<ManualLinkMetadata> {
  const result: ManualLinkMetadata = {
    seasonCount: null,
    episodeCount: null,
    seasonProgress: null,
  }

  if (params.mediaType === "book") {
    if (!params.bookId) throw new Error("Missing book ID.")
    const details = await fetchBookDetails(params.bookId, params.franchiseTitle)
    result.coverUrl = details?.coverUrl || undefined
    result.synopsis = details?.synopsis || undefined
    result.genres = details?.genres || undefined
    result.totalPages = details?.totalPages || undefined
    result.author = details?.author || undefined
    result.releaseYear = details?.releaseYear || undefined
    return result
  }

  if (params.mediaType === "movie") {
    const res = await fetch(
      `https://api.themoviedb.org/3/movie/${params.tmdbId}?api_key=${params.apiKey}&append_to_response=credits`
    )
    if (!res.ok) throw new Error(`TMDB error ${res.status}: Failed to fetch movie details`)
    const d = await res.json()

    result.coverUrl = d.poster_path ? `https://image.tmdb.org/t/p/w500${d.poster_path}` : undefined
    result.synopsis = d.overview || undefined
    result.genres = d.genres?.map((g: any) => g.name)
    result.runtimeMinutes = d.runtime || undefined
    result.director = d.credits?.crew?.find((c: any) => c.job === "Director")?.name || undefined
    result.releaseYear = d.release_date ? parseInt(d.release_date.substring(0, 4)) : undefined
    result.tmdbStatus = d.status || undefined
    return result
  }

  const res = await fetch(
    `https://api.themoviedb.org/3/tv/${params.tmdbId}?api_key=${params.apiKey}`
  )
  if (!res.ok) throw new Error(`TMDB error ${res.status}: Failed to fetch TV details`)
  const d = await res.json()

  result.coverUrl = d.poster_path ? `https://image.tmdb.org/t/p/w500${d.poster_path}` : undefined
  result.synopsis = d.overview || undefined
  result.genres = d.genres?.map((g: any) => g.name)
  result.runtimeMinutes = d.episode_run_time?.[0] || undefined
  result.tmdbStatus = d.status || undefined
  result.seasonCount = d.number_of_seasons || 1
  result.episodeCount = d.number_of_episodes || 8

  const seasonMatch = params.franchiseTitle.match(/\(Season (\d+)\)/i)
  const seasonNum = params.seasonNumber ?? (seasonMatch ? parseInt(seasonMatch[1]) : null)

  if (seasonNum !== null) {
    const sInfo = d.seasons?.find((s: any) => s.season_number === seasonNum)
    if (sInfo?.poster_path) {
      result.coverUrl = `https://image.tmdb.org/t/p/w500${sInfo.poster_path}`
    }
  }

  if (d.seasons && d.seasons.length > 0) {
    const newProg: Record<string, any> = {}
    for (const s of d.seasons) {
      if (s.episode_count > 0 && s.season_number > 0) {
        try {
          const sRes = await fetch(
            `https://api.themoviedb.org/3/tv/${params.tmdbId}/season/${s.season_number}?api_key=${params.apiKey}`
          )
          if (sRes.ok) {
            const sData = await sRes.json()
            const epMap: Record<string, any> = {}
            if (sData.episodes) {
              sData.episodes.forEach((ep: any) => {
                epMap[String(ep.episode_number)] = {
                  title: ep.name,
                  air_date: ep.air_date,
                  runtime_minutes: ep.runtime || null,
                  overview: ep.overview,
                  watched: false,
                }
              })
            }
            newProg[String(s.season_number)] = {
              total: s.episode_count,
              watched: 0,
              poster_path: s.poster_path || null,
              name: s.name || `Season ${s.season_number}`,
              air_date: s.air_date,
              episodes: epMap,
            }
          }
        } catch {}
      }
    }
    if (Object.keys(newProg).length > 0) result.seasonProgress = newProg
  }

  return result
}
