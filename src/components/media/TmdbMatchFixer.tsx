/**
 * Client component for re-matching a movie or TV series to a different TMDB release
 * (by title search or direct TMDB URL), with an option to keep both entries.
 *
 * @packageDocumentation
 */
"use client"

import { useState, useEffect } from "react"
import { createPortal } from "react-dom"
import { useRouter } from "next/navigation"
import Image from "next/image"
import SearchIcon from "@mui/icons-material/Search"
import { toast } from "sonner"
import {
  searchExternalMedia,
  addMediaToVault,
  type SearchResult,
} from "@/lib/actions/mediaActions"
import { rematchTmdbItemAction } from "@/lib/actions/mediaSyncActions"
import type { MediaItem } from "@/lib/supabase/database.types"

/**
 * Modal button that lets the user re-match a movie or series to the right TMDB release/year.
 */
export function TmdbMatchFixer({ item }: { item: MediaItem }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState(item.title)
  const [searchType, setSearchType] = useState<"movie" | "series">(
    item.type === "series" ? "series" : "movie"
  )
  const [loading, setLoading] = useState(false)
  const [keepCurrent, setKeepCurrent] = useState(false)
  const [results, setResults] = useState<SearchResult[]>([])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [open])

  if (item.type !== "movie" && item.type !== "series") return null

  const applyRematch = async (
    tmdbId: number,
    targetType: "movie" | "series",
    label?: string
  ) => {
    setLoading(true)
    try {
      await rematchTmdbItemAction(item.id, tmdbId, targetType)
      toast.success(label ? `Matched to ${label}!` : "TMDB match updated!")
      setOpen(false)
      if (targetType !== item.type) {
        router.push(`/${targetType === "series" ? "series" : "movies"}/${item.id}`)
      } else {
        router.refresh()
      }
    } catch (e) {
      toast.error(`Failed to rematch: ${e instanceof Error ? e.message : "Unknown error"}`)
    } finally {
      setLoading(false)
    }
  }

  const handleSearch = async () => {
    const trimmed = query.trim()
    if (!trimmed) return

    const urlMatch = trimmed.match(/themoviedb\.org\/(movie|tv)\/(\d+)/i)
    if (urlMatch) {
      const urlType = urlMatch[1].toLowerCase() === "tv" ? "series" : "movie"
      await applyRematch(parseInt(urlMatch[2], 10), urlType)
      return
    }

    setLoading(true)
    try {
      setResults(await searchExternalMedia(trimmed, searchType))
    } catch (e) {
      toast.error(`Search failed: ${e instanceof Error ? e.message : "Unknown error"}`)
    } finally {
      setLoading(false)
    }
  }

  const handleSelect = async (res: SearchResult) => {
    if (!keepCurrent) {
      await applyRematch(
        parseInt(res.externalId, 10),
        searchType,
        `"${res.title}"${res.releaseYear ? ` (${res.releaseYear})` : ""}`
      )
      return
    }
    setLoading(true)
    try {
      await addMediaToVault(res, { status: item.status })
      toast.success(`Added "${res.title}" while keeping "${item.title}"!`)
      setOpen(false)
      router.refresh()
    } catch (e) {
      toast.error(`Failed to add: ${e instanceof Error ? e.message : "Unknown error"}`)
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true)
          if (results.length === 0) void handleSearch()
        }}
        className="bg-surface hover:bg-surface-elevated border-border hover:border-primary/40 text-foreground hover:text-primary flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold shadow-2xs transition-all active:scale-95"
      >
        <SearchIcon sx={{ fontSize: 15 }} className="text-primary shrink-0" />
        <span>Match</span>
      </button>

      {open &&
        createPortal(
          <div
            onClick={(e) => e.target === e.currentTarget && setOpen(false)}
            className="animate-fade-in fixed inset-0 z-150 flex items-center justify-center bg-black/60 p-4 text-left backdrop-blur-xs"
          >
            <div className="bg-surface border-border flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border shadow-2xl">
              <div className="border-border border-b px-5 py-4">
                <h3 className="text-foreground text-sm font-semibold">
                  Fix TMDB Match — {item.title}
                </h3>
              </div>

            <div className="flex flex-wrap gap-2 p-4 pb-2">
              <select
                value={searchType}
                onChange={(e) => setSearchType(e.target.value as "movie" | "series")}
                aria-label="TMDB media type"
                className="bg-surface-elevated border-border text-foreground rounded-xl border px-2.5 py-2 text-xs font-medium"
              >
                <option value="movie">Movie</option>
                <option value="series">Series</option>
              </select>
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void handleSearch()}
                placeholder="Search title or paste TMDB URL..."
                className="bg-surface-elevated border-border text-foreground focus:border-primary min-w-0 flex-1 rounded-xl border px-3 py-2 text-xs outline-none"
              />
              <button
                type="button"
                onClick={() => void handleSearch()}
                disabled={loading}
                className="bg-primary hover:bg-primary-hover text-primary-fg cursor-pointer rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
              >
                {loading ? "..." : "Search"}
              </button>
            </div>

            <label className="text-muted flex cursor-pointer items-center gap-2 px-4 pb-2 text-xs select-none">
              <input
                type="checkbox"
                checked={keepCurrent}
                onChange={(e) => setKeepCurrent(e.target.checked)}
                className="accent-primary h-3.5 w-3.5"
              />
              <span>Keep this one too (add selected match as a separate entry)</span>
            </label>

            <div className="flex-1 space-y-2 overflow-y-auto p-4 pt-2">
              {results.map((r) => (
                <button
                  key={r.externalId}
                  type="button"
                  disabled={loading}
                  onClick={() => void handleSelect(r)}
                  className="bg-surface-elevated hover:border-primary/50 border-border flex w-full cursor-pointer items-start gap-3 rounded-xl border p-2.5 text-left transition-colors disabled:opacity-50"
                >
                  <div className="bg-surface relative h-16 w-11 shrink-0 overflow-hidden rounded-md">
                    {r.coverUrl && (
                      <Image src={r.coverUrl} alt={r.title} fill unoptimized className="object-cover" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-foreground truncate text-xs font-semibold">
                      {r.title} {r.releaseYear ? `(${r.releaseYear})` : ""}
                    </p>
                    {r.synopsis && (
                      <p className="text-muted mt-1 line-clamp-2 text-[11px]">{r.synopsis}</p>
                    )}
                  </div>
                </button>
              ))}
              {!loading && results.length === 0 && (
                <p className="text-muted py-6 text-center text-xs">No TMDB results found.</p>
              )}
            </div>

            <div className="border-border flex justify-end border-t px-5 py-3">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-muted hover:text-foreground hover:bg-surface-elevated cursor-pointer rounded-xl px-3.5 py-2 text-xs font-medium transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  )
}
