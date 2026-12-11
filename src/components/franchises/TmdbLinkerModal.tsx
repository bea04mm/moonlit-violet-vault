/**
 * Lazy-loaded modal for searching TMDB or Google Books to link or disconnect
 * a franchise checklist entry with a live Vault record.
 *
 * @packageDocumentation
 */
"use client"

import { useState, useEffect } from "react"
import type { FranchiseVaultItem } from "@/lib/actions/franchiseQueries"
import {
  searchTmdbForLinking,
  manuallyConnectFranchiseTmdbAction,
  disconnectFranchiseTmdbAction,
  type TmdbSearchResultItem,
} from "@/lib/actions/franchiseSyncActions"
import type { MediaType } from "@/lib/supabase/database.types"
import { toast } from "sonner"
import SearchIcon from "@mui/icons-material/Search"
import CloseIcon from "@mui/icons-material/Close"
import CheckIcon from "@mui/icons-material/Check"
import LinkOffIcon from "@mui/icons-material/LinkOff"

interface TmdbLinkerModalProps {
  item: FranchiseVaultItem
  universe: string
  onClose: () => void
  onSuccess: (updated: Partial<FranchiseVaultItem>) => void
}

export function TmdbLinkerModal({ item, universe, onClose, onSuccess }: TmdbLinkerModalProps) {
  const initialTitle = item.title.replace(/\s*\(Season \d+\)/i, "").trim()
  const initialSeason = (() => {
    const m = item.title.match(/\(Season (\d+)\)/i)
    return m ? parseInt(m[1]) : undefined
  })()

  const [query, setQuery] = useState(initialTitle)
  const [mediaType, setMediaType] = useState<MediaType>(item.vaultType)
  const [seasonNumber, setSeasonNumber] = useState<number | undefined>(initialSeason)
  const [results, setResults] = useState<TmdbSearchResultItem[]>([])
  const [isSearching, setIsSearching] = useState(() => Boolean(initialTitle.trim()))
  const [isConnecting, setIsConnecting] = useState(false)
  const [isDisconnecting, setIsDisconnecting] = useState(false)

  const handleSearch = async () => {
    if (!query.trim()) return
    setIsSearching(true)
    try {
      const res = await searchTmdbForLinking(query, mediaType)
      setResults(res)
    } catch {
      toast.error("Failed to query TMDB")
    } finally {
      setIsSearching(false)
    }
  }

  useEffect(() => {
    if (!initialTitle.trim()) return
    let active = true
    searchTmdbForLinking(initialTitle, item.vaultType)
      .then((res) => {
        if (active) setResults(res)
      })
      .catch(() => {
        if (active) toast.error("Failed to query TMDB")
      })
      .finally(() => {
        if (active) setIsSearching(false)
      })
    return () => {
      active = false
    }
  }, [initialTitle, item.vaultType])

  const handleConnect = async (selected: TmdbSearchResultItem) => {
    setIsConnecting(true)
    try {
      const res = await manuallyConnectFranchiseTmdbAction({
        universe,
        franchiseTitle: item.title,
        franchiseEra: item.era,
        mediaType,
        tmdbId: mediaType === "book" ? undefined : Number(selected.id),
        bookId: mediaType === "book" ? String(selected.id) : undefined,
        seasonNumber,
        vaultId: item.vaultId,
      })

      if (res.success) {
        toast.success(res.message)
        onSuccess({
          inVault: true,
          vaultId: res.vaultId,
          tmdbId: mediaType === "book" ? null : Number(selected.id),
          googleBooksId: mediaType === "book" ? String(selected.id) : null,
          coverUrl: res.coverUrl,
          runtime: res.runtime || item.runtime,
          totalPages: res.totalPages ?? item.totalPages,
        })
        onClose()
      } else {
        toast.error(res.message)
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to connect item")
    } finally {
      setIsConnecting(false)
    }
  }

  const handleDisconnect = async () => {
    if (!item.vaultId) return
    setIsDisconnecting(true)
    try {
      const res = await disconnectFranchiseTmdbAction(item.vaultId)
      if (res.success) {
        toast.success(res.message)
        onSuccess({ tmdbId: null, googleBooksId: null, coverUrl: null })
        onClose()
      } else {
        toast.error(res.message)
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to disconnect")
    } finally {
      setIsDisconnecting(false)
    }
  }

  return (
    <div className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="bg-surface border-border flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border shadow-2xl">
        {/* Header */}
        <div className="border-border flex items-center justify-between border-b p-4 sm:p-5">
          <div>
            <h2 className="font-display text-foreground text-base font-bold sm:text-lg">
              {mediaType === "book" ? "Connect Book Metadata" : "Connect to TMDB"}
            </h2>
            <p className="text-muted text-xs">
              Match{" "}
              <span className="text-primary font-mono font-semibold">
                &ldquo;{item.title}&rdquo;
              </span>{" "}
              ({item.year}) to the correct {mediaType === "book" ? "book" : "TMDB"} entry.
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-muted hover:text-foreground rounded-lg p-1.5 transition-colors"
          >
            <CloseIcon sx={{ fontSize: 20 }} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="space-y-4 overflow-y-auto p-4 sm:p-5">
          {/* Current Connected Info */}
          {item.tmdbId || item.googleBooksId ? (
            <div className="bg-primary/10 border-primary/25 flex items-center justify-between rounded-xl border p-3 text-xs">
              <div className="flex items-center gap-3">
                {item.coverUrl && (
                  <img
                    src={item.coverUrl}
                    alt={item.title}
                    className="border-border h-12 w-8 rounded-sm border object-cover shadow-2xs"
                  />
                )}
                <div>
                  <div className="text-foreground font-semibold">Currently Connected</div>
                  <div className="text-muted font-mono text-[11px]">
                    {item.googleBooksId ? `Book ID: ${item.googleBooksId}` : `TMDB ID: #${item.tmdbId}`}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleDisconnect}
                disabled={isDisconnecting}
                className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-rose-400 transition-colors hover:bg-rose-500/10 hover:text-rose-300 disabled:opacity-50"
              >
                <LinkOffIcon sx={{ fontSize: 15 }} />
                <span>{isDisconnecting ? "Unlinking..." : "Disconnect"}</span>
              </button>
            </div>
          ) : (
            <div className="bg-surface-elevated/60 border-border text-muted rounded-xl border p-3 text-xs">
              Not currently linked. Search below to connect the official title and artwork.
            </div>
          )}

          {/* Search Controls */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {/* Type Toggle */}
              <div className="bg-background border-border flex items-center rounded-xl border p-1 text-xs font-semibold">
                {(
                  [
                    { id: "movie", label: "Movie" },
                    { id: "series", label: "TV Series" },
                    { id: "book", label: "Book" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMediaType(opt.id)}
                    className={`rounded-lg px-2.5 py-1 transition-all ${
                      mediaType === opt.id
                        ? "bg-primary/15 text-primary border-primary/35 border font-semibold shadow-2xs"
                        : "text-muted hover:text-foreground border border-transparent"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {/* Optional Season input if Series */}
              {mediaType === "series" && (
                <div className="flex items-center gap-1.5">
                  <span className="text-muted text-xs">Season #:</span>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={seasonNumber ?? ""}
                    onChange={(e) =>
                      setSeasonNumber(e.target.value ? parseInt(e.target.value) : undefined)
                    }
                    placeholder="All"
                    className="bg-background border-border text-foreground focus:ring-primary h-8 w-16 rounded-xl border px-2 text-center text-xs focus:ring-1 focus:outline-none"
                  />
                </div>
              )}
            </div>

            {/* Query Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault()
                handleSearch()
              }}
              className="flex gap-2"
            >
              <div className="relative flex-1">
                <SearchIcon
                  sx={{ fontSize: 18 }}
                  className="text-muted absolute top-1/2 left-3 -translate-y-1/2"
                />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Enter title (e.g. Blade, Daredevil) or exact TMDB ID..."
                  className="bg-background border-border text-foreground placeholder:text-muted focus:border-primary focus:ring-primary/25 h-10 w-full rounded-xl border pr-4 pl-9 text-xs transition-all focus:ring-2 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={isSearching}
                className="bg-primary hover:bg-primary/90 text-primary-fg flex items-center gap-1.5 rounded-xl px-4 text-xs font-semibold shadow-xs transition-all disabled:opacity-50"
              >
                <SearchIcon sx={{ fontSize: 16 }} />
                <span>{isSearching ? "Searching..." : "Search"}</span>
              </button>
            </form>
          </div>

          {/* Results List */}
          <div className="space-y-2">
            <div className="text-muted text-xs font-semibold">
              Search results {results.length > 0 && `(${results.length})`}
            </div>

            {isSearching ? (
              <div className="text-muted flex items-center justify-center py-8 text-xs">
                Searching TMDB catalog...
              </div>
            ) : results.length === 0 ? (
              <div className="bg-background border-border text-muted rounded-xl border p-6 text-center text-xs">
                No matching TMDB items found. Try typing a different search term or enter the exact
                numeric TMDB ID from themoviedb.org.
              </div>
            ) : (
              <div className="divide-border border-border bg-background max-h-72 divide-y overflow-y-auto rounded-xl border">
                {results.map((res) => (
                  <div
                    key={res.id}
                    className="hover:bg-surface-elevated/40 flex items-center justify-between gap-3 p-3 transition-colors"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      {res.coverUrl ? (
                        <img
                          src={res.coverUrl}
                          alt={res.title}
                          className="border-border h-13 w-9 shrink-0 rounded-sm border object-cover shadow-2xs"
                        />
                      ) : (
                        <div className="bg-surface border-border text-muted/60 flex h-13 w-9 shrink-0 items-center justify-center rounded-sm border font-mono text-[10px]">
                          NO ART
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-foreground truncate text-xs font-semibold">
                            {res.title}
                          </span>
                          {res.year && (
                            <span className="text-muted font-mono text-[11px]">({res.year})</span>
                          )}
                          <span className="bg-surface-elevated text-muted border-border py-0.2 rounded-md border px-1.5 font-mono text-[10px]">
                            #{res.id}
                          </span>
                        </div>
                        {res.overview && (
                          <p className="text-muted mt-0.5 line-clamp-2 text-[11px]">
                            {res.overview}
                          </p>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleConnect(res)}
                      disabled={isConnecting}
                      className="bg-primary hover:bg-primary/90 text-primary-fg flex shrink-0 items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold shadow-xs transition-all active:scale-95 disabled:opacity-50"
                    >
                      <CheckIcon sx={{ fontSize: 14 }} />
                      <span>{isConnecting ? "Connecting..." : "Connect"}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="border-border bg-background/50 flex justify-end rounded-b-2xl border-t p-3 sm:p-4">
          <button
            onClick={onClose}
            className="border-border text-foreground hover:bg-surface-elevated rounded-xl border px-4 py-1.5 text-xs font-semibold transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
