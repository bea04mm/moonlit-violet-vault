/**
 * @module
 *
 * Search-and-add modal overlay for adding new media to the vault.
 * Renders via a React Portal so it sits above all other page content.
 *
 * Features:
 *  - Media type selector tabs (Movie / Series / Book / Recipe) and initial status pill picker.
 *  - Debounced live search (400 ms) against TMDB, Google Books / OpenLibrary (title, author, or ISBN), and TheMealDB.
 *  - Duplicate detection: items already in the vault show "View in Vault" instead of "Add".
 *  - Inline manual book creation form (with ISBN) and shortcut to the manual / URL recipe form.
 *  - Pre-selects the media type based on the current URL path.
 */
"use client"

import { useState, useEffect, useRef } from "react"
import { createPortal } from "react-dom"
import Image from "next/image"
import { usePathname, useRouter } from "next/navigation"
import {
  searchExternalMedia,
  addMediaToVault,
  getAllMediaAction,
  type SearchResult,
} from "@/lib/actions/mediaActions"
import { createManualBook } from "@/lib/actions/bookActions"
import type { MediaType, MediaItem, MediaStatus } from "@/lib/supabase/database.types"
import { toast } from "sonner"
import MovieIcon from "@mui/icons-material/Movie"
import TvIcon from "@mui/icons-material/Tv"
import MenuBookIcon from "@mui/icons-material/MenuBook"
import RestaurantMenuIcon from "@mui/icons-material/RestaurantMenu"

const STATUS_OPTIONS_BY_TYPE: Record<MediaType, { value: MediaStatus; label: string }[]> = {
  movie: [
    { value: "want_to_watch", label: "To Watch" },
    { value: "watching", label: "Watching" },
    { value: "watched", label: "Watched" },
  ],
  series: [
    { value: "want_to_watch", label: "To Watch" },
    { value: "watching", label: "Watching" },
    { value: "watched", label: "Watched" },
  ],
  book: [
    { value: "want_to_read", label: "To Read" },
    { value: "reading", label: "Reading" },
    { value: "read", label: "Read" },
  ],
  recipe: [
    { value: "want_to_cook", label: "To Cook" },
    { value: "cooked", label: "Cooked" },
  ],
}

const MANUAL_INPUT_CLASS =
  "bg-surface border-border hover:border-border-hover text-foreground placeholder:text-muted focus:border-primary focus:ring-primary/40 h-[36px] w-full rounded-xl border px-3 text-xs transition-all focus:ring-2 focus:outline-none"

/**
 * Props for the AddMediaModal component.
 */
export interface AddMediaModalProps {
  onClose: () => void
  initialOptions?: { query?: string; type?: MediaType } | null
}

/**
 * Modal dialog for searching external APIs and adding media to the vault.
 * Uses a React Portal to escape any overflow-hidden parent containers.
 * The `mounted` guard prevents SSR hydration mismatches for the portal.
 */
export function AddMediaModal({ onClose, initialOptions }: AddMediaModalProps) {
  const router = useRouter()
  const pathname = usePathname()

  const [type, setType] = useState<MediaType>(() => {
    if (initialOptions?.type) return initialOptions.type
    if (pathname.includes("series")) return "series"
    if (pathname.includes("books")) return "book"
    if (pathname.includes("recipes")) return "recipe"
    return "movie"
  })

  const [query, setQuery] = useState(() => initialOptions?.query ?? "")
  const [selectedStatus, setSelectedStatus] = useState<MediaStatus>(
    () => STATUS_OPTIONS_BY_TYPE[type][0].value
  )
  const [showManualBook, setShowManualBook] = useState(false)
  const [manualBook, setManualBook] = useState({
    title: "",
    author: "",
    isbn: "",
    totalPages: "",
    releaseYear: "",
    coverUrl: "",
    synopsis: "",
  })
  const [isSavingManual, setIsSavingManual] = useState(false)
  const [results, setResults] = useState<SearchResult[]>([])
  const [isSearching, setIsSearching] = useState(false)
  const [isAdding, setIsAdding] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [vaultItems, setVaultItems] = useState<MediaItem[]>([])
  const inputRef = useRef<HTMLInputElement>(null)

  // Reset state when opened & handle escape key
  useEffect(() => {
    getAllMediaAction().then(setVaultItems)

    /**
     * Keyboard event handler for the Escape key to close the modal.
     */
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [onClose])

  // Debounced search
  useEffect(() => {
    if (!query.trim() || query.trim().length < 2) return

    const timer = setTimeout(async () => {
      setIsSearching(true)
      setError(null)
      try {
        const data = await searchExternalMedia(query, type)
        setResults(data)
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "Failed to search media.")
      } finally {
        setIsSearching(false)
      }
    }, 400)

    return () => clearTimeout(timer)
  }, [query, type])

  const hasValidQuery = query.trim().length >= 2
  const visibleResults = hasValidQuery ? results : []
  const activeSearching = hasValidQuery && isSearching

  /**
   * Adds the selected external media result to the local vault, displaying
   * appropriate toast notifications on success or error.
   */
  async function handleAdd(result: SearchResult) {
    setIsAdding(result.externalId)
    setError(null)
    try {
      await addMediaToVault(result, { status: selectedStatus })
      toast.success(`${result.title} added to vault!`)
      setVaultItems((prev) => [
        ...prev,
        {
          id: result.externalId,
          type: result.type,
          title: result.title,
          ...(result.type === "book"
            ? { google_books_id: result.externalId }
            : { tmdb_id: parseInt(result.externalId, 10) }),
        } as MediaItem,
      ])
      inputRef.current?.focus()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to add to vault.")
    } finally {
      setIsAdding(null)
    }
  }

  async function handleSaveManualBook(e: React.FormEvent) {
    e.preventDefault()
    if (!manualBook.title.trim()) return
    setIsSavingManual(true)
    try {
      const id = await createManualBook({
        title: manualBook.title,
        author: manualBook.author,
        isbn: manualBook.isbn,
        totalPages: manualBook.totalPages ? Number(manualBook.totalPages) : undefined,
        releaseYear: manualBook.releaseYear ? Number(manualBook.releaseYear) : undefined,
        coverUrl: manualBook.coverUrl,
        synopsis: manualBook.synopsis,
        status: selectedStatus,
      })
      toast.success(`${manualBook.title.trim()} added to vault!`)
      onClose()
      router.push(`/books/${id}`)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to save book.")
    } finally {
      setIsSavingManual(false)
    }
  }

  return createPortal(
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      className="animate-fade-in fixed inset-0 z-100 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm dark:bg-black/70"
    >
      <div className="bg-surface border-border flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border shadow-2xl">
        {/* Header */}
        <div className="border-border border-b p-5">
          <h2 className="font-display text-foreground mb-3.5 text-lg font-semibold tracking-tight">
            Add to Vault
          </h2>

          {/* Type Selector */}
          <div className="bg-surface-elevated border-border custom-scrollbar flex gap-1.5 overflow-x-auto rounded-xl border p-1">
            {(["movie", "series", "book", "recipe"] as MediaType[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setType(t)
                  setSelectedStatus(STATUS_OPTIONS_BY_TYPE[t][0].value)
                  setShowManualBook(false)
                  setQuery("")
                  setResults([])
                }}
                className={`min-w-16 flex-1 cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
                  type === t
                    ? "bg-primary text-primary-fg font-semibold shadow-xs"
                    : "text-muted hover:text-foreground border border-transparent"
                }`}
              >
                {t.charAt(0).toUpperCase() + t.slice(1)}
              </button>
            ))}
          </div>

          {/* Initial Status Picker */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-muted text-[11px] font-medium">Add as:</span>
              {STATUS_OPTIONS_BY_TYPE[type].map((opt) => {
                const active = selectedStatus === opt.value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setSelectedStatus(opt.value)}
                    className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      active
                        ? "border-primary/40 bg-primary/15 text-primary font-semibold"
                        : "border-border bg-surface text-muted hover:text-foreground"
                    }`}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>

            {type === "book" && (
              <button
                type="button"
                onClick={() => {
                  setShowManualBook((v) => {
                    if (!v && query.trim() && !manualBook.title) {
                      setManualBook((prev) => ({ ...prev, title: query.trim() }))
                    }
                    return !v
                  })
                }}
                className="text-primary hover:text-primary-hover cursor-pointer text-[11px] font-semibold transition-colors"
              >
                {showManualBook ? "← Back to Search" : "+ Add Book Manually"}
              </button>
            )}
          </div>

          {/* Search Input */}
          {!showManualBook && (
            <div className="relative mt-3">
              <input
                ref={inputRef}
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  type === "book" ? "Search by title, author, or ISBN..." : `Search for a ${type}...`
                }
                className="bg-surface border-border hover:border-border-hover text-foreground placeholder:text-muted focus:border-primary focus:ring-primary/40 h-[38px] w-full rounded-xl border px-3.5 text-[13px] transition-all focus:ring-2 focus:outline-none"
              />
              {activeSearching && (
                <div className="border-primary absolute top-1/2 right-3.5 h-3.5 w-3.5 -translate-y-1/2 animate-spin rounded-full border-2 border-t-transparent" />
              )}
            </div>
          )}
        </div>

        {/* Results Body */}
        <div className="custom-scrollbar flex-1 overflow-y-auto p-2">
          {showManualBook && type === "book" ? (
            <form onSubmit={handleSaveManualBook} className="animate-fade-in space-y-3 p-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-muted mb-1 block text-[11px] font-medium">Title *</label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={manualBook.title}
                    onChange={(e) => setManualBook((d) => ({ ...d, title: e.target.value }))}
                    placeholder="Book title"
                    className={MANUAL_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="text-muted mb-1 block text-[11px] font-medium">Author</label>
                  <input
                    type="text"
                    value={manualBook.author}
                    onChange={(e) => setManualBook((d) => ({ ...d, author: e.target.value }))}
                    placeholder="Author name"
                    className={MANUAL_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="text-muted mb-1 block text-[11px] font-medium">
                    Total Pages
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={manualBook.totalPages}
                    onChange={(e) => setManualBook((d) => ({ ...d, totalPages: e.target.value }))}
                    placeholder="e.g. 384"
                    className={MANUAL_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="text-muted mb-1 block text-[11px] font-medium">
                    Release Year
                  </label>
                  <input
                    type="number"
                    min="1000"
                    max="2100"
                    value={manualBook.releaseYear}
                    onChange={(e) => setManualBook((d) => ({ ...d, releaseYear: e.target.value }))}
                    placeholder="e.g. 2024"
                    className={MANUAL_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="text-muted mb-1 block text-[11px] font-medium">ISBN</label>
                  <input
                    type="text"
                    value={manualBook.isbn}
                    onChange={(e) => setManualBook((d) => ({ ...d, isbn: e.target.value }))}
                    placeholder="e.g. 9780143127741"
                    className={MANUAL_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="text-muted mb-1 block text-[11px] font-medium">
                    Cover Image URL
                  </label>
                  <input
                    type="url"
                    value={manualBook.coverUrl}
                    onChange={(e) => setManualBook((d) => ({ ...d, coverUrl: e.target.value }))}
                    placeholder="https://..."
                    className={MANUAL_INPUT_CLASS}
                  />
                </div>
              </div>
              <div>
                <label className="text-muted mb-1 block text-[11px] font-medium">Synopsis</label>
                <textarea
                  rows={3}
                  value={manualBook.synopsis}
                  onChange={(e) => setManualBook((d) => ({ ...d, synopsis: e.target.value }))}
                  placeholder="Optional summary or edition note..."
                  className="bg-surface border-border hover:border-border-hover text-foreground placeholder:text-muted focus:border-primary focus:ring-primary/40 w-full resize-none rounded-xl border p-3 text-xs transition-all focus:ring-2 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowManualBook(false)}
                  className="text-muted hover:text-foreground cursor-pointer rounded-xl px-3.5 py-2 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!manualBook.title.trim() || isSavingManual}
                  className="bg-primary text-primary-fg cursor-pointer rounded-xl px-4 py-2 text-xs font-semibold shadow-xs transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {isSavingManual ? "Saving..." : "Save Book"}
                </button>
              </div>
            </form>
          ) : (
            <>
              {error && (
                <div className="m-3 rounded-xl border border-red-500/20 bg-red-500/10 p-2.5 text-center text-xs text-red-500">
                  {error}
                </div>
              )}

              {visibleResults.length === 0 && !hasValidQuery && type === "recipe" && !error && (
                <div className="animate-fade-in flex flex-col items-center gap-3 p-8 text-center">
                  <span className="text-muted text-xs">Have a family recipe? Skip the search.</span>
                  <button
                    type="button"
                    onClick={() => {
                      onClose()
                      router.push("/recipes/new")
                    }}
                    className="bg-primary text-primary-fg cursor-pointer rounded-xl px-3.5 py-2 text-xs font-semibold shadow-xs transition-opacity hover:opacity-90"
                  >
                    + Write or Import Recipe
                  </button>
                </div>
              )}

              {visibleResults.length === 0 && hasValidQuery && !activeSearching && !error && (
                <div className="flex flex-col items-center gap-3 p-8 text-center">
                  <span className="text-muted text-xs">
                    No results found for &ldquo;{query}&rdquo;.
                  </span>
                  {type === "recipe" && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose()
                        router.push("/recipes/new")
                      }}
                      className="bg-surface-elevated border-border text-foreground hover:border-primary hover:text-primary cursor-pointer rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors"
                    >
                      Write or Import Recipe
                    </button>
                  )}
                  {type === "book" && (
                    <button
                      type="button"
                      onClick={() => {
                        setManualBook((prev) => ({ ...prev, title: prev.title || query.trim() }))
                        setShowManualBook(true)
                      }}
                      className="bg-surface-elevated border-border text-foreground hover:border-primary hover:text-primary cursor-pointer rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors"
                    >
                      + Add &ldquo;{query.trim()}&rdquo; Manually
                    </button>
                  )}
                </div>
              )}

          <div className="flex flex-col gap-1">
            {visibleResults.map((result) => {
              const normResultTitle = result.title.toLowerCase().replace(/[^a-z0-9]/g, "")
              const existingItem = vaultItems.find((item) => {
                if (item.type !== result.type) return false
                if (result.type === "book") {
                  if (item.google_books_id) return item.google_books_id === result.externalId
                } else if (item.tmdb_id) {
                  return item.tmdb_id === parseInt(result.externalId, 10)
                }
                const normItemTitle = item.title.toLowerCase().replace(/[^a-z0-9]/g, "")
                return (
                  normItemTitle === normResultTitle &&
                  (!result.releaseYear ||
                    !item.release_year ||
                    item.release_year === result.releaseYear)
                )
              })

              return (
                <div
                  key={result.externalId}
                  className="hover:bg-surface-elevated group flex items-center gap-3 rounded-xl p-2.5 transition-colors"
                >
                  <div className="bg-surface-elevated border-border relative h-14 w-10 shrink-0 overflow-hidden rounded-md border">
                    {result.coverUrl ? (
                      <Image
                        src={result.coverUrl}
                        alt={result.title}
                        fill
                        className="object-cover"
                        unoptimized
                      />
                    ) : (
                      <span className="text-primary/60 absolute inset-0 flex items-center justify-center">
                        {type === "movie" ? (
                          <MovieIcon sx={{ fontSize: 18 }} />
                        ) : type === "series" ? (
                          <TvIcon sx={{ fontSize: 18 }} />
                        ) : type === "book" ? (
                          <MenuBookIcon sx={{ fontSize: 18 }} />
                        ) : (
                          <RestaurantMenuIcon sx={{ fontSize: 18 }} />
                        )}
                      </span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <h3 className="text-foreground group-hover:text-primary truncate text-xs font-semibold transition-colors">
                      {result.title}
                    </h3>
                    <div className="text-muted mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5 font-mono text-[11px]">
                      {result.releaseYear && <span>{result.releaseYear}</span>}
                      {result.author && <span className="truncate">{result.author}</span>}
                      {result.isbn && <span className="opacity-75">ISBN {result.isbn}</span>}
                    </div>
                  </div>

                  {existingItem ? (
                    <button
                      type="button"
                      onClick={() => {
                        onClose()
                        router.push(
                          `/${
                            existingItem.type === "series"
                              ? "series"
                              : existingItem.type === "book"
                                ? "books"
                                : existingItem.type === "recipe"
                                  ? "recipes"
                                  : "movies"
                          }/${existingItem.id}`
                        )
                      }}
                      className="bg-surface-elevated text-muted hover:text-primary hover:border-primary border-border shrink-0 cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors"
                    >
                      View in Vault
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleAdd(result)}
                      disabled={isAdding === result.externalId}
                      className="bg-primary text-primary-fg shrink-0 cursor-pointer rounded-xl px-3 py-1.5 text-xs font-semibold shadow-xs transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isAdding === result.externalId ? "Adding..." : "+ Add"}
                    </button>
                  )}
                </div>
              )
            })}
          </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}
