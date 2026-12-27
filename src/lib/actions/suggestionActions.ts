/**
 * Server Actions for AI-powered daily vault suggestions across
 * Movies, Series, Books, and Recipes.
 *
 * @packageDocumentation
 */
"use server"

import { revalidatePath } from "next/cache"
import { GoogleGenerativeAI } from "@google/generative-ai"
import { getMediaRepository } from "@/lib/repositories/mediaRepository"
import { searchExternalMedia, addMediaToVault } from "@/lib/actions/mediaActions"
import type { MediaType } from "@/lib/supabase/database.types"

const GEMINI_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
  "gemini-flash-latest",
  "gemini-2.5-flash",
] as const

/**
 * Fetches fallback movie, series, and book picks from TMDB, Google Books,
 * and Open Library when Gemini is unavailable or vault deduplication leaves gaps.
 */
async function fetchFallbackMediaPicks(
  excluded: Set<string>,
  existingIds: Set<string>,
  existingNormTitles: Set<string>
): Promise<DailySuggestion[]> {
  const tmdbKey = process.env.TMDB_API_KEY
  const picks: DailySuggestion[] = []

  const [moviesRes, seriesRes, booksRes] = await Promise.all([
    tmdbKey
      ? fetch(`https://api.themoviedb.org/3/trending/movie/week?api_key=${tmdbKey}`, {
          cache: "no-store",
        }).catch(() => null)
      : Promise.resolve(null),
    tmdbKey
      ? fetch(`https://api.themoviedb.org/3/trending/tv/week?api_key=${tmdbKey}`, {
          cache: "no-store",
        }).catch(() => null)
      : Promise.resolve(null),
    fetch(
      "https://www.googleapis.com/books/v1/volumes?q=subject:fiction&orderBy=relevance&maxResults=15&langRestrict=en",
      { cache: "no-store" }
    ).catch(() => null),
  ])

  const isAvailable = (type: MediaType, title: string, extId?: string) => {
    const norm = normalize(title)
    if (!norm || excluded.has(norm) || existingNormTitles.has(`${type}:${norm}`)) return false
    if (extId && existingIds.has(`${type}:${extId}`)) return false
    return true
  }

  if (moviesRes?.ok) {
    const data = await moviesRes.json()
    const results = [...(data?.results || [])]
    const pickedMovies: DailySuggestion[] = []
    const collectMovies = (list: typeof results) => {
      for (const m of list) {
        const title = m.title || m.original_title
        const extId = m.id ? String(m.id) : undefined
        if (!title || !isAvailable("movie", title, extId)) continue
        pickedMovies.push({
          title,
          type: "movie",
          year: m.release_date ? parseInt(m.release_date.slice(0, 4), 10) : undefined,
          reason: "Trending on TMDB this week.",
          coverUrl: m.poster_path ? `https://image.tmdb.org/t/p/w500${m.poster_path}` : null,
          externalId: extId,
        })
        if (pickedMovies.length >= 2) break
      }
    }
    collectMovies(results)
    if (pickedMovies.length < 2 && tmdbKey) {
      const [p2, pop] = await Promise.all([
        fetch(`https://api.themoviedb.org/3/trending/movie/week?api_key=${tmdbKey}&page=2`, {
          cache: "no-store",
        }).catch(() => null),
        fetch(`https://api.themoviedb.org/3/movie/now_playing?api_key=${tmdbKey}&page=1`, {
          cache: "no-store",
        }).catch(() => null),
      ])
      if (p2?.ok) collectMovies((await p2.json())?.results || [])
      if (pickedMovies.length < 2 && pop?.ok) collectMovies((await pop.json())?.results || [])
    }
    picks.push(...pickedMovies.slice(0, 2))
  }

  if (seriesRes?.ok) {
    const data = await seriesRes.json()
    const pickedSeries: DailySuggestion[] = []
    const collectSeries = (list: Array<{ name?: string; original_name?: string; id?: number; first_air_date?: string; poster_path?: string }>) => {
      for (const s of list) {
        const title = s.name || s.original_name
        const extId = s.id ? String(s.id) : undefined
        if (!title || !isAvailable("series", title, extId)) continue
        pickedSeries.push({
          title,
          type: "series",
          year: s.first_air_date ? parseInt(s.first_air_date.slice(0, 4), 10) : undefined,
          reason: "Trending series on TMDB this week.",
          coverUrl: s.poster_path ? `https://image.tmdb.org/t/p/w500${s.poster_path}` : null,
          externalId: extId,
        })
        if (pickedSeries.length >= 2) break
      }
    }
    collectSeries(data?.results || [])
    if (pickedSeries.length < 2 && tmdbKey) {
      const p2 = await fetch(
        `https://api.themoviedb.org/3/trending/tv/week?api_key=${tmdbKey}&page=2`,
        { cache: "no-store" }
      ).catch(() => null)
      if (p2?.ok) collectSeries((await p2.json())?.results || [])
    }
    picks.push(...pickedSeries.slice(0, 2))
  }

  const pickedBooks: DailySuggestion[] = []
  if (booksRes?.ok) {
    const data = await booksRes.json()
    for (const b of data?.items || []) {
      const info = b.volumeInfo
      const title = info?.title
      const extId = b.id ? String(b.id) : undefined
      if (!title || !isAvailable("book", title, extId)) continue
      const thumb = info?.imageLinks?.thumbnail || info?.imageLinks?.smallThumbnail || null
      pickedBooks.push({
        title,
        type: "book",
        year: info?.publishedDate ? parseInt(String(info.publishedDate).slice(0, 4), 10) : undefined,
        creator: info?.authors?.[0],
        reason: "Popular fiction pick to read next.",
        coverUrl: thumb ? thumb.replace(/^http:/, "https:") : null,
        externalId: extId,
      })
      if (pickedBooks.length >= 2) break
    }
  }
  if (pickedBooks.length < 2) {
    const olRes = await fetch(
      "https://openlibrary.org/subjects/fiction.json?limit=20",
      { cache: "no-store" }
    ).catch(() => null)
    if (olRes?.ok) {
      const olData = await olRes.json()
      for (const w of olData?.works || []) {
        const title = w.title
        const extId = w.key ? String(w.key) : undefined
        if (!title || !isAvailable("book", title, extId)) continue
        pickedBooks.push({
          title,
          type: "book",
          year: w.first_publish_year ? Number(w.first_publish_year) : undefined,
          creator: w.authors?.[0]?.name,
          reason: "Popular fiction pick from Open Library.",
          coverUrl: w.cover_id ? `https://covers.openlibrary.org/b/id/${w.cover_id}-M.jpg` : null,
          externalId: extId,
        })
        if (pickedBooks.length >= 2) break
      }
    }
  }
  picks.push(...pickedBooks.slice(0, 2))

  return picks
}

export interface DailySuggestion {
  title: string
  type: MediaType
  year?: number
  creator?: string
  reason: string
  coverUrl?: string | null
  externalId?: string
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/[^\w\s]/g, "").replace(/\s+/g, " ").trim()
}

const SCREEN_BOOK_TYPES: MediaType[] = ["movie", "series", "book"]

function stripSeriesSeasonSuffix(title: string): string {
  return title
    .replace(/\s*[:\-–—]?\s*(season|part|vol\.?|volume)\s*\d+$/i, "")
    .replace(/\s+\d+$/, "")
    .trim()
}

/**
 * Fetches up to `count` recipe suggestions from TheMealDB (`random.php`, with
 * `search.php` fallbacks), skipping titles already excluded or in the vault.
 */
async function fetchGuaranteedMealDbRecipes(
  excluded: Set<string>,
  count: number
): Promise<DailySuggestion[]> {
  const seen = new Set<string>()
  const recipes: DailySuggestion[] = []

  const addMeals = (meals: Array<Record<string, string | null | undefined>>) => {
    for (const meal of meals) {
      if (!meal?.strMeal || !meal?.strMealThumb) continue
      const norm = normalize(meal.strMeal)
      if (excluded.has(norm) || seen.has(norm)) continue
      seen.add(norm)
      const meta = [meal.strArea, meal.strCategory].filter(Boolean).join(" ")
      recipes.push({
        title: meal.strMeal,
        type: "recipe",
        creator: meal.strArea || undefined,
        reason: meta ? `${meta} dish to try in your kitchen.` : "Classic dish to cook next.",
        coverUrl: meal.strMealThumb,
        externalId: meal.idMeal || undefined,
      })
      if (recipes.length >= count) break
    }
  }

  const attempts = await Promise.all(
    Array.from({ length: count + 2 }, async () => {
      try {
        const res = await fetch("https://www.themealdb.com/api/json/v1/1/random.php", {
          cache: "no-store",
        })
        if (!res.ok) return null
        const data = await res.json()
        return data?.meals?.[0] || null
      } catch {
        return null
      }
    })
  )
  addMeals(attempts.filter(Boolean))

  if (recipes.length < count) {
    for (const url of [
      "https://www.themealdb.com/api/json/v1/1/search.php?s=",
      "https://www.themealdb.com/api/json/v1/1/search.php?f=c",
    ]) {
      if (recipes.length >= count) break
      try {
        const res = await fetch(url, { cache: "no-store" })
        if (res.ok) {
          const data = await res.json()
          const pool = Array.isArray(data?.meals) ? [...data.meals] : []
          pool.sort(() => Math.random() - 0.5)
          addMeals(pool)
        }
      } catch {
        // ignore fallback failure
      }
    }
  }

  return recipes
}

/**
 * Generates 8 fresh trending/top picks (2 Movies, 2 Series, 2 Books, 2 Recipes)
 * that are not already in the user's vault, enriched with artwork when available.
 */
export async function getDailySuggestionsAction(params: {
  excludeTitles: string[]
  tasteHints?: string[]
}): Promise<{
  success: boolean
  items: DailySuggestion[]
  error?: string
}> {
  const apiKey = process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY
  if (!apiKey) {
    return { success: false, items: [], error: "Gemini API key is not configured." }
  }

  const excluded = new Set(params.excludeTitles.map(normalize))
  const today = new Date().toISOString().slice(0, 10)

  const prompt = `You are a pop-culture curator for a personal media vault.
Today's date: ${today}.
${params.tasteHints?.length ? `User's recent favorites/genres for subtle inspiration: ${params.tasteHints.slice(0, 10).join(", ")}.` : ""}

Suggest 16 standout, trending, or critically buzzed-about picks right now:
- 6 "movie" (trending or acclaimed recent/new films)
- 6 "series" (popular or buzzed-about TV series — ALWAYS use the base series title like "Stranger Things" or "The Bear", NEVER include season numbers like "Stranger Things 5" or "Season 3")
- 4 "book" (popular or acclaimed novels/non-fiction books)

CRITICAL: Do NOT suggest any title from this list already in the user's vault or recently shown:
${params.excludeTitles.slice(0, 200).join(", ") || "None"}

Return ONLY a JSON object with 16 items:
{
  "items": [
    {
      "title": "Exact base title",
      "type": "movie" | "series" | "book",
      "year": 2026,
      "creator": "Director or author",
      "reason": "1 concise sentence (under 15 words) on why it's popping right now."
    }
  ]
}`

  try {
    const genAI = new GoogleGenerativeAI(apiKey)
    const recipesPromise = fetchGuaranteedMealDbRecipes(excluded, 2)
    const existingPromise = getMediaRepository().then((repo) =>
      repo.findAll({ columns: "type, title, tmdb_id, google_books_id" })
    )

    let res: unknown = null

    for (const modelName of GEMINI_MODELS) {
      try {
        const model = genAI.getGenerativeModel({
          model: modelName,
          generationConfig: { responseMimeType: "application/json" },
        })
        res = await model.generateContent(prompt)
        if (res) break
      } catch {
        // try next model or fall back to TMDB/Google Books
      }
    }

    const existingAll = await existingPromise
    const existingIds = new Set(
      existingAll
        .map((e) =>
          e.type === "book"
            ? e.google_books_id
              ? `book:${e.google_books_id}`
              : null
            : e.tmdb_id
              ? `${e.type}:${e.tmdb_id}`
              : null
        )
        .filter((x): x is string => Boolean(x))
    )
    const existingNormTitles = new Set(
      existingAll.map((e) => `${e.type}:${normalize(e.title)}`)
    )

    if (!res) {
      const [fallbackMedia, recipeItems] = await Promise.all([
        fetchFallbackMediaPicks(excluded, existingIds, existingNormTitles),
        recipesPromise,
      ])
      return {
        success: true,
        items: [
          ...fallbackMedia,
          ...recipeItems.filter((r) => !existingNormTitles.has(`recipe:${normalize(r.title)}`)),
        ],
      }
    }

    const text = (res as { response: { text: () => string } }).response.text()
    const parsed = JSON.parse(text)
    const raw: DailySuggestion[] = Array.isArray(parsed.items) ? parsed.items : []

    const seen = new Set<string>()
    const deduped = raw
      .map((it) => ({
        ...it,
        title: it?.type === "series" ? stripSeriesSeasonSuffix(String(it.title || "")) : String(it?.title || "").trim(),
      }))
      .filter((it) => {
        if (!it.title || !SCREEN_BOOK_TYPES.includes(it.type)) return false
        const norm = normalize(it.title)
        const key = `${it.type}:${norm}`
        if (
          excluded.has(norm) ||
          seen.has(key) ||
          existingAll.some((e) => e.type === it.type && normalize(e.title) === norm)
        ) {
          return false
        }
        seen.add(key)
        return true
      })

    // Enrich up to 6 candidates per type first, then take 2 non-duplicate items per type
    const candidates: DailySuggestion[] = []
    for (const t of SCREEN_BOOK_TYPES) {
      candidates.push(...deduped.filter((it) => it.type === t).slice(0, 6))
    }

    const [enrichedMedia, recipeItems] = await Promise.all([
      Promise.all(
        candidates.map(async (it) => {
          try {
            const matches = await searchExternalMedia(it.title, it.type)
            const first = matches?.[0]
            if (first?.externalId && existingIds.has(`${it.type}:${first.externalId}`)) {
              return null
            }
            return {
              ...it,
              coverUrl: first?.coverUrl || null,
              externalId: first?.externalId,
            }
          } catch {
            return { ...it, coverUrl: null }
          }
        })
      ),
      recipesPromise,
    ])

    const validMedia = enrichedMedia.filter((x): x is NonNullable<typeof x> => x !== null)
    const finalMedia: DailySuggestion[] = []
    for (const t of SCREEN_BOOK_TYPES) {
      finalMedia.push(...validMedia.filter((it) => it.type === t).slice(0, 2))
    }

    const needsFallback = SCREEN_BOOK_TYPES.some(
      (t) => finalMedia.filter((it) => it.type === t).length < 2
    )
    if (needsFallback) {
      const fallback = await fetchFallbackMediaPicks(excluded, existingIds, existingNormTitles)
      const existingPicked = new Set(finalMedia.map((it) => `${it.type}:${normalize(it.title)}`))
      for (const t of SCREEN_BOOK_TYPES) {
        const current = finalMedia.filter((it) => it.type === t)
        if (current.length < 2) {
          const extras = fallback
            .filter((it) => it.type === t && !existingPicked.has(`${it.type}:${normalize(it.title)}`))
            .slice(0, 2 - current.length)
          finalMedia.push(...extras)
        }
      }
    }

    finalMedia.sort(
      (a, b) => SCREEN_BOOK_TYPES.indexOf(a.type) - SCREEN_BOOK_TYPES.indexOf(b.type)
    )

    return {
      success: true,
      items: [
        ...finalMedia,
        ...recipeItems.filter(
          (r) => !existingAll.some((e) => e.type === "recipe" && normalize(e.title) === normalize(r.title))
        ),
      ],
    }
  } catch (err) {
    console.error("[getDailySuggestionsAction] Error:", err)
    return {
      success: false,
      items: [],
      error: err instanceof Error ? err.message : "Failed to load daily suggestions.",
    }
  }
}

/**
 * Adds a suggested item directly into the user's Vault.
 */
export async function addSuggestedItemToVaultAction(
  suggestion: DailySuggestion
): Promise<{ success: boolean; message: string }> {
  try {
    const repo = await getMediaRepository()
    const existing = await repo.findByType(suggestion.type, {
      columns: "id, type, title, tmdb_id, google_books_id, release_year",
    })
    const normTitle = normalize(suggestion.title)

    const matches = await searchExternalMedia(suggestion.title, suggestion.type)
    const first = matches?.[0]

    const isDuplicate = existing.some((e) => {
      if (first?.externalId) {
        if (suggestion.type === "book" && e.google_books_id === first.externalId) return true
        if (suggestion.type !== "book" && e.tmdb_id === parseInt(first.externalId, 10)) return true
      }
      return (
        normalize(e.title) === normTitle &&
        (!suggestion.year || !e.release_year || e.release_year === suggestion.year)
      )
    })

    if (isDuplicate) {
      return { success: false, message: `"${suggestion.title}" is already in your vault.` }
    }

    if (first) {
      await addMediaToVault(first)
      return { success: true, message: `Added "${suggestion.title}" to your vault.` }
    }
    const status =
      suggestion.type === "book"
        ? "want_to_read"
        : suggestion.type === "recipe"
          ? "want_to_cook"
          : "want_to_watch"

    await repo.insert({
      type: suggestion.type,
      title: suggestion.title,
      release_year: suggestion.year || null,
      status,
      synopsis: suggestion.reason,
      author: suggestion.type === "book" ? suggestion.creator || null : null,
      director: suggestion.type === "movie" ? suggestion.creator || null : null,
      cover_url: suggestion.coverUrl || null,
      ingestion_source: "manual",
    })

    revalidatePath("/")
    revalidatePath(`/${suggestion.type === "series" ? "series" : `${suggestion.type}s`}`)
    return { success: true, message: `Added "${suggestion.title}" to your vault.` }
  } catch (err) {
    console.error("[addSuggestedItemToVaultAction] Error:", err)
    return {
      success: false,
      message: err instanceof Error ? err.message : "Failed to add suggestion.",
    }
  }
}
