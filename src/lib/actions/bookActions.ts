/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * @module
 *
 * Server Actions for book search and metadata enrichment
 * (Google Books API with OpenLibrary fallback).
 */
"use server"

import { revalidatePath } from "next/cache"
import { getMediaRepository } from "@/lib/repositories/mediaRepository"
import { formatSynopsis } from "@/lib/utils/formatters"
import type { MediaItem } from "@/lib/supabase/database.types"
import type { GoogleBooksVolumeInfo } from "@/types"

/**
 * Searches the OpenLibrary API for book metadata as a fallback when Google Books fails.
 */
export async function searchOpenLibrary(query: string) {
  try {
    const res = await fetch(
      `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=5`,
      { cache: "no-store" }
    )
    const data = await res.json()
    if (!data.docs) return []

    // Fetch full descriptions in parallel from the Works API
    const docsWithDesc = await Promise.all(
      data.docs.map(async (doc: any) => {
        let description = doc.first_sentence ? doc.first_sentence[0] : ""
        try {
          if (doc.key) {
            const workRes = await fetch(`https://openlibrary.org${doc.key}.json`, {
              cache: "no-store",
            })
            if (workRes.ok) {
              const workData = await workRes.json()
              if (workData.description) {
                description =
                  typeof workData.description === "string"
                    ? workData.description
                    : workData.description.value || description
              }
            }
          }
          /* eslint-disable-next-line @typescript-eslint/no-unused-vars */
        } catch (e) {
          // ignore errors for individual description fetches
        }
        return { ...doc, full_description: description }
      })
    )

    // Map OpenLibrary to Google Books format for seamless UI integration
    return docsWithDesc.map((doc: any) => ({
      id: doc.key,
      volumeInfo: {
        title: doc.title,
        authors: doc.author_name,
        publishedDate: doc.first_publish_year?.toString(),
        description: doc.full_description,
        categories: doc.subject?.slice(0, 3) || [],
        pageCount: doc.number_of_pages_median,
        imageLinks: doc.cover_i
          ? {
              thumbnail: `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`,
              smallThumbnail: `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg`,
            }
          : null,
      },
    }))
  } catch (err) {
    console.error("OpenLibrary fallback failed", err)
    return []
  }
}

/**
 * Searches Google Books for book metadata, falling back to OpenLibrary on failure or empty results.
 */
export async function searchGoogleBooks(query: string) {
  try {
    const apiKey = process.env.GOOGLE_BOOKS_API_KEY
    const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query)}&maxResults=10${apiKey ? `&key=${apiKey}` : ""}`
    const res = await fetch(url, { cache: "no-store" })
    if (!res.ok) {
      console.warn("Google Books API quota exceeded or failed. Falling back to OpenLibrary...")
      return await searchOpenLibrary(query)
    }
    const data = await res.json()
    if (!Array.isArray(data.items) || data.items.length === 0) {
      return await searchOpenLibrary(query)
    }
    return data.items
  } catch (error) {
    console.warn("Failed to search Google Books, trying OpenLibrary...", error)
    return await searchOpenLibrary(query)
  }
}

/**
 * Fetches full details for a book from the volume details endpoint
 * (`https://www.googleapis.com/books/v1/volumes/{volumeId}` or OpenLibrary).
 * Seamlessly falls back to OpenLibrary if Google Books hits quota (429) or lacks high-res covers.
 */
export async function fetchBookDetails(volumeId: string, fallbackQuery?: string) {
  if (!volumeId && !fallbackQuery) return null

  // 1. OpenLibrary key directly
  if (volumeId && (volumeId.startsWith("/works/") || volumeId.startsWith("OL"))) {
    try {
      const cleanKey = volumeId.startsWith("/") ? volumeId : `/${volumeId}`
      const res = await fetch(`https://openlibrary.org${cleanKey}.json`, { cache: "no-store" })
      if (res.ok) {
        const data = await res.json()
        const coverId = Array.isArray(data.covers) && data.covers.length > 0 ? data.covers[0] : null
        return {
          title: data.title as string | undefined,
          coverUrl: coverId ? `https://covers.openlibrary.org/b/id/${coverId}-L.jpg` : undefined,
          synopsis: typeof data.description === "string" ? data.description : data.description?.value,
          totalPages: undefined,
          genres: undefined,
          author: undefined,
          releaseYear: undefined,
        }
      }
    } catch (err) {
      console.warn("OpenLibrary details fetch failed:", err)
    }
  }

  // 2. Google Books volume details endpoint
  let googleData: any = null
  if (volumeId) {
    try {
      const apiKey = process.env.GOOGLE_BOOKS_API_KEY
      const url = `https://www.googleapis.com/books/v1/volumes/${encodeURIComponent(volumeId)}${apiKey ? `?key=${apiKey}` : ""}`
      const res = await fetch(url, { cache: "no-store" })
      if (res.ok) {
        googleData = await res.json()
      } else {
        console.warn(`Google Books volume details returned status ${res.status}. Falling back to OpenLibrary...`)
      }
    } catch (err) {
      console.warn("Google Books volume details fetch failed:", err)
    }
  }

  if (googleData) {
    const info: GoogleBooksVolumeInfo = googleData.volumeInfo || {}
    const links = info.imageLinks

    const rawCover =
      links?.extraLarge ||
      links?.large ||
      links?.medium ||
      links?.small ||
      links?.thumbnail ||
      links?.smallThumbnail

    let coverUrl: string | undefined
    if (rawCover) {
      const sanitized = rawCover.replace("http://", "https://").replace("&edge=curl", "")
      coverUrl =
        !links?.extraLarge && !links?.large && !links?.medium
          ? sanitized.replace(/zoom=[15]/, "zoom=2")
          : sanitized
    }

    // If Google Books only provided a low-res thumbnail, check OpenLibrary for an -L.jpg cover
    const query = fallbackQuery || `${info.title || ""} ${info.authors?.join(" ") || ""}`.trim()
    if (!links?.extraLarge && !links?.large && !links?.medium && query) {
      try {
        const olRes = await fetch(
          `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=1`,
          { cache: "no-store" }
        )
        if (olRes.ok) {
          const olData = await olRes.json()
          const doc = olData.docs?.[0]
          if (doc?.cover_i) {
            coverUrl = `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`
          }
        }
      } catch {
        // preserve Google Books coverUrl
      }
    }

    return {
      title: info.title,
      coverUrl,
      synopsis: info.description ? formatSynopsis(info.description) : undefined,
      totalPages: info.pageCount ? Number(info.pageCount) : undefined,
      genres: info.categories,
      author: info.authors?.join(", "),
      releaseYear: info.publishedDate ? parseInt(info.publishedDate.substring(0, 4)) : undefined,
    }
  }

  // 3. Fallback: Query OpenLibrary search if Google Books is unavailable (e.g. 429 quota)
  if (fallbackQuery) {
    try {
      const olRes = await fetch(
        `https://openlibrary.org/search.json?q=${encodeURIComponent(fallbackQuery)}&limit=1`,
        { cache: "no-store" }
      )
      if (olRes.ok) {
        const olData = await olRes.json()
        const doc = olData.docs?.[0]
        if (doc) {
          return {
            title: doc.title as string | undefined,
            coverUrl: doc.cover_i
              ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`
              : undefined,
            synopsis: doc.first_sentence?.[0] as string | undefined,
            totalPages: doc.number_of_pages_median as number | undefined,
            genres: doc.subject?.slice(0, 3) as string[] | undefined,
            author: doc.author_name?.join(", ") as string | undefined,
            releaseYear: doc.first_publish_year as number | undefined,
          }
        }
      }
    } catch (err) {
      console.warn("OpenLibrary fallback failed:", err)
    }
  }

  return null
}

/**
 * Refreshes an existing book's cover and metadata from the volume details endpoint.
 */
export async function refreshBookDetails(
  id: string
): Promise<{ success: boolean; coverUrl?: string }> {
  const repo = await getMediaRepository()
  const item = await repo.findById(id)
  if (!item || item.type !== "book") return { success: false }

  const fallbackQuery = `${item.title} ${item.author || ""}`.trim()
  let volumeId = item.google_books_id
  if (!volumeId) {
    const searchResults = await searchGoogleBooks(fallbackQuery)
    if (searchResults.length > 0) {
      volumeId = searchResults[0].id
    }
  }

  const details = await fetchBookDetails(volumeId || "", fallbackQuery)
  if (!details) return { success: false }

  const updates: Partial<MediaItem> = {
    google_books_id: volumeId || item.google_books_id,
  }
  if (details.coverUrl) updates.cover_url = details.coverUrl
  if (details.synopsis && (!item.synopsis || item.synopsis.length < 50)) {
    updates.synopsis = details.synopsis
  }
  if (details.totalPages && !item.total_pages) updates.total_pages = details.totalPages
  if (details.genres && (!item.genres || item.genres.length === 0)) {
    updates.genres = details.genres
  }

  await repo.update(id, updates)
  revalidatePath("/", "layout")
  return { success: true, coverUrl: details.coverUrl }
}
