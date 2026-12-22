/**
 * Client component for fixing or editing book metadata (cover, edition, ISBN, pages, synopsis).
 * Provides two modes inside a portaled modal: re-search Google Books / OpenLibrary by
 * title, author, or ISBN, or edit all metadata fields inline.
 * Only renders for items with `type === "book"`.
 *
 * @packageDocumentation
 */
"use client"

import { useState, useEffect } from "react"
import { createPortal } from "react-dom"
import { useRouter } from "next/navigation"
import SearchIcon from "@mui/icons-material/Search"
import Image from "next/image"
import { updateMediaProgress } from "@/lib/actions/mediaActions"
import {
  searchGoogleBooks,
  fetchBookDetails,
  refreshBookDetails,
} from "@/lib/actions/bookActions"
import { toast } from "sonner"
import type { MediaItem } from "@/lib/supabase/database.types"
import type { GoogleBooksItem } from "@/types"

/**
 * Button + dialog that allows re-matching a book to the correct Google Books entry.
 * Shown on the book detail page below the cover image.
 */
export function BookMatchFixer({ item }: { item: MediaItem }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState(item.title)
  const [loading, setLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [results, setResults] = useState<GoogleBooksItem[]>([])
  const [mode, setMode] = useState<"search" | "edit">("search")
  const [savingEdit, setSavingEdit] = useState(false)
  const [editDraft, setEditDraft] = useState({
    title: item.title,
    author: item.author || "",
    isbn: item.isbn || "",
    releaseYear: item.release_year ? String(item.release_year) : "",
    totalPages: item.total_pages ? String(item.total_pages) : "",
    coverUrl: item.cover_url || "",
    synopsis: item.synopsis || "",
  })

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [open])

  /**
   * Refreshes high-res cover and details directly from the details endpoint.
   */
  const handleRefreshCover = async () => {
    setRefreshing(true)
    try {
      const res = await refreshBookDetails(item.id)
      if (res.success) {
        toast.success("High-res cover updated from details endpoint!")
        router.refresh()
        setOpen(false)
      } else {
        toast.error("Could not find matching book details. Please search below.")
      }
    } catch (e) {
      toast.error(`Refresh failed: ${e instanceof Error ? e.message : "Unknown error"}`)
    } finally {
      setRefreshing(false)
    }
  }

  /**
   * Initiates a search against the Google Books API using the provided query and updates the results list.
   */
  const handleSearch = async () => {
    if (!query) return
    setLoading(true)
    try {
      // Fetch matching books from Google Books API
      const items = await searchGoogleBooks(query)
      setResults(items)
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Unknown error"
      toast.error(`Failed to search: ${msg}`)
    } finally {
      setLoading(false)
    }
  }

  /**
   * Saves manually edited metadata fields directly to the book record.
   */
  const handleSaveManualEdit = async () => {
    if (!editDraft.title.trim()) return
    setSavingEdit(true)
    try {
      await updateMediaProgress(
        item.id,
        {
          title: editDraft.title.trim(),
          author: editDraft.author.trim() || null,
          isbn: editDraft.isbn.trim().replace(/[-\s]/g, "") || null,
          release_year: editDraft.releaseYear ? Number(editDraft.releaseYear) : null,
          total_pages: editDraft.totalPages ? Number(editDraft.totalPages) : null,
          cover_url: editDraft.coverUrl.trim() || null,
          synopsis: editDraft.synopsis.trim() || null,
        },
        "book"
      )
      toast.success("Book details updated!")
      router.refresh()
      setOpen(false)
    } catch (e) {
      toast.error(`Failed to update book: ${e instanceof Error ? e.message : "Unknown error"}`)
    } finally {
      setSavingEdit(false)
    }
  }

  /**
   * Selects a book from the search results, merges its metadata with the current item, and saves the update.
   */
  const handleSelect = async (book: GoogleBooksItem) => {
    setLoading(true)
    try {
      const info = book.volumeInfo
      const fallbackQuery =
        `${info.title || item.title} ${info.authors?.join(" ") || item.author || ""}`.trim()
      const details = await fetchBookDetails(book.id, fallbackQuery)
      const coverUrl =
        details?.coverUrl ||
        info.imageLinks?.extraLarge ||
        info.imageLinks?.large ||
        info.imageLinks?.medium ||
        info.imageLinks?.thumbnail ||
        info.imageLinks?.smallThumbnail ||
        null
      const cleanCover = coverUrl
        ? coverUrl.replace("http://", "https://").replace("&edge=curl", "")
        : null

      const matchedIsbn =
        details?.isbn ||
        info.industryIdentifiers?.find((id) => id.type === "ISBN_13")?.identifier ||
        info.industryIdentifiers?.find((id) => id.type === "ISBN_10")?.identifier ||
        item.isbn

      await updateMediaProgress(item.id, {
        title: details?.title || info.title || item.title,
        cover_url: cleanCover || item.cover_url,
        synopsis: details?.synopsis || info.description || item.synopsis,
        genres: details?.genres || info.categories || item.genres,
        author: details?.author || (info.authors ? info.authors.join(", ") : item.author),
        isbn: matchedIsbn,
        release_year:
          details?.releaseYear ||
          (info.publishedDate ? parseInt(info.publishedDate) : item.release_year),
        total_pages:
          details?.totalPages || (info.pageCount ? Number(info.pageCount) : item.total_pages),
        google_books_id: book.id,
      })
      toast.success("Book metadata & high-res cover updated!")
      router.refresh()
      setOpen(false)
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Unknown error"
      toast.error(`Failed to update book: ${msg}`)
    } finally {
      setLoading(false)
    }
  }

  if (item.type !== "book") return null

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="bg-surface hover:bg-surface-elevated border-border hover:border-primary/40 text-foreground hover:text-primary flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold shadow-2xs transition-all active:scale-95"
      >
        <SearchIcon sx={{ fontSize: 15 }} className="text-primary shrink-0" />
        <span>Match</span>
      </button>

      {open &&
        createPortal(
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) setOpen(false)
            }}
            className="animate-fade-in fixed inset-0 z-150 flex items-center justify-center bg-black/60 p-4 text-left backdrop-blur-xs"
          >
            <div className="bg-surface border-border flex max-h-[85vh] w-full max-w-lg flex-col rounded-2xl border p-5 shadow-2xl">
              <div className="border-border mb-4 flex items-center justify-between gap-2 border-b pb-3">
                <h3 className="text-foreground text-sm font-semibold">Match or Edit Book</h3>
                <div className="bg-surface-elevated border-border flex rounded-lg border p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setMode("search")}
                    className={`cursor-pointer rounded-md px-2.5 py-1 font-medium transition-colors ${
                      mode === "search" ? "bg-primary text-primary-fg font-semibold" : "text-muted hover:text-foreground"
                    }`}
                  >
                    Match Online
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("edit")}
                    className={`cursor-pointer rounded-md px-2.5 py-1 font-medium transition-colors ${
                      mode === "edit" ? "bg-primary text-primary-fg font-semibold" : "text-muted hover:text-foreground"
                    }`}
                  >
                    Edit Details
                  </button>
                </div>
              </div>

            <div className="custom-scrollbar flex-1 overflow-y-auto pr-1">
              {mode === "edit" ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="text-muted mb-1 block text-[11px] font-medium">Title *</label>
                      <input
                        type="text"
                        value={editDraft.title}
                        onChange={(e) => setEditDraft((d) => ({ ...d, title: e.target.value }))}
                        className="bg-surface border-border text-foreground focus:border-primary h-9 w-full rounded-xl border px-3 text-xs focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-muted mb-1 block text-[11px] font-medium">Author</label>
                      <input
                        type="text"
                        value={editDraft.author}
                        onChange={(e) => setEditDraft((d) => ({ ...d, author: e.target.value }))}
                        className="bg-surface border-border text-foreground focus:border-primary h-9 w-full rounded-xl border px-3 text-xs focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-muted mb-1 block text-[11px] font-medium">Release Year</label>
                      <input
                        type="number"
                        value={editDraft.releaseYear}
                        onChange={(e) => setEditDraft((d) => ({ ...d, releaseYear: e.target.value }))}
                        className="bg-surface border-border text-foreground focus:border-primary h-9 w-full rounded-xl border px-3 text-xs focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-muted mb-1 block text-[11px] font-medium">Total Pages</label>
                      <input
                        type="number"
                        value={editDraft.totalPages}
                        onChange={(e) => setEditDraft((d) => ({ ...d, totalPages: e.target.value }))}
                        className="bg-surface border-border text-foreground focus:border-primary h-9 w-full rounded-xl border px-3 text-xs focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-muted mb-1 block text-[11px] font-medium">ISBN</label>
                      <input
                        type="text"
                        value={editDraft.isbn}
                        onChange={(e) => setEditDraft((d) => ({ ...d, isbn: e.target.value }))}
                        placeholder="9780143127741"
                        className="bg-surface border-border text-foreground focus:border-primary h-9 w-full rounded-xl border px-3 font-mono text-xs focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-muted mb-1 block text-[11px] font-medium">Cover Image URL</label>
                      <input
                        type="url"
                        value={editDraft.coverUrl}
                        onChange={(e) => setEditDraft((d) => ({ ...d, coverUrl: e.target.value }))}
                        placeholder="https://..."
                        className="bg-surface border-border text-foreground focus:border-primary h-9 w-full rounded-xl border px-3 text-xs focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-muted mb-1 block text-[11px] font-medium">Synopsis</label>
                    <textarea
                      rows={3}
                      value={editDraft.synopsis}
                      onChange={(e) => setEditDraft((d) => ({ ...d, synopsis: e.target.value }))}
                      className="bg-surface border-border text-foreground focus:border-primary w-full resize-none rounded-xl border p-3 text-xs focus:outline-none"
                    />
                  </div>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleRefreshCover}
                    disabled={refreshing}
                    className="border-primary/30 bg-primary/10 text-primary hover:bg-primary/20 hover:border-primary/50 mb-3 flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-semibold transition-colors disabled:opacity-50"
                  >
                    {refreshing ? "Fetching Details..." : "Auto-fetch High-Res Cover from Details"}
                  </button>

                  <div className="mb-4 flex gap-2">
                    <input
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                      className="bg-surface border-border hover:border-border-hover text-foreground placeholder:text-muted focus:border-primary focus:ring-primary/40 h-[38px] min-w-0 flex-1 rounded-xl border px-3.5 text-[13px] transition-all focus:ring-2 focus:outline-none"
                      placeholder="Search by title, author, or ISBN..."
                    />
                    <button
                      type="button"
                      onClick={handleSearch}
                      className="bg-primary text-primary-fg hover:bg-primary-hover shrink-0 cursor-pointer rounded-xl px-3.5 py-2 text-xs font-semibold shadow-xs transition-colors"
                    >
                      Search
                    </button>
                  </div>

              {loading ? (
                <div className="flex justify-center py-8">
                  <div className="border-primary h-5 w-5 animate-spin rounded-full border-2 border-t-transparent" />
                </div>
              ) : (
                <div className="custom-scrollbar flex max-h-[45vh] flex-col gap-2 overflow-y-auto">
                  {results.map((r) => {
                    const info = r.volumeInfo
                    const cover = info.imageLinks?.smallThumbnail || info.imageLinks?.thumbnail
                    return (
                      <div
                        key={r.id}
                        onClick={() => handleSelect(r)}
                        className="border-border hover:border-primary hover:bg-surface-elevated flex cursor-pointer gap-3 rounded-xl border p-2.5 transition-colors"
                      >
                        <div className="bg-surface relative h-14 w-10 shrink-0 overflow-hidden rounded">
                          {cover && (
                            <Image
                              src={cover.replace("http://", "https://")}
                              alt="Cover"
                              fill
                              className="object-cover"
                              unoptimized
                            />
                          )}
                        </div>
                        <div className="flex flex-1 flex-col justify-center overflow-hidden">
                          <h4 className="text-foreground truncate text-xs font-medium">
                            {info.title}
                          </h4>
                          <p className="text-muted truncate text-[11px]">
                            {info.authors?.join(", ") || "Unknown Author"}
                          </p>
                          {info.publishedDate && (
                            <p className="text-muted text-[10px]">{info.publishedDate}</p>
                          )}
                        </div>
                      </div>
                    )
                  })}
                  {results.length === 0 && query && !loading && (
                    <p className="text-muted py-4 text-center text-xs">Search to see results.</p>
                  )}
                </div>
              )}
                </>
              )}
            </div>

            <div className="border-border mt-3 flex justify-end gap-2 border-t pt-3">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-muted hover:text-foreground hover:bg-surface-elevated cursor-pointer rounded-xl px-3.5 py-2 text-xs font-medium transition-colors"
              >
                Cancel
              </button>
              {mode === "edit" && (
                <button
                  type="button"
                  onClick={handleSaveManualEdit}
                  disabled={!editDraft.title.trim() || savingEdit}
                  className="bg-primary text-primary-fg hover:bg-primary-hover cursor-pointer rounded-xl px-4 py-2 text-xs font-semibold shadow-xs transition-colors disabled:opacity-50"
                >
                  {savingEdit ? "Saving..." : "Save Changes"}
                </button>
              )}
            </div>
            </div>
          </div>,
          document.body
        )}
    </>
  )
}
