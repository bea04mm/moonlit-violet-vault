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

function extractIsbnDigits(query: string): string | null {
  const stripped = query.trim().replace(/^isbn:\s*/i, "").replace(/[-\s]/g, "")
  return /^(?:\d{13}|\d{9}[\dXx])$/.test(stripped) ? stripped.toUpperCase() : null
}

function pickGoogleIsbn(
  identifiers?: { type?: string; identifier?: string }[]
): string | undefined {
  if (!Array.isArray(identifiers)) return undefined
  const isbn13 = identifiers.find((id) => id.type === "ISBN_13" && id.identifier)
  if (isbn13?.identifier) return isbn13.identifier
  const isbn10 = identifiers.find((id) => id.type === "ISBN_10" && id.identifier)
  return isbn10?.identifier
}

/**
 * Searches the OpenLibrary API for book metadata as a fallback when Google Books fails.
 */
export async function searchOpenLibrary(query: string) {
  try {
    const isbnDigits = extractIsbnDigits(query)
    const primaryUrl = isbnDigits
      ? `https://openlibrary.org/search.json?isbn=${encodeURIComponent(isbnDigits)}&limit=5`
      : `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=5`

    let res = await fetch(primaryUrl, { cache: "no-store" })
    let data = await res.json()
    if (isbnDigits && (!data.docs || data.docs.length === 0)) {
      res = await fetch(
        `https://openlibrary.org/search.json?q=${encodeURIComponent(isbnDigits)}&limit=5`,
        { cache: "no-store" }
      )
      data = await res.json()
    }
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
        industryIdentifiers: (() => {
          const picked =
            (Array.isArray(doc.isbn)
              ? doc.isbn.find((code: string) => code.length === 13) || doc.isbn[0]
              : undefined) || isbnDigits
          return picked
            ? [{ type: picked.length === 13 ? "ISBN_13" : "ISBN_10", identifier: picked }]
            : undefined
        })(),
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
    const isbnDigits = extractIsbnDigits(query)
    const normalizedQuery = isbnDigits ? `isbn:${isbnDigits}` : query
    const apiKey = process.env.GOOGLE_BOOKS_API_KEY
    const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(normalizedQuery)}&maxResults=10${apiKey ? `&key=${apiKey}` : ""}`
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
      const cleanKey = volumeId.startsWith("/") ? volumeId : `/works/${volumeId}`
      const [workRes, searchRes] = await Promise.all([
        fetch(`https://openlibrary.org${cleanKey}.json`, { cache: "no-store" }),
        fallbackQuery
          ? fetch(
              `https://openlibrary.org/search.json?q=${encodeURIComponent(fallbackQuery)}&limit=1`,
              { cache: "no-store" }
            )
          : Promise.resolve(null),
      ])
      if (workRes.ok) {
        const data = await workRes.json()
        const doc = searchRes && searchRes.ok ? (await searchRes.json()).docs?.[0] : null
        const coverId =
          (Array.isArray(data.covers) && data.covers.length > 0 ? data.covers[0] : null) ??
          doc?.cover_i ??
          null
        const rawDesc =
          typeof data.description === "string" ? data.description : data.description?.value
        return {
          title: (data.title || doc?.title) as string | undefined,
          coverUrl: coverId ? `https://covers.openlibrary.org/b/id/${coverId}-L.jpg` : undefined,
          synopsis: rawDesc ? formatSynopsis(rawDesc) : (doc?.first_sentence?.[0] as string | undefined),
          totalPages: doc?.number_of_pages_median as number | undefined,
          genres: (data.subjects?.slice(0, 3) || doc?.subject?.slice(0, 3)) as string[] | undefined,
          author: doc?.author_name?.join(", ") as string | undefined,
          releaseYear: doc?.first_publish_year as number | undefined,
          isbn: (Array.isArray(doc?.isbn)
            ? doc.isbn.find((c: string) => c.length === 13) || doc.isbn[0]
            : undefined) as string | undefined,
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
      isbn: pickGoogleIsbn(info.industryIdentifiers),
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
            isbn: (Array.isArray(doc.isbn)
              ? doc.isbn.find((c: string) => c.length === 13) || doc.isbn[0]
              : undefined) as string | undefined,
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
 * Refreshes an existing book's cover and metadata from Google Books / OpenLibrary.
 */
export async function refreshBookDetails(
  id: string
): Promise<{ success: boolean; message: string; coverUrl?: string }> {
  const repo = await getMediaRepository()
  const item = await repo.findById(id)
  if (!item || item.type !== "book") {
    return { success: false, message: "Book not found." }
  }

  const fallbackQuery = `${item.title} ${item.author || ""}`.trim()
  let volumeId = item.google_books_id
  if (!volumeId) {
    const searchResults = await searchGoogleBooks(fallbackQuery)
    if (searchResults.length > 0) {
      volumeId = searchResults[0].id
    }
  }

  const details = await fetchBookDetails(volumeId || "", fallbackQuery)
  if (!details) {
    return { success: false, message: "Could not find matching book details." }
  }

  const updates: Partial<MediaItem> = {
    google_books_id: volumeId || item.google_books_id,
  }
  if (details.coverUrl) updates.cover_url = details.coverUrl
  if (details.author && !item.author) updates.author = details.author
  if (details.releaseYear && !item.release_year) updates.release_year = details.releaseYear
  if (details.synopsis && (!item.synopsis || item.synopsis.length < 50)) {
    updates.synopsis = details.synopsis
  }
  if (details.totalPages && !item.total_pages) updates.total_pages = details.totalPages
  if (details.isbn && !item.isbn) updates.isbn = details.isbn
  if (details.genres && (!item.genres || item.genres.length === 0)) {
    updates.genres = details.genres
  }

  await repo.update(id, updates)
  revalidatePath(`/books/${id}`)
  revalidatePath("/books")
  revalidatePath("/")
  return {
    success: true,
    message: `Updated "${item.title}" metadata & cover.`,
    coverUrl: details.coverUrl,
  }
}

/**
 * Bulk-enriches books in the vault with high-res covers, page counts, authors, genres, and synopses.
 */
export async function syncAllBooksAction(
  forceAll = false
): Promise<{ success: boolean; message: string }> {
  try {
    const repo = await getMediaRepository()
    const allBooks = await repo.findAll({ type: "book" })
    const targets = forceAll
      ? allBooks
      : allBooks.filter(
          (b) =>
            !b.cover_url ||
            !b.total_pages ||
            !b.author ||
            !b.synopsis ||
            !b.genres ||
            b.genres.length === 0
        )

    if (targets.length === 0) {
      return { success: true, message: "All books already have complete metadata." }
    }

    let updatedCount = 0
    for (let i = 0; i < targets.length; i += 5) {
      const batch = targets.slice(i, i + 5)
      await Promise.all(
        batch.map(async (book) => {
          const fallbackQuery = `${book.title} ${book.author || ""}`.trim()
          let volumeId = book.google_books_id
          if (!volumeId) {
            const matches = await searchGoogleBooks(fallbackQuery)
            if (matches.length > 0) volumeId = matches[0].id
          }
          const details = await fetchBookDetails(volumeId || "", fallbackQuery)
          if (!details) return

          const updates: Partial<MediaItem> = {}
          if (volumeId && !book.google_books_id) updates.google_books_id = volumeId
          if (details.coverUrl && (!book.cover_url || book.cover_url.includes("books.google"))) {
            updates.cover_url = details.coverUrl
          }
          if (details.author && !book.author) updates.author = details.author
          if (details.releaseYear && !book.release_year) updates.release_year = details.releaseYear
          if (details.totalPages && !book.total_pages) updates.total_pages = details.totalPages
          if (details.isbn && !book.isbn) updates.isbn = details.isbn
          if (details.synopsis && (!book.synopsis || book.synopsis.length < 50)) {
            updates.synopsis = details.synopsis
          }
          if (details.genres?.length && (!book.genres || book.genres.length === 0)) {
            updates.genres = details.genres
          }

          if (Object.keys(updates).length > 0) {
            await repo.update(book.id, updates)
            updatedCount++
          }
        })
      )
    }

    revalidatePath("/books")
    revalidatePath("/")
    return {
      success: true,
      message:
        updatedCount > 0
          ? `Updated metadata for ${updatedCount} book${updatedCount === 1 ? "" : "s"}.`
          : `Checked ${targets.length} book${targets.length === 1 ? "" : "s"} — all up to date.`,
    }
  } catch (err) {
    return {
      success: false,
      message: err instanceof Error ? err.message : "Failed to update books.",
    }
  }
}

/**
 * Creates a manually entered book in the vault without requiring an external API match.
 */
export async function createManualBook(input: {
  title: string
  author?: string
  isbn?: string
  totalPages?: number
  releaseYear?: number
  coverUrl?: string
  synopsis?: string
  status?: MediaItem["status"]
}): Promise<string> {
  const title = input.title.trim()
  if (!title) throw new Error("Title is required")

  const repo = await getMediaRepository()
  const status = input.status || "want_to_read"
  const totalPages = input.totalPages && input.totalPages > 0 ? input.totalPages : null
  const now = new Date().toISOString()

  const saved = await repo.insert({
    type: "book",
    title,
    author: input.author?.trim() || null,
    isbn: input.isbn?.trim().replace(/[-\s]/g, "") || null,
    total_pages: totalPages,
    pages_read: status === "read" && totalPages ? totalPages : 0,
    release_year: input.releaseYear && input.releaseYear > 0 ? input.releaseYear : null,
    cover_url: input.coverUrl?.trim() || null,
    synopsis: input.synopsis?.trim() || null,
    status,
    start_date: status === "reading" || status === "read" ? now : null,
    date_completed: status === "read" ? now : null,
    ingestion_source: "manual",
  })

  revalidatePath("/books")
  revalidatePath("/")
  revalidatePath("/analytics")
  return saved.id
}
