/**
 * Modal dialog for automatically discovering missing titles (books, films, or series)
 * for an existing franchise and letting the user pick which ones to add.
 *
 * @packageDocumentation
 */
"use client"

import { useState } from "react"
import CloseIcon from "@mui/icons-material/Close"
import SearchIcon from "@mui/icons-material/Search"
import CheckIcon from "@mui/icons-material/Check"
import MenuBookIcon from "@mui/icons-material/MenuBook"
import MovieIcon from "@mui/icons-material/Movie"
import TvIcon from "@mui/icons-material/Tv"
import SyncIcon from "@mui/icons-material/Sync"
import { toast } from "sonner"
import {
  discoverFranchiseTitlesAction,
  type DiscoveredFranchiseTitle,
} from "@/lib/actions/franchiseAiActions"
import { addFranchiseItemsBatchAction } from "@/lib/actions/franchiseCrudActions"
import { resolveFranchiseMediaType } from "@/lib/utils/franchiseTitle"

interface DiscoverFranchiseTitlesModalProps {
  isOpen: boolean
  universe: string
  franchiseName: string
  existingTitles: string[]
  accentColor?: string
  onClose: () => void
  onAdded: () => Promise<void>
}

const FOCUS_OPTIONS = [
  { id: "books", label: "Books & Novels" },
  { id: "screen", label: "Films & Series" },
  { id: "all", label: "All Missing" },
] as const

export function DiscoverFranchiseTitlesModal({
  isOpen,
  universe,
  franchiseName,
  existingTitles,
  accentColor = "#8B6CE8",
  onClose,
  onAdded,
}: DiscoverFranchiseTitlesModalProps) {
  const [focus, setFocus] = useState<"books" | "screen" | "all">("books")
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<DiscoveredFranchiseTitle[]>([])
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [hasSearched, setHasSearched] = useState(false)
  const [isSearching, setIsSearching] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  if (!isOpen) return null

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault()
    setIsSearching(true)
    setHasSearched(true)
    try {
      const res = await discoverFranchiseTitlesAction({
        universe,
        franchiseName,
        focus,
        query,
        existingTitles,
      })
      if (!res.success) {
        toast.error(res.error || "Failed to search for titles.")
        setResults([])
        setSelected(new Set())
        return
      }
      setResults(res.items)
      setSelected(new Set(res.items.map((_, i) => i)))
    } finally {
      setIsSearching(false)
    }
  }

  const toggleIndex = (idx: number) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(idx)) next.delete(idx)
      else next.add(idx)
      return next
    })
  }

  const handleAddSelected = async () => {
    const chosen = results.filter((_, i) => selected.has(i))
    if (chosen.length === 0) return

    setIsSaving(true)
    try {
      const res = await addFranchiseItemsBatchAction({ universe, items: chosen })
      if (res.success) {
        toast.success(res.message)
        await onAdded()
        onClose()
      } else {
        toast.error(res.message)
      }
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="border-border bg-surface flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border p-5 shadow-2xl sm:p-6">
        <div className="border-border flex items-center justify-between border-b pb-3">
          <div>
            <h2 className="font-display text-foreground text-base font-bold sm:text-lg">
              Find Missing Titles
            </h2>
            <p className="text-muted text-xs">
              Search for books, films, or series in {franchiseName} and choose which ones to keep.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-muted hover:text-foreground rounded-lg p-1 transition-colors"
            aria-label="Close modal"
          >
            <CloseIcon sx={{ fontSize: 18 }} />
          </button>
        </div>

        <form onSubmit={handleSearch} className="mt-4 space-y-3 text-xs">
          <div className="flex flex-wrap gap-1.5">
            {FOCUS_OPTIONS.map((opt) => {
              const active = focus === opt.id
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFocus(opt.id)}
                  className={`cursor-pointer rounded-lg border px-2.5 py-1 font-semibold transition-all ${
                    active
                      ? "text-white shadow-2xs"
                      : "border-border bg-background text-muted hover:text-foreground"
                  }`}
                  style={active ? { backgroundColor: accentColor, borderColor: accentColor } : {}}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>

          <div className="flex gap-2">
            <div className="relative flex-1">
              <SearchIcon
                sx={{ fontSize: 16 }}
                className="text-muted pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Optional filter (e.g. main novels, Thrawn trilogy, comics...)"
                className="bg-background border-border text-foreground placeholder:text-muted/60 focus:border-primary w-full rounded-xl border py-2 pr-3 pl-9 text-xs focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={isSearching}
              className="bg-primary hover:bg-primary/90 text-primary-fg flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 font-semibold transition-all disabled:opacity-50"
            >
              <SyncIcon sx={{ fontSize: 15 }} className={isSearching ? "animate-spin" : ""} />
              <span>{isSearching ? "Searching..." : "Search"}</span>
            </button>
          </div>
        </form>

        <div className="mt-4 min-h-0 flex-1 overflow-y-auto">
          {isSearching ? (
            <div className="text-muted py-12 text-center text-xs">
              Searching {franchiseName} catalog...
            </div>
          ) : !hasSearched ? (
            <div className="border-border/60 bg-background/40 text-muted rounded-xl border border-dashed py-10 text-center text-xs">
              Pick a category above and click Search to find titles to add.
            </div>
          ) : results.length === 0 ? (
            <div className="border-border/60 bg-background/40 text-muted rounded-xl border border-dashed py-10 text-center text-xs">
              No new titles found matching that search. Try broadening your filter.
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between px-1 text-[11px]">
                <span className="text-muted">
                  Found <strong className="text-foreground">{results.length}</strong>{" "}
                  {results.length === 1 ? "title" : "titles"}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSelected(
                      selected.size === results.length
                        ? new Set()
                        : new Set(results.map((_, i) => i))
                    )
                  }
                  className="text-primary hover:underline cursor-pointer font-semibold"
                >
                  {selected.size === results.length ? "Deselect all" : "Select all"}
                </button>
              </div>

              <div className="border-border divide-border divide-y overflow-hidden rounded-xl border">
                {results.map((item, idx) => {
                  const isChecked = selected.has(idx)
                  const mediaType = resolveFranchiseMediaType(item.type)
                  return (
                    <button
                      key={`${item.title}-${idx}`}
                      type="button"
                      onClick={() => toggleIndex(idx)}
                      className="hover:bg-surface-elevated/50 flex w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors"
                          style={{
                            backgroundColor: isChecked ? accentColor : "transparent",
                            borderColor: isChecked ? accentColor : "var(--color-border)",
                          }}
                        >
                          {isChecked && <CheckIcon sx={{ fontSize: 13 }} className="text-white" />}
                        </span>
                        <div className="min-w-0">
                          <p className="text-foreground truncate text-xs font-semibold">
                            {item.title}
                          </p>
                          <p className="text-muted truncate text-[11px]">
                            {item.era} · {item.releaseDate}
                          </p>
                        </div>
                      </div>

                      <span className="border-border bg-background text-muted inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium">
                        {mediaType === "book" ? (
                          <MenuBookIcon sx={{ fontSize: 12 }} className="text-primary/70" />
                        ) : mediaType === "series" ? (
                          <TvIcon sx={{ fontSize: 12 }} className="text-primary/70" />
                        ) : (
                          <MovieIcon sx={{ fontSize: 12 }} className="text-primary/70" />
                        )}
                        {item.type}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>

        <div className="border-border mt-4 flex items-center justify-end gap-2 border-t pt-3 text-xs">
          <button
            type="button"
            onClick={onClose}
            className="text-muted hover:text-foreground cursor-pointer rounded-xl px-3.5 py-2 font-medium transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={selected.size === 0 || isSaving}
            onClick={handleAddSelected}
            className="bg-primary hover:bg-primary/90 text-primary-fg cursor-pointer rounded-xl px-4 py-2 font-semibold transition-all disabled:opacity-40"
          >
            {isSaving ? "Adding..." : `Add Selected (${selected.size})`}
          </button>
        </div>
      </div>
    </div>
  )
}
