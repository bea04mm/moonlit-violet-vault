/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * @module
 *
 * Server Actions that form the core API boundary between client components and
 * the vault's backend (Supabase via the repository layer and external APIs).
 *
 * Actions here handle:
 *  - External media search (TMDB, Google Books, TheMealDB)
 *  - Adding, updating, deleting, and listing vault items
 *
 * Book-specific helpers live in `./bookActions.ts` and TMDB sync/rematch
 * actions live in `./mediaSyncActions.ts`.
 */
"use server"

import { revalidatePath } from "next/cache"
import { getMediaRepository, LIST_COLUMNS } from "@/lib/repositories/mediaRepository"
import { formatSynopsis } from "@/lib/utils/formatters"
import { fetchBookDetails, searchOpenLibrary } from "./bookActions"
import { applySeasonProgress, fetchTmdbSeasonProgress } from "./mediaSyncActions"
import type {
  MediaItem,
  MediaType,
  MediaStatus,
  IngestionSource,
  SeasonData,
} from "@/lib/supabase/database.types"
import type { TmdbMovieResponse, GoogleBooksItem, MealDbMeal } from "@/types"

/**
 * Normalised search result returned by `searchExternalMedia`.
 * This is the shape passed to `addMediaToVault` to create a new vault item.
 */
export interface SearchResult {
  /**
   * TMDB numeric ID (as string) or Google Books volume ID.
   */
  externalId: string
  type: MediaType
  title: string
  originalTitle?: string
  coverUrl?: string
  releaseYear?: number
  synopsis?: string
  genres?: string[]
  /**
   * Author name â€” books only.
   */
  author?: string
  totalPages?: number
  runtimeMinutes?: number
  episodeCount?: number
  seasonCount?: number
}

const TMDB_API_KEY = process.env.TMDB_API_KEY
const GOOGLE_BOOKS_API_KEY = process.env.GOOGLE_BOOKS_API_KEY

/**
 * Searches the appropriate external API for media matching the given query.
 * - Movies/Series â†’ TMDB
 * - Books â†’ Google Books (falls back to OpenLibrary if quota exceeded)
 * - Recipes â†’ TheMealDB
 * @returns Up to 5 normalised `SearchResult` objects ready for display.
 */
export async function searchExternalMedia(query: string, type: MediaType): Promise<SearchResult[]> {
  if (!query) return []

  if (type === "movie" || type === "series") {
    if (!TMDB_API_KEY) throw new Error("TMDB_API_KEY is missing from environment variables.")

    const endpoint = type === "movie" ? "/search/movie" : "/search/tv"
    const res = await fetch(
      `https://api.themoviedb.org/3${endpoint}?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(query)}&language=en-US&page=1`
    )

    if (!res.ok) {
      const errorText = await res.text()
      throw new Error(`Failed to fetch from TMDB (Status: ${res.status}): ${errorText}`)
    }
    const data = await res.json()

    return (data.results || []).slice(0, 5).map((item: TmdbMovieResponse) => ({
      externalId: String(item.id),
      type,
      title: type === "movie" ? item.title : item.name,
      originalTitle: type === "movie" ? item.original_title : item.original_name,
      coverUrl: item.poster_path ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : undefined,
      releaseYear: item.release_date
        ? parseInt(item.release_date.substring(0, 4))
        : item.first_air_date
          ? parseInt(item.first_air_date.substring(0, 4))
          : undefined,
      synopsis: item.overview || undefined,
    }))
  } else if (type === "book") {
    if (!GOOGLE_BOOKS_API_KEY)
      throw new Error("GOOGLE_BOOKS_API_KEY is missing from environment variables.")

    // Check if query is an ISBN (just numbers/dashes and length 10-13)
    const isIsbn = /^[\d-]{10,17}$/.test(query)
    const searchQuery = isIsbn ? `isbn:${query.replace(/-/g, "")}` : encodeURIComponent(query)

    const res = await fetch(
      `https://www.googleapis.com/books/v1/volumes?q=${searchQuery}&key=${GOOGLE_BOOKS_API_KEY}&maxResults=5`
    )

    if (!res.ok) {
      console.warn("Google Books search failed or quota reached. Falling back to OpenLibrary...")
      const olItems = await searchOpenLibrary(query)
      return olItems.map((item: any) => ({
        externalId: item.id,
        type: "book" as MediaType,
        title: item.volumeInfo?.title || "",
        coverUrl: item.volumeInfo?.imageLinks?.thumbnail,
        releaseYear: item.volumeInfo?.publishedDate
          ? parseInt(item.volumeInfo.publishedDate.substring(0, 4))
          : undefined,
        synopsis: item.volumeInfo?.description,
        author: item.volumeInfo?.authors?.join(", "),
        totalPages: item.volumeInfo?.pageCount,
      }))
    }
    const data = await res.json()

    return (data.items || []).map((item: GoogleBooksItem) => {
      const info = item.volumeInfo
      const links = info.imageLinks
      let coverUrl =
        links?.extraLarge ||
        links?.large ||
        links?.medium ||
        links?.small ||
        links?.thumbnail ||
        links?.smallThumbnail
      if (coverUrl) {
        coverUrl = coverUrl.replace("http://", "https://").replace("&edge=curl", "")
        if (!links?.extraLarge && !links?.large && !links?.medium) {
          coverUrl = coverUrl.replace(/zoom=[15]/, "zoom=2")
        }
      }

      return {
        externalId: item.id,
        type: "book",
        title: info.title || "",
        coverUrl,
        releaseYear: info.publishedDate ? parseInt(info.publishedDate.substring(0, 4)) : undefined,
        synopsis: info.description ? formatSynopsis(info.description) : undefined,
        author: info.authors ? info.authors.join(", ") : undefined,
        totalPages: info.pageCount ? parseInt(String(info.pageCount)) : undefined,
      }
    })
  } else if (type === "recipe") {
    const res = await fetch(
      `https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(query)}`
    )
    if (!res.ok) throw new Error("Failed to fetch recipes from TheMealDB")
    const data = await res.json()
    return (data.meals || []).slice(0, 5).map((meal: MealDbMeal) => {
      // Reconstruct ingredients and measurements from TheMealDB's flat numbered structure (1-20)
      const ingredients = []
      for (let i = 1; i <= 20; i++) {
        const ingredient = meal[`strIngredient${i}`]
        const measure = meal[`strMeasure${i}`]
        if (ingredient && ingredient.trim() !== "") {
          ingredients.push(`${measure ? measure.trim() + " " : ""}${ingredient.trim()}`)
        }
      }

      // Split raw instruction text by line breaks to form an array of steps
      const instructions = meal.strInstructions
        ? meal.strInstructions
            .split(/\r?\n/)
            .map((s: string) => s.trim())
            .filter(Boolean)
        : []

      return {
        externalId: meal.idMeal,
        type: "recipe",
        title: meal.strMeal,
        coverUrl: meal.strMealThumb,
        genres: [meal.strCategory, meal.strArea].filter((g): g is string => Boolean(g)),
        author: meal.strSource ? new URL(meal.strSource).hostname.replace("www.", "") : undefined,
        // Extended attributes for addMediaToVault
        _ingredients: ingredients,
        _instructions: instructions,
        _source_url: meal.strSource || meal.strYoutube,
      } as SearchResult & {
        _ingredients?: string[]
        _instructions?: string[]
        _source_url?: string
      }
    })
  }

  return []
}

/**
 * Searches TMDB across both movies and TV series in a single request.
 * Used by bulk watchlist importers when media type is auto-detected.
 */
export async function searchTmdbMulti(query: string): Promise<SearchResult[]> {
  if (!query || !TMDB_API_KEY) return []

  const res = await fetch(
    `https://api.themoviedb.org/3/search/multi?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(query)}&language=en-US&page=1`
  )
  if (!res.ok) return []

  const data = await res.json()
  return (data.results || [])
    .filter((item: any) => item.media_type === "movie" || item.media_type === "tv")
    .slice(0, 5)
    .map((item: any) => {
      const type: MediaType = item.media_type === "movie" ? "movie" : "series"
      return {
        externalId: String(item.id),
        type,
        title: type === "movie" ? item.title : item.name,
        originalTitle: type === "movie" ? item.original_title : item.original_name,
        coverUrl: item.poster_path
          ? `https://image.tmdb.org/t/p/w500${item.poster_path}`
          : undefined,
        releaseYear: item.release_date
          ? parseInt(item.release_date.substring(0, 4))
          : item.first_air_date
            ? parseInt(item.first_air_date.substring(0, 4))
            : undefined,
        synopsis: item.overview || undefined,
      }
    })
}

/**
 * Adds a search result to the vault as a new `media_items` row.
 * For movies and series, fetches deep details from TMDB (runtime, seasons, episodes)
 * before inserting. New items default to "want_to_watch / want_to_read / want_to_cook".
 */
export async function addMediaToVault(
  result: SearchResult,
  options?: {
    status?: MediaStatus
    userRating?: number
    ingestionSource?: IngestionSource
    skipRevalidate?: boolean
    nextSeason?: number
    nextEpisode?: number
  }
): Promise<void> {
  const repo = await getMediaRepository()

  let runtimeMinutes = result.runtimeMinutes
  let episodeCount = result.episodeCount
  let seasonCount = result.seasonCount
  let seasonProgress: Record<string, SeasonData> | null = null
  let tmdbStatus: string | null = null
  let nextEpisodeAirDate: string | null = null

  let coverUrl = result.coverUrl
  let title = result.title
  let synopsis = result.synopsis
  let author = result.author
  let director: string | null = null
  let totalPages = result.totalPages
  let releaseYear = result.releaseYear
  let genres = result.genres

  if (result.type === "movie" || result.type === "series") {
    const endpoint =
      result.type === "movie" ? `/movie/${result.externalId}` : `/tv/${result.externalId}`
    const tmdbRes = await fetch(
      `https://api.themoviedb.org/3${endpoint}?api_key=${TMDB_API_KEY}&append_to_response=credits`
    )

    if (tmdbRes.ok) {
      const details = await tmdbRes.json()
      if (result.type === "movie") {
        runtimeMinutes = details.runtime
        tmdbStatus = details.status
        director = details.credits?.crew?.find((c: any) => c.job === "Director")?.name || null
      } else {
        episodeCount = details.number_of_episodes
        seasonCount = details.number_of_seasons
        tmdbStatus = details.status
        nextEpisodeAirDate = details.next_episode_to_air?.air_date || null
        director =
          details.created_by?.map((c: any) => c.name).join(", ") ||
          details.credits?.crew?.find((c: any) => c.job === "Director")?.name ||
          null

        if (details.episode_run_time && details.episode_run_time.length > 0) {
          runtimeMinutes = details.episode_run_time[0]
        }

        if (details.seasons && Array.isArray(details.seasons)) {
          seasonProgress = await fetchTmdbSeasonProgress(result.externalId, null, details.seasons)
        }
      }
    }
  } else if (result.type === "book" && result.externalId) {
    try {
      const fallbackQuery = `${result.title} ${result.author || ""}`.trim()
      const bookDetails = await fetchBookDetails(result.externalId, fallbackQuery)
      if (bookDetails) {
        if (bookDetails.coverUrl) coverUrl = bookDetails.coverUrl
        if (bookDetails.title) title = bookDetails.title
        if (bookDetails.synopsis) synopsis = bookDetails.synopsis
        if (bookDetails.author) author = bookDetails.author
        if (bookDetails.totalPages) totalPages = bookDetails.totalPages
        if (bookDetails.releaseYear) releaseYear = bookDetails.releaseYear
        if (bookDetails.genres?.length) genres = bookDetails.genres
      }
    } catch (err) {
      console.warn("Failed to fetch detailed book info from details endpoint:", err)
    }
  }

  const {
    seasonProgress: finalSeasonProgress,
    episodesSeen,
    allAiredWatched,
  } = await applySeasonProgress(seasonProgress, {
    markAllRegular: options?.status === "watched",
    nextSeason: options?.nextSeason,
    nextEpisode: options?.nextEpisode,
  })

  const resolvedStatus: MediaStatus =
    options?.status === "watching" && allAiredWatched
      ? "watched"
      : (options?.status ??
        (result.type === "book"
          ? "want_to_read"
          : result.type === "recipe"
            ? "want_to_cook"
            : "want_to_watch"))

  const newItem: Partial<MediaItem> = {
    type: result.type,
    title,
    original_title: result.originalTitle,
    cover_url: coverUrl,
    release_year: releaseYear,
    synopsis,
    author,
    director,
    genres,
    total_pages: totalPages,
    runtime_minutes: runtimeMinutes,
    episode_count: episodeCount,
    season_count: seasonCount,
    season_progress: finalSeasonProgress,
    episodes_seen: episodesSeen,
    tmdb_status: tmdbStatus,
    next_episode_air_date: nextEpisodeAirDate,
    status: resolvedStatus,
    user_rating: options?.userRating ?? null,
    ingestion_source: options?.ingestionSource ?? "api_enrichment",
    ingredients: (result as any)._ingredients || null,
    instructions: (result as any)._instructions || null,
    // Link external IDs
    ...(result.type === "book"
      ? { google_books_id: result.externalId }
      : result.type === "recipe"
        ? { raw_source_data: { the_meal_db_id: result.externalId } }
        : { tmdb_id: parseInt(result.externalId) }),
  }

  await repo.insert(newItem)

  if (!options?.skipRevalidate) {
    revalidatePath("/", "layout")
  }
}

const SECTION_BY_TYPE: Record<MediaType, string> = {
  movie: "/movies",
  series: "/series",
  book: "/books",
  recipe: "/recipes",
}

function revalidateMediaScope(mediaType?: MediaType, id?: string) {
  if (!mediaType) {
    revalidatePath("/", "layout")
    return
  }
  const section = SECTION_BY_TYPE[mediaType]
  revalidatePath("/")
  revalidatePath(section)
  if (id) revalidatePath(`${section}/${id}`)
  revalidatePath("/analytics")
  revalidatePath("/wrapped")
  if (mediaType !== "recipe") revalidatePath("/franchises")
}

/**
 * Creates a new recipe item with manually entered ingredients and instructions.
 * Parses the multi-line textarea values into arrays (one item per line).
 * @returns The UUID of the newly created recipe item.
 */
export async function createManualRecipe(formData: FormData): Promise<string> {
  const repo = await getMediaRepository()

  const title = formData.get("title") as string
  const coverUrl = formData.get("cover_url") as string
  const ingredientsStr = formData.get("ingredients") as string
  const instructionsStr = formData.get("instructions") as string

  if (!title) throw new Error("Title is required")

  const ingredients = ingredientsStr
    ? ingredientsStr
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean)
    : []
  const instructions = instructionsStr
    ? instructionsStr
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean)
    : []

  const newItem: Partial<MediaItem> = {
    type: "recipe",
    title,
    cover_url: coverUrl || undefined,
    ingredients,
    instructions,
    status: "want_to_cook",
    ingestion_source: "manual",
  }

  const saved = await repo.insert(newItem)
  revalidateMediaScope("recipe", saved.id)
  return saved.id
}

/**
 * Updates fields on an existing vault item and persists them to the database.
 * Auto-fills `start_date` when status changes to "reading"/"watching",
 * auto-fills `date_completed` when status changes to "read"/"watched" (only if unset),
 * and completes `pages_read` to `total_pages` when a book is marked "read".
 */
export async function updateMediaProgress(
  id: string,
  updates: Partial<MediaItem>,
  mediaType?: MediaType
): Promise<void> {
  const repo = await getMediaRepository()

  const cleanedUpdates = Object.fromEntries(
    /* eslint-disable-next-line @typescript-eslint/no-unused-vars */
    Object.entries(updates).filter(([_, v]) => v !== undefined)
  )

  const needsStartDate =
    (cleanedUpdates.status === "reading" || cleanedUpdates.status === "watching") &&
    !cleanedUpdates.start_date
  const needsCompletedDate =
    (cleanedUpdates.status === "read" || cleanedUpdates.status === "watched") &&
    !cleanedUpdates.date_completed
  const needsBookPagesComplete =
    cleanedUpdates.status === "read" && cleanedUpdates.pages_read === undefined

  if (needsStartDate || needsCompletedDate || needsBookPagesComplete) {
    const currentItem = await repo.findById(id)
    if (currentItem) {
      if (needsStartDate && !currentItem.start_date) {
        cleanedUpdates.start_date = new Date().toISOString()
      }
      if (needsCompletedDate && !currentItem.date_completed) {
        cleanedUpdates.date_completed = new Date().toISOString()
      }
      if (
        needsBookPagesComplete &&
        currentItem.type === "book" &&
        currentItem.total_pages &&
        currentItem.pages_read < currentItem.total_pages
      ) {
        cleanedUpdates.pages_read = currentItem.total_pages
      }
    }
  }

  await repo.update(id, cleanedUpdates)
  revalidateMediaScope(mediaType ?? (cleanedUpdates.type as MediaType | undefined), id)
}

/**
 * Permanently removes an item from the vault and revalidates affected routes.
 */
export async function deleteMediaFromVault(id: string, mediaType?: MediaType): Promise<void> {
  const repo = await getMediaRepository()
  await repo.delete(id)
  revalidateMediaScope(mediaType, id)
}

/**
 * Fetches all media items for the command palette.
 */
export async function getAllMediaAction(): Promise<MediaItem[]> {
  const repo = await getMediaRepository()
  return repo.findAll({ columns: LIST_COLUMNS })
}

/**
 * Fetches all unique tags used across media items in the user's vault.
 */
export async function getAllVaultTagsAction(): Promise<string[]> {
  const repo = await getMediaRepository()
  const items = await repo.findAll({ columns: "tags" })
  const tagSet = new Set<string>()

  for (const item of items) {
    if (item.tags && Array.isArray(item.tags)) {
      for (const t of item.tags) {
        if (t && typeof t === "string" && t.trim()) {
          tagSet.add(t.trim())
        }
      }
    }
  }

  return Array.from(tagSet).sort((a, b) => a.localeCompare(b))
}
