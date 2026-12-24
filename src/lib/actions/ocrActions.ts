/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * @module
 *
 * Server Actions for AI-powered media extraction from images.
 * Uses the Google Gemini Vision API to:
 *  - Recognise movie/series/book title lists from screenshots.
 *  - Extract full recipes (ingredients + instructions) from recipe photos.
 * Extracted items are then automatically ingested into the vault via the
 * existing `searchExternalMedia` / `addMediaToVault` pipeline.
 *
 * Called from the Import page's "Magic AI Scanner" section.
 */
"use server"

import { GoogleGenerativeAI } from "@google/generative-ai"
import { searchExternalMedia, addMediaToVault } from "./mediaActions"
import type { MediaType, MediaItem } from "@/lib/supabase/database.types"

/**
 * Candidate Gemini models in order of preference.
 * Defaults to the Google-recommended modern model (gemini-3.8-flash) and gracefully falls
 * back if high-demand (503) or rate limits occur.
 */
const GEMINI_MODELS = [
  "gemini-3.8-flash",
  "gemini-3-flash-preview",
  "gemini-3.5-flash-lite",
  "gemini-flash-latest",
] as const

/**
 * System instruction sent to Gemini on every image analysis request.
 * Defines the expected output format (JSON array) and the two extraction modes:
 * media title lists and full recipe objects.
 */
const SYSTEM_PROMPT = `You are an AI assistant that extracts media titles and full recipes from images.
The user will show you a screenshot or a photo.
1. If it's a list of media (movies, series, books), extract their titles.
2. If it's a photo of a recipe (handwritten, printed, or a screenshot), extract the recipe.
Return ONLY a JSON array of objects.

For media titles:
[{"title": "Dune: Part Two", "type": "movie"}]
Valid types: "movie", "series", "book".

For full recipes:
[{"title": "Bacalhau à Brás", "type": "recipe", "ingredients": ["1 onion", "2 potatoes"], "instructions": ["Chop onion", "Fry potatoes"]}]

If no recognizable media or recipes are found, return an empty array: []`

/**
 * Sends an image to Gemini Vision and returns a list of recognised media titles or recipes.
 * @param formData - Must contain `image` (base64 data URL), `mimeType`, and `mediaType`.
 * @returns `OcrResponse` with a `titles` array on success or an `error` string on failure.
 */
export async function extractTitlesFromImage(formData: FormData) {
  try {
    /**
     * The base64 encoded image string extracted from the form data.
     */
    const base64Image = formData.get("image") as string
    /**
     * The MIME type of the uploaded image.
     */
    const mimeType = formData.get("mimeType") as string
    /**
     * The Google API key for authenticating Gemini Vision requests.
     */
    const apiKey = process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY
    if (!apiKey) throw new Error("Missing GOOGLE_API_KEY in environment variables.")

    /**
     * The initialized Google Generative AI client.
     */
    const genAI = new GoogleGenerativeAI(apiKey)
    const userPrompt = `Extract all visible media titles or recipes from this image and return them as a JSON array.`

    let result: any = null
    let lastError: any = null

    for (const modelName of GEMINI_MODELS) {
      try {
        const model = genAI.getGenerativeModel({
          model: modelName,
          systemInstruction: SYSTEM_PROMPT,
        })
        result = await model.generateContent([
          {
            inlineData: {
              data: base64Image.replace(/^data:image\/\w+;base64,/, ""),
              mimeType: mimeType,
            },
          },
          userPrompt,
        ])
        if (result) break
      } catch (err: any) {
        lastError = err
        console.warn(`[OCR] Model ${modelName} failed, trying fallback:`, err?.message || err)
      }
    }

    if (!result) {
      throw lastError || new Error("Failed to extract content with available Gemini models.")
    }

    /**
     * The text payload extracted from the model's response.
     */
    const text = result.response.text()
    /**
     * The cleaned text with markdown code block formatting removed.
     */
    // Strip markdown formatting from the Gemini response to safely parse the raw JSON string
    const cleaned = text.replace(/```(?:json)?\s*|\s*```/g, "").trim()
    /**
     * The parsed JSON array of extracted titles or recipes.
     */
    let titles
    try {
      titles = JSON.parse(cleaned)
    } catch (parseErr: any) {
      console.error("JSON Parse Error on Gemini output:", cleaned)
      return { success: false, error: "JSON Parse failed: " + parseErr.message, titles: [] }
    }

    if (Array.isArray(titles)) {
      // Force a flat structure to prevent Next.js Server Action nesting errors
      const safeTitles = titles
        .map((t: any) => ({
          title: String(t?.title || t || ""),
          type: String(t?.type || "movie"),
          ingredients: Array.isArray(t?.ingredients) ? t.ingredients.map(String) : undefined,
          instructions: Array.isArray(t?.instructions) ? t.instructions.map(String) : undefined,
        }))
        .filter((t) => t.title.trim().length > 0)

      return { success: true, titles: safeTitles }
    }
    return { success: false, error: "Response was not an array", titles: [] }
  } catch (error: any) {
    console.error("OCR Error:", error)
    return { success: false, error: error.message || "Failed to extract titles", titles: [] }
  }
}

/**
 * Takes a single extracted item (title + type) and ingests it into the vault.
 * - For recipes with ingredient/instruction data, creates the item directly.
 * - For movies/series/books, searches the appropriate external API and adds
 *   the best match automatically.
 */
export async function ingestExtractedTitle(item: any) {
  try {
    if (item.type === "recipe" && (item.ingredients?.length > 0 || item.instructions?.length > 0)) {
      // Use dynamic imports to bypass potential circular dependencies or top-level execution side-effects
      const { getMediaRepository } = await import("@/lib/repositories/mediaRepository")
      const { revalidatePath } = await import("next/cache")

      const repo = await getMediaRepository()
      const newItem: Partial<MediaItem> = {
        type: "recipe",
        title: item.title,
        ingredients: item.ingredients || [],
        instructions: item.instructions || [],
        status: "want_to_cook",
        ingestion_source: "ocr_screenshot",
      }
      const saved = await repo.insert(newItem)
      revalidatePath("/", "layout")
      return { success: true, match: { title: item.title, type: "recipe", externalId: saved.id } }
    }

    /**
     * The array of potential matches retrieved from external media APIs.
     */
    const results = await searchExternalMedia(item.title, item.type as MediaType)
    if (results && results.length > 0) {
      const bestMatch = results[0]
      await addMediaToVault(bestMatch)
      return { success: true, match: bestMatch }
    }
    return { success: false, error: "No matches found" }
  } catch (error: any) {
    console.error("Ingest Error:", error)
    return { success: false, error: error.message }
  }
}

export interface ScrapedRecipeData {
  title: string
  author?: string
  cover_url?: string
  recipe_yield?: string
  prep_time_minutes?: number
  cook_time_minutes?: number
  ingredients: string[]
  instructions: string[]
}

function parseIsoDurationMinutes(raw: unknown): number | undefined {
  if (typeof raw === "number" && raw > 0) return Math.round(raw)
  if (typeof raw !== "string") return undefined
  const match = raw.match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/i)
  if (!match) return undefined
  const mins =
    Number(match[1] || 0) * 1440 + Number(match[2] || 0) * 60 + Number(match[3] || 0)
  return mins > 0 ? mins : undefined
}

function findRecipeJsonLd(node: any): any {
  if (!node) return null
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findRecipeJsonLd(item)
      if (found) return found
    }
    return null
  }
  if (typeof node === "object") {
    const type = node["@type"]
    if (type === "Recipe" || (Array.isArray(type) && type.includes("Recipe"))) return node
    if (node["@graph"]) return findRecipeJsonLd(node["@graph"])
  }
  return null
}

function flattenInstructions(raw: any): string[] {
  if (!raw) return []
  if (typeof raw === "string") {
    return raw
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
  }
  if (Array.isArray(raw)) return raw.flatMap(flattenInstructions)
  if (typeof raw === "object") {
    if (Array.isArray(raw.itemListElement)) return flattenInstructions(raw.itemListElement)
    const text = raw.text || raw.name
    return typeof text === "string" && text.trim() ? [text.trim()] : []
  }
  return []
}

/**
 * Extracts structured recipe data from a recipe webpage URL using Schema.org JSON-LD
 * first, falling back to Gemini extraction on cleaned page text when JSON-LD is absent.
 */
export async function scrapeRecipeFromUrlAction(
  url: string
): Promise<{ success: boolean; data?: ScrapedRecipeData; error?: string }> {
  try {
    const parsedUrl = new URL(url.trim())
    const hostAuthor = parsedUrl.hostname.replace(/^www\./, "")
    const res = await fetch(parsedUrl.toString(), {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
      },
      cache: "no-store",
    })
    if (!res.ok) {
      return { success: false, error: `Could not load recipe URL (HTTP ${res.status}).` }
    }
    const html = await res.text()

    // 1. Fast & exact Schema.org application/ld+json Recipe parser
    const ldMatches = html.matchAll(
      /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
    )
    for (const match of ldMatches) {
      try {
        const parsed = JSON.parse(match[1].trim())
        const recipe = findRecipeJsonLd(parsed)
        if (recipe && recipe.name) {
          const rawImg = Array.isArray(recipe.image) ? recipe.image[0] : recipe.image
          const coverUrl =
            typeof rawImg === "string" ? rawImg : typeof rawImg?.url === "string" ? rawImg.url : undefined
          const rawAuthor = Array.isArray(recipe.author) ? recipe.author[0] : recipe.author
          const author =
            (typeof rawAuthor === "string" ? rawAuthor : rawAuthor?.name) || hostAuthor
          const rawYield = Array.isArray(recipe.recipeYield)
            ? recipe.recipeYield[0]
            : recipe.recipeYield

          return {
            success: true,
            data: {
              title: String(recipe.name).trim(),
              author: String(author).trim(),
              cover_url: coverUrl,
              recipe_yield: rawYield ? String(rawYield).trim() : undefined,
              prep_time_minutes: parseIsoDurationMinutes(recipe.prepTime),
              cook_time_minutes:
                parseIsoDurationMinutes(recipe.cookTime) ??
                parseIsoDurationMinutes(recipe.totalTime),
              ingredients: Array.isArray(recipe.recipeIngredient)
                ? recipe.recipeIngredient.map((s: any) => String(s).trim()).filter(Boolean)
                : [],
              instructions: flattenInstructions(recipe.recipeInstructions),
            },
          }
        }
      } catch {
        // continue scanning other JSON-LD blocks
      }
    }

    // 2. Gemini fallback on stripped HTML text
    const apiKey =
      process.env.GOOGLE_API_KEY ||
      process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
      process.env.GEMINI_API_KEY
    if (!apiKey) {
      return {
        success: false,
        error: "No structured recipe metadata found on page (and Gemini API key is not configured).",
      }
    }

    const ogImage = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1]
    const cleanText = html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 18000)

    const genAI = new GoogleGenerativeAI(apiKey)
    const prompt = `Extract the recipe from this webpage text (${hostAuthor}) and return ONLY a JSON object with keys:
{"title": string, "author": string, "recipe_yield": string, "prep_time_minutes": number | null, "cook_time_minutes": number | null, "ingredients": string[], "instructions": string[]}

Webpage text:
${cleanText}`

    for (const modelName of GEMINI_MODELS) {
      try {
        const model = genAI.getGenerativeModel({ model: modelName })
        const out = await model.generateContent(prompt)
        const jsonText = out.response
          .text()
          .replace(/```(?:json)?\s*|\s*```/g, "")
          .trim()
        const obj = JSON.parse(jsonText)
        if (obj?.title) {
          return {
            success: true,
            data: {
              title: String(obj.title).trim(),
              author: String(obj.author || hostAuthor).trim(),
              cover_url: ogImage,
              recipe_yield: obj.recipe_yield ? String(obj.recipe_yield).trim() : undefined,
              prep_time_minutes: obj.prep_time_minutes ? Number(obj.prep_time_minutes) : undefined,
              cook_time_minutes: obj.cook_time_minutes ? Number(obj.cook_time_minutes) : undefined,
              ingredients: Array.isArray(obj.ingredients) ? obj.ingredients.map(String) : [],
              instructions: Array.isArray(obj.instructions) ? obj.instructions.map(String) : [],
            },
          }
        }
      } catch {
        // try next fallback model
      }
    }

    return { success: false, error: "Could not extract a recipe from that URL." }
  } catch (err: any) {
    return { success: false, error: err?.message || "Invalid or unreachable recipe URL." }
  }
}
