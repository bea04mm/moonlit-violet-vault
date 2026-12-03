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
  "gemini-3-flash-preview",
  "gemini-3.5-flash-lite",
  "gemini-flash-latest",
] as const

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

async function fetchGuaranteedMealDbRecipes(
  excluded: Set<string>,
  count: number
): Promise<DailySuggestion[]> {
  const attempts = await Promise.all(
    Array.from({ length: count + 4 }, async () => {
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

  const seen = new Set<string>()
  const recipes: DailySuggestion[] = []
  for (const meal of attempts) {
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
      externalId: meal.idMeal,
    })
    if (recipes.length >= count) break
  }
  return recipes
}

/**
 * Generates 16 fresh trending/top picks (4 Movies, 4 Series, 4 Books, 4 Recipes)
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

Suggest 18 standout, trending, or critically buzzed-about picks right now — EXACTLY 6 of each type:
- 6 "movie" (trending or acclaimed recent/new films)
- 6 "series" (popular or buzzed-about TV series — ALWAYS use the base series title like "Stranger Things" or "The Bear", NEVER include season numbers like "Stranger Things 5" or "Season 3")
- 6 "book" (popular or acclaimed novels/non-fiction books)

CRITICAL: Do NOT suggest any title from this list already in the user's vault or recently shown:
${params.excludeTitles.slice(0, 140).join(", ") || "None"}

Return ONLY a JSON object with 18 items:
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
    const recipesPromise = fetchGuaranteedMealDbRecipes(excluded, 4)

    let res: unknown = null
    let lastError: unknown = null

    for (const modelName of GEMINI_MODELS) {
      try {
        const model = genAI.getGenerativeModel({
          model: modelName,
          generationConfig: { responseMimeType: "application/json" },
        })
        res = await model.generateContent(prompt)
        if (res) break
      } catch (err) {
        lastError = err
      }
    }

    if (!res) throw lastError || new Error("All Gemini models failed.")

    const text = (res as { response: { text: () => string } }).response.text()
    const parsed = JSON.parse(text)
    const raw: DailySuggestion[] = Array.isArray(parsed.items) ? parsed.items : []

    const repo = await getMediaRepository()
    const existingAll = await repo.findAll()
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

    // Take up to 4 per type for movies, series, and books
    const picked: DailySuggestion[] = []
    for (const t of SCREEN_BOOK_TYPES) {
      picked.push(...deduped.filter((it) => it.type === t).slice(0, 4))
    }

    const [enrichedMedia, recipeItems] = await Promise.all([
      Promise.all(
        picked.map(async (it) => {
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

    return {
      success: true,
      items: [
        ...enrichedMedia.filter((x): x is NonNullable<typeof x> => x !== null),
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
    const existing = await repo.findByType(suggestion.type)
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
