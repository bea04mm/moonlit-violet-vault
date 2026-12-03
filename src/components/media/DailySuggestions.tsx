/**
 * Daily AI-curated suggestions strip for the main Vault dashboard.
 * Caches today's picks in localStorage and supports on-demand refresh.
 *
 * @packageDocumentation
 */
"use client"

import { useState, useEffect, useCallback, useMemo } from "react"
import { useRouter } from "next/navigation"
import MovieIcon from "@mui/icons-material/Movie"
import TvIcon from "@mui/icons-material/Tv"
import MenuBookIcon from "@mui/icons-material/MenuBook"
import RestaurantIcon from "@mui/icons-material/Restaurant"
import SyncIcon from "@mui/icons-material/Sync"
import AddIcon from "@mui/icons-material/Add"
import CheckIcon from "@mui/icons-material/Check"
import { toast } from "sonner"
import {
  getDailySuggestionsAction,
  addSuggestedItemToVaultAction,
  type DailySuggestion,
} from "@/lib/actions/suggestionActions"
import { TYPE_LABELS } from "@/lib/constants"
import { Skeleton } from "@/components/ui/Skeleton"
import type { MediaType } from "@/lib/supabase/database.types"

const STORAGE_KEY = "vault-daily-picks-v4"

const FILTER_TABS: Array<{ id: "all" | MediaType; label: string }> = [
  { id: "all", label: "All" },
  { id: "movie", label: "Movies" },
  { id: "series", label: "Series" },
  { id: "book", label: "Books" },
  { id: "recipe", label: "Recipes" },
]

interface CachedPicks {
  date: string
  items: DailySuggestion[]
}

function TypeIcon({ type }: { type: MediaType }) {
  switch (type) {
    case "series":
      return <TvIcon sx={{ fontSize: 16 }} className="text-primary/70" />
    case "book":
      return <MenuBookIcon sx={{ fontSize: 16 }} className="text-primary/70" />
    case "recipe":
      return <RestaurantIcon sx={{ fontSize: 16 }} className="text-primary/70" />
    default:
      return <MovieIcon sx={{ fontSize: 16 }} className="text-primary/70" />
  }
}

export function DailySuggestions({
  existingTitles,
  tasteHints,
}: {
  existingTitles: string[]
  tasteHints?: string[]
}) {
  const router = useRouter()
  const [items, setItems] = useState<DailySuggestion[]>([])
  const [activeType, setActiveType] = useState<"all" | MediaType>("all")
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [addedTitles, setAddedTitles] = useState<Set<string>>(new Set())
  const [addingTitle, setAddingTitle] = useState<string | null>(null)

  const existingSet = useMemo(
    () => new Set(existingTitles.map((t) => t.toLowerCase().replace(/[^a-z0-9]/g, ""))),
    [existingTitles]
  )

  const today = new Date().toISOString().slice(0, 10)

  const fetchPicks = useCallback(
    async (extraExclude: string[] = []) => {
      setIsLoading(true)
      setErrorMessage(null)
      try {
        const res = await getDailySuggestionsAction({
          excludeTitles: [...existingTitles, ...extraExclude],
          tasteHints,
        })
        if (res.success && res.items.length > 0) {
          setItems(res.items)
          try {
            const payload: CachedPicks = { date: today, items: res.items }
            localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
          } catch {
            // ignore storage errors
          }
        } else {
          const msg = res.error || "Could not load suggestions right now."
          setErrorMessage(msg)
          if (extraExclude.length > 0) toast.error(msg)
        }
      } finally {
        setIsLoading(false)
      }
    },
    [existingTitles, tasteHints, today]
  )

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as CachedPicks
        if (parsed.date === today && Array.isArray(parsed.items) && parsed.items.length > 0) {
          setItems(parsed.items)
          setIsLoading(false)
          return
        }
      }
    } catch {
      // ignore invalid cache
    }
    fetchPicks()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today])

  const handleAdd = async (suggestion: DailySuggestion) => {
    setAddingTitle(suggestion.title)
    try {
      const res = await addSuggestedItemToVaultAction(suggestion)
      if (res.success) {
        toast.success(res.message)
        setAddedTitles((prev) => new Set(prev).add(suggestion.title))
        router.refresh()
      } else {
        toast.error(res.message)
      }
    } finally {
      setAddingTitle(null)
    }
  }

  const visibleItems = items.filter((i) => {
    const norm = i.title.toLowerCase().replace(/[^a-z0-9]/g, "")
    if (existingSet.has(norm)) return false
    return activeType === "all" || i.type === activeType
  })

  return (
    <section aria-labelledby="discover-heading">
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h2
            id="discover-heading"
            className="font-display text-heading text-lg font-semibold tracking-tight"
          >
            Fresh Picks
          </h2>
          <span className="font-handwriting text-accent -rotate-1 text-xl leading-none select-none">
            daily suggestions
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {items.length > 0 && (
            <div className="border-border bg-surface flex items-center rounded-xl border p-0.5 text-[11px] font-semibold">
              {FILTER_TABS.map((tab) => {
                const count =
                  tab.id === "all"
                    ? items.length
                    : items.filter((i) => i.type === tab.id).length
                const isActive = activeType === tab.id
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveType(tab.id)}
                    className={`cursor-pointer rounded-lg px-2 py-1 transition-colors ${
                      isActive
                        ? "bg-primary/15 text-primary"
                        : "text-muted hover:text-foreground"
                    }`}
                  >
                    {tab.label} ({count})
                  </button>
                )
              })}
            </div>
          )}

          <button
            type="button"
            onClick={() => fetchPicks(items.map((i) => i.title))}
            disabled={isLoading}
            className="border-border bg-surface hover:border-primary/40 hover:text-primary text-muted inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50"
          >
            <SyncIcon
              sx={{ fontSize: 14 }}
              className={isLoading ? "text-primary animate-spin" : ""}
            />
            <span>{isLoading ? "Refreshing..." : "Refresh"}</span>
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[...Array(activeType === "all" ? 16 : 4)].map((_, i) => (
            <div
              key={i}
              className="border-border bg-surface flex flex-col justify-between gap-3 rounded-xl border p-3"
            >
              <div className="flex items-start gap-3.5">
                <Skeleton className="h-24 w-16 shrink-0 rounded-lg" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3.5 w-16" />
                  <Skeleton className="h-4 w-4/5" />
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-3 w-3/4" />
                </div>
              </div>
              <Skeleton className="h-7 w-full rounded-lg" />
            </div>
          ))}
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="border-border bg-surface/60 text-muted rounded-xl border px-5 py-6 text-center text-xs">
          {errorMessage || "No suggestions available right now. Click Refresh to try again."}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {visibleItems.map((item) => {
            const isAdded = addedTitles.has(item.title)
            const isAdding = addingTitle === item.title
            return (
              <div
                key={`${item.type}-${item.title}`}
                className="border-border bg-surface flex flex-col justify-between gap-3 rounded-xl border p-3 transition-colors"
              >
                <div className="flex items-start gap-3.5">
                  {item.coverUrl ? (
                    <img
                      src={item.coverUrl}
                      alt={item.title}
                      className="border-border/60 bg-surface-elevated h-24 w-16 shrink-0 rounded-lg border object-cover shadow-2xs"
                      loading="lazy"
                    />
                  ) : (
                    <div className="border-border/60 bg-surface-elevated flex h-24 w-16 shrink-0 items-center justify-center rounded-lg border">
                      <TypeIcon type={item.type} />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="text-muted flex items-center gap-1.5 text-[10px] font-semibold">
                      <span className="text-primary">{TYPE_LABELS[item.type]}</span>
                      {item.year && (
                        <>
                          <span>·</span>
                          <span className="font-mono">{item.year}</span>
                        </>
                      )}
                    </div>
                    <h3 className="text-foreground mt-0.5 line-clamp-1 text-xs font-semibold">
                      {item.title}
                    </h3>
                    <p className="text-muted mt-1 line-clamp-2 text-[11px] leading-snug">
                      {item.reason}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isAdded || isAdding}
                  onClick={() => handleAdd(item)}
                  className={`flex w-full cursor-pointer items-center justify-center gap-1 rounded-lg border py-1.5 text-[11px] font-semibold transition-all ${
                    isAdded
                      ? "border-primary/30 bg-primary/10 text-primary"
                      : "border-border bg-background hover:border-primary/40 hover:text-primary text-foreground"
                  } disabled:cursor-default`}
                >
                  {isAdded ? (
                    <>
                      <CheckIcon sx={{ fontSize: 13 }} />
                      <span>Added to Vault</span>
                    </>
                  ) : (
                    <>
                      <AddIcon sx={{ fontSize: 13 }} />
                      <span>{isAdding ? "Adding..." : "Add to Vault"}</span>
                    </>
                  )}
                </button>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
