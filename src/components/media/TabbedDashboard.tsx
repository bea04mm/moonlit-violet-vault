/**
 * Tabbed Dashboard component for organizing and filtering media items.
 *
 * @packageDocumentation
 */
"use client"

import { useState, useMemo, useEffect, useRef, useOptimistic, ViewTransition } from "react"
import { useSearchParams, usePathname } from "next/navigation"
import type { MediaItem, MediaType } from "@/lib/supabase/database.types"
import { MediaGrid } from "./MediaGrid"
import type { MediaOptimisticUpdate } from "./MediaCard"
import { FormControl, Select, MenuItem } from "@mui/material"
import { PageHeader } from "@/components/layout/PageHeader"
import SyncIcon from "@mui/icons-material/Sync"
import SearchIcon from "@mui/icons-material/Search"
import CloseIcon from "@mui/icons-material/Close"
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown"
import GridViewIcon from "@mui/icons-material/GridView"
import ViewListIcon from "@mui/icons-material/ViewList"
import { syncAllSeriesAction, syncAllMoviesAction } from "@/lib/actions/mediaActions"
import {
  parseCreators,
  hasAiredUnwatchedEpisode,
  getLastModifiedTime,
} from "@/lib/utils/formatters"
import { usePersistedSort } from "@/lib/hooks/usePersistedSort"
import { toast } from "sonner"
import { VaultTooltip } from "@/components/ui/VaultTooltip"
import { MediaCardSkeleton, MediaCardRowSkeleton, Skeleton } from "@/components/ui/Skeleton"

/**
 * Props interface for TabbedDashboard.
 */
export interface TabbedDashboardProps {
  type: MediaType
  items: MediaItem[]
  title?: string
  accent?: string
  description?: string
}

export interface TabbedDashboardLoadingProps {
  type: MediaType
  title?: string
  accent?: string
  description?: string
  initialViewMode?: ViewMode
}

const SORT_OPTIONS = ["date_added", "updated_at", "title", "release_year", "user_rating"] as const
type SortOption = (typeof SORT_OPTIONS)[number]
const VIEW_MODES = ["shelf", "list"] as const
type ViewMode = (typeof VIEW_MODES)[number]
type CreatorField = "author" | "director"
type FacetOption = { name: string; count: number }

type TabConfig = {
  id: string
  label: string
  filterFn: (item: MediaItem) => boolean
}

const TABS_BY_TYPE: Record<MediaType, TabConfig[]> = {
  series: [
    {
      id: "watching",
      label: "Watching",
      filterFn: (item) =>
        item.status === "watching" ||
        (item.status === "watched" && hasAiredUnwatchedEpisode(item)),
    },
    {
      id: "want_to_watch",
      label: "Want to Watch",
      filterFn: (item) => item.status === "want_to_watch",
    },
    {
      id: "waiting",
      label: "Waiting",
      filterFn: (item) =>
        item.status === "watched" &&
        item.tmdb_status === "Returning Series" &&
        !hasAiredUnwatchedEpisode(item),
    },
    {
      id: "ended",
      label: "Ended",
      filterFn: (item) =>
        item.status === "watched" &&
        item.tmdb_status !== "Returning Series" &&
        !hasAiredUnwatchedEpisode(item),
    },
    {
      id: "other",
      label: "Other",
      filterFn: (item) => item.status === "dropped" || item.status === "on_hold",
    },
  ],
  movie: [
    {
      id: "want_to_watch",
      label: "Want to Watch",
      filterFn: (item) => item.status === "want_to_watch",
    },
    { id: "watching", label: "Watching", filterFn: (item) => item.status === "watching" },
    { id: "watched", label: "Watched", filterFn: (item) => item.status === "watched" },
    {
      id: "other",
      label: "Other",
      filterFn: (item) => item.status === "dropped" || item.status === "on_hold",
    },
  ],
  book: [
    { id: "reading", label: "Reading", filterFn: (item) => item.status === "reading" },
    {
      id: "want_to_read",
      label: "Want to Read",
      filterFn: (item) => item.status === "want_to_read",
    },
    { id: "read", label: "Read", filterFn: (item) => item.status === "read" },
    {
      id: "other",
      label: "Other",
      filterFn: (item) => item.status === "dropped" || item.status === "on_hold",
    },
  ],
  recipe: [
    { id: "want_to_cook", label: "To Cook", filterFn: (item) => item.status === "want_to_cook" },
    { id: "cooked", label: "Cooked", filterFn: (item) => item.status === "cooked" },
  ],
}

const CREATOR_FILTER_CONFIG: Partial<
  Record<MediaType, { field: CreatorField; label: string; plural: string }>
> = {
  book: { field: "author", label: "Author", plural: "authors" },
  movie: { field: "director", label: "Director", plural: "directors" },
}

const SYNC_CONFIG: Partial<
  Record<
    MediaType,
    {
      label: string
      pendingLabel: string
      tooltip: string
      action: (forceAll: boolean) => Promise<{ success: boolean; message: string }>
    }
  >
> = {
  series: {
    label: "Sync Series",
    pendingLabel: "Syncing...",
    tooltip: "Auto-update all series with TMDB seasons and episodes",
    action: syncAllSeriesAction,
  },
  movie: {
    label: "Update Movies",
    pendingLabel: "Updating...",
    tooltip: "Update all movies with TMDB metadata, directors, and posters",
    action: syncAllMoviesAction,
  },
}

function readCreatorParams(params: Pick<URLSearchParams, "getAll">, field: CreatorField): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of params.getAll(field)) {
    const name = raw.trim()
    const key = name.toLowerCase()
    if (name && !seen.has(key)) {
      seen.add(key)
      result.push(name)
    }
  }
  return result
}

function collectFacetCounts(
  items: MediaItem[],
  getValues: (item: MediaItem) => string[],
  preserveSelected: string[] = []
): FacetOption[] {
  const map = new Map<string, FacetOption>()
  for (const item of items) {
    const itemSeen = new Set<string>()
    for (const raw of getValues(item)) {
      const name = raw.trim()
      const key = name.toLowerCase()
      if (!name || itemSeen.has(key)) continue
      itemSeen.add(key)
      const existing = map.get(key)
      if (existing) existing.count++
      else map.set(key, { name, count: 1 })
    }
  }
  for (const selected of preserveSelected) {
    const key = selected.toLowerCase()
    if (!map.has(key)) map.set(key, { name: selected, count: 0 })
  }
  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name))
}

export function TabbedDashboardLoading({
  type,
  title,
  accent,
  description,
  initialViewMode = "shelf",
}: TabbedDashboardLoadingProps) {
  const tabs = TABS_BY_TYPE[type]
  const hasCreatorFilter = Boolean(CREATOR_FILTER_CONFIG[type])
  const hasSyncButton = Boolean(SYNC_CONFIG[type])

  return (
    <ViewTransition exit="vault-skeleton">
      <div className="w-full" aria-label={`Loading ${type} gallery`}>
        {title && (
          <PageHeader
            title={title}
            accent={accent}
            description={description}
            action={hasSyncButton ? <Skeleton className="h-8 w-28 rounded-lg" /> : undefined}
          />
        )}

        <div className="border-border mb-6 flex flex-col justify-between gap-3 border-b pb-2.5 sm:flex-row sm:items-center">
          <div className="flex items-center gap-4 overflow-hidden">
            {tabs.map((tab) => (
              <Skeleton
                key={tab.id}
                className={`h-5 shrink-0 ${tab.label.length > 10 ? "w-24" : "w-16"}`}
              />
            ))}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Skeleton className="h-7 w-14" />
            {hasCreatorFilter && <Skeleton className="h-7 w-18" />}
            <Skeleton className="h-7 w-32" />
            <Skeleton className="h-7 w-14" />
            <Skeleton className="h-8 w-[72px] rounded-lg" />
          </div>
        </div>

        {initialViewMode === "list" ? (
          <div className="border-border bg-surface divide-border divide-y overflow-hidden rounded-xl border">
            {[...Array(10)].map((_, i) => (
              <MediaCardRowSkeleton key={i} />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
            {[...Array(10)].map((_, i) => (
              <MediaCardSkeleton key={i} />
            ))}
          </div>
        )}
      </div>
    </ViewTransition>
  )
}

/**
 * Tabbed interface for filtering media lists by status, tags/genres, and author/director.
 */
export function TabbedDashboard({ type, items, title, accent, description }: TabbedDashboardProps) {
  const [optimisticItems, applyOptimisticUpdate] = useOptimistic(
    items,
    (state: MediaItem[], update: MediaOptimisticUpdate) =>
      "deleted" in update
        ? state.filter((i) => i.id !== update.id)
        : state.map((i) => (i.id === update.id ? { ...i, ...update.patch } : i))
  )
  const activeTabs = TABS_BY_TYPE[type]
  const creatorConfig = CREATOR_FILTER_CONFIG[type]
  const syncConfig = SYNC_CONFIG[type]

  const searchParams = useSearchParams()
  const pathname = usePathname()

  const [sortBy, setSortBy] = usePersistedSort(`vault-sort-${type}`, "date_added", SORT_OPTIONS)
  const [viewMode, setViewMode] = usePersistedSort<ViewMode>(
    `vault-view-${type}`,
    "shelf",
    VIEW_MODES
  )
  const [selectedTags, setSelectedTags] = useState<string[]>([])
  const [openFilter, setOpenFilter] = useState<"tags" | "creator" | null>(null)
  const [filterQuery, setFilterQuery] = useState("")
  const [isSyncing, setIsSyncing] = useState(false)

  const selectedCreators = useMemo(
    () => (creatorConfig ? readCreatorParams(searchParams, creatorConfig.field) : []),
    [searchParams, creatorConfig]
  )

  const selectedTagKeys = useMemo(
    () => new Set(selectedTags.map((t) => t.toLowerCase())),
    [selectedTags]
  )

  const selectedCreatorKeys = useMemo(
    () => new Set(selectedCreators.map((c) => c.toLowerCase())),
    [selectedCreators]
  )

  const activeTabId = useMemo(() => {
    const tabParam = searchParams.get("tab")
    if (tabParam && activeTabs.some((t) => t.id === tabParam)) return tabParam

    if (creatorConfig && selectedCreatorKeys.size > 0) {
      const matchingTab = activeTabs.find((tab) =>
        items.some(
          (item) =>
            tab.filterFn(item) &&
            parseCreators(item[creatorConfig.field]).some((c) =>
              selectedCreatorKeys.has(c.toLowerCase())
            )
        )
      )
      if (matchingTab) return matchingTab.id
    }

    return activeTabs[0]?.id ?? ""
  }, [searchParams, activeTabs, creatorConfig, selectedCreatorKeys, items])

  const syncUrl = (nextTabId: string, nextCreators: string[]) => {
    const params = new URLSearchParams(window.location.search)
    params.set("tab", nextTabId)
    if (creatorConfig) {
      params.delete(creatorConfig.field)
      nextCreators.forEach((c) => params.append(creatorConfig.field, c))
    }
    const query = params.toString()
    window.history.replaceState(null, "", query ? `${pathname}?${query}` : pathname)
  }

  const scrollKey = `vault-scroll-${type}:${activeTabId}`
  const isRestoringScroll = useRef(true)

  useEffect(() => {
    isRestoringScroll.current = true
    const saved = sessionStorage.getItem(scrollKey)
    const targetY = saved ? parseInt(saved, 10) : 0
    const raf = requestAnimationFrame(() => {
      if (targetY > 0) {
        window.scrollTo({ top: targetY, behavior: "instant" as ScrollBehavior })
      }
      isRestoringScroll.current = false
    })

    let ticking = false
    const onScroll = () => {
      if (isRestoringScroll.current || ticking) return
      ticking = true
      requestAnimationFrame(() => {
        sessionStorage.setItem(scrollKey, String(Math.round(window.scrollY)))
        ticking = false
      })
    }

    window.addEventListener("scroll", onScroll, { passive: true })
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener("scroll", onScroll)
    }
  }, [scrollKey])

  const handleTabChange = (tabId: string) => {
    setSelectedTags([])
    setFilterQuery("")
    sessionStorage.removeItem(`vault-scroll-${type}:${tabId}`)
    syncUrl(tabId, selectedCreators)
    window.scrollTo({ top: 0, behavior: "auto" })
  }

  const toggleTag = (tag: string) => {
    const key = tag.toLowerCase()
    setSelectedTags((prev) =>
      prev.some((t) => t.toLowerCase() === key)
        ? prev.filter((t) => t.toLowerCase() !== key)
        : [...prev, tag]
    )
  }

  const toggleCreator = (name: string) => {
    const key = name.toLowerCase()
    const next = selectedCreatorKeys.has(key)
      ? selectedCreators.filter((c) => c.toLowerCase() !== key)
      : [...selectedCreators, name]
    syncUrl(activeTabId, next)
  }

  const clearCreators = () => {
    setFilterQuery("")
    syncUrl(activeTabId, [])
  }

  const clearAllFilters = () => {
    setSelectedTags([])
    setFilterQuery("")
    syncUrl(activeTabId, [])
  }

  const handleSync = async () => {
    if (!syncConfig) return
    setIsSyncing(true)
    try {
      const res = await syncConfig.action(true)
      if (res.success) {
        toast.success(res.message)
      } else {
        toast.error(res.message || `Failed to ${syncConfig.label.toLowerCase()}`)
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Unknown error"
      toast.error(`Failed to ${syncConfig.label.toLowerCase()}: ${msg}`)
    } finally {
      setIsSyncing(false)
    }
  }

  const activeTab = activeTabs.find((t) => t.id === activeTabId) || activeTabs[0]

  const tabCounts = useMemo(
    () =>
      Object.fromEntries(
        activeTabs.map((tab) => [tab.id, optimisticItems.filter(tab.filterFn).length])
      ),
    [activeTabs, optimisticItems]
  )

  const tabItems = useMemo(
    () => optimisticItems.filter(activeTab.filterFn),
    [optimisticItems, activeTab]
  )

  const availableTags = useMemo(
    () => collectFacetCounts(tabItems, (item) => [...(item.tags || []), ...(item.genres || [])]),
    [tabItems]
  )

  const availableCreators = useMemo(
    () =>
      creatorConfig
        ? collectFacetCounts(
            tabItems,
            (item) => parseCreators(item[creatorConfig.field]),
            selectedCreators
          )
        : [],
    [tabItems, creatorConfig, selectedCreators]
  )

  const filteredItems = useMemo(() => {
    let result = tabItems

    if (selectedTags.length > 0) {
      result = result.filter((item) => {
        const itemTagKeys = new Set(
          [...(item.tags || []), ...(item.genres || [])]
            .map((t) => t.trim().toLowerCase())
            .filter(Boolean)
        )
        return selectedTags.every((t) => itemTagKeys.has(t.toLowerCase()))
      })
    }

    if (creatorConfig && selectedCreatorKeys.size > 0) {
      result = result.filter((item) =>
        parseCreators(item[creatorConfig.field]).some((c) =>
          selectedCreatorKeys.has(c.toLowerCase())
        )
      )
    }

    return [...result].sort((a, b) => {
      if (sortBy === "updated_at") {
        return getLastModifiedTime(b) - getLastModifiedTime(a) || a.id.localeCompare(b.id)
      }
      if (sortBy === "title") return a.title.localeCompare(b.title)
      if (sortBy === "release_year") return (b.release_year || 0) - (a.release_year || 0)
      if (sortBy === "user_rating") return (b.user_rating || 0) - (a.user_rating || 0)
      return new Date(b.date_added).getTime() - new Date(a.date_added).getTime()
    })
  }, [tabItems, selectedTags, creatorConfig, selectedCreatorKeys, sortBy])

  const showTagsFilter = availableTags.length > 0 || selectedTags.length > 0
  const showCreatorFilter =
    Boolean(creatorConfig) && (availableCreators.length > 0 || selectedCreators.length > 0)

  const activeTray =
    openFilter === "tags" && showTagsFilter
      ? {
          label: "tag",
          plural: "tags",
          options: availableTags,
          selectedKeys: selectedTagKeys,
          onToggle: toggleTag,
          onClear: () => {
            setFilterQuery("")
            setSelectedTags([])
          },
        }
      : openFilter === "creator" && showCreatorFilter && creatorConfig
        ? {
            label: creatorConfig.label.toLowerCase(),
            plural: creatorConfig.plural,
            options: availableCreators,
            selectedKeys: selectedCreatorKeys,
            onToggle: toggleCreator,
            onClear: clearCreators,
          }
        : null

  const normalizedQuery = filterQuery.trim().toLowerCase()
  const visibleTrayOptions = activeTray
    ? normalizedQuery
      ? activeTray.options.filter((o) => o.name.toLowerCase().includes(normalizedQuery))
      : activeTray.options
    : []

  const filterToggles = [
    ...(showTagsFilter
      ? [
          {
            id: "tags" as const,
            label: "Tags",
            count: selectedTags.length,
            tooltip: "Filter by tags or genres",
          },
        ]
      : []),
    ...(showCreatorFilter && creatorConfig
      ? [
          {
            id: "creator" as const,
            label: creatorConfig.label,
            count: selectedCreators.length,
            tooltip: `Filter by ${creatorConfig.label.toLowerCase()}`,
          },
        ]
      : []),
  ]

  const activeChips = [
    ...selectedTags.map((tag) => ({
      key: `tag-${tag}`,
      label: `Tag: ${tag}`,
      onRemove: () => toggleTag(tag),
    })),
    ...(creatorConfig
      ? selectedCreators.map((creator) => ({
          key: `creator-${creator}`,
          label: `${creatorConfig.label}: ${creator}`,
          onRemove: () => toggleCreator(creator),
        }))
      : []),
  ]

  const hasActiveFilters = activeChips.length > 0

  const emptyParts: string[] = []
  if (selectedTags.length > 0) emptyParts.push("selected tags")
  if (creatorConfig && selectedCreators.length > 0) {
    emptyParts.push(`${creatorConfig.label.toLowerCase()} (${selectedCreators.join(", ")})`)
  }

  const pillClass = (isSelected: boolean) =>
    `inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
      isSelected
        ? "bg-primary/20 text-primary border-primary/40 font-semibold shadow-2xs"
        : "bg-surface text-muted border-border hover:border-primary hover:text-foreground"
    }`

  const syncAction = syncConfig ? (
    <VaultTooltip label={syncConfig.tooltip} enabled={!isSyncing} placement="bottom">
      <button
        type="button"
        onClick={handleSync}
        disabled={isSyncing}
        className="border-border bg-surface hover:bg-surface-elevated hover:border-primary/40 text-foreground flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-medium shadow-2xs transition-colors disabled:opacity-50"
      >
        <SyncIcon
          sx={{ fontSize: 14 }}
          className={isSyncing ? "text-primary animate-spin" : "text-primary"}
        />
        <span>{isSyncing ? syncConfig.pendingLabel : syncConfig.label}</span>
      </button>
    </VaultTooltip>
  ) : undefined

  const filterBar = (
    <div className="border-border mb-6 flex flex-col justify-between gap-2 border-b sm:flex-row sm:items-end">
      {/* Underline Status Tabs */}
      <div className="custom-scrollbar flex min-w-0 items-center gap-1 overflow-x-auto">
        {activeTabs.map((tab) => {
          const count = tabCounts[tab.id] ?? 0
          const isActive = activeTabId === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleTabChange(tab.id)}
              className={`relative flex shrink-0 cursor-pointer items-center gap-1.5 px-3 py-2.5 text-xs whitespace-nowrap transition-colors ${
                isActive
                  ? "text-heading font-semibold"
                  : "text-muted hover:text-foreground font-medium"
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`font-mono text-[11px] ${
                  isActive ? "text-primary font-semibold" : "text-muted/75"
                }`}
              >
                {count}
              </span>
              {isActive && (
                <span
                  aria-hidden="true"
                  className="bg-primary absolute inset-x-2 bottom-0 h-0.5 rounded-full"
                />
              )}
            </button>
          )
        })}
      </div>

      {/* Filters, Sort, and Shelf/List Toggle */}
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 pb-2">
        {filterToggles.map((toggle) => {
          const isOpen = openFilter === toggle.id
          const isHighlighted = toggle.count > 0 || isOpen
          return (
            <VaultTooltip key={toggle.id} label={toggle.tooltip} placement="bottom">
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => {
                  setFilterQuery("")
                  setOpenFilter((prev) => (prev === toggle.id ? null : toggle.id))
                }}
                className={`flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  isHighlighted
                    ? "bg-primary/12 text-primary border-primary/35 font-semibold"
                    : "border-border bg-surface text-muted hover:text-foreground hover:bg-surface-elevated"
                }`}
              >
                <span>{toggle.label}</span>
                {toggle.count > 0 && (
                  <span className="bg-primary/20 text-primary flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-mono text-[10px] font-bold">
                    {toggle.count}
                  </span>
                )}
                <KeyboardArrowDownIcon
                  sx={{ fontSize: 15 }}
                  className={`transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
                />
              </button>
            </VaultTooltip>
          )
        })}

        <FormControl size="small" className="border-border bg-surface shrink-0 rounded-lg border">
          <Select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            displayEmpty
            sx={{
              height: 30,
              fontSize: "0.75rem",
              fontWeight: 500,
              borderRadius: "0.5rem",
              bgcolor: "transparent",
              color: "var(--color-foreground)",
              "&:hover": {
                color: "var(--color-primary)",
                bgcolor: "var(--color-surface-elevated)",
              },
              "&.Mui-focused": {
                color: "var(--color-primary)",
                bgcolor: "var(--color-surface-elevated)",
              },
              "& .MuiOutlinedInput-notchedOutline": { border: "none" },
              "&:hover .MuiOutlinedInput-notchedOutline": { border: "none" },
              "&.Mui-focused .MuiOutlinedInput-notchedOutline": { border: "none" },
              "& .MuiSelect-select": {
                py: "5px",
                pl: 1.5,
                pr: "26px !important",
                display: "flex",
                alignItems: "center",
              },
              "& .MuiSvgIcon-root": {
                color: "var(--color-primary)",
                fontSize: "1.1rem",
                right: "6px",
              },
            }}
          >
            <MenuItem value="date_added">Recently Added</MenuItem>
            <MenuItem value="updated_at">Last Modified</MenuItem>
            <MenuItem value="title">Title (A-Z)</MenuItem>
            <MenuItem value="release_year">Release Year (Newest)</MenuItem>
            <MenuItem value="user_rating">Rating (Highest)</MenuItem>
          </Select>
        </FormControl>

        <div
          className="border-border bg-surface flex h-8 shrink-0 items-center gap-0.5 rounded-lg border px-0.5"
          role="group"
          aria-label="View layout"
        >
          <VaultTooltip label="Poster shelf view" placement="bottom">
            <button
              type="button"
              onClick={() => {
                setViewMode("shelf")
                document.cookie = `vault-view-${type}=shelf; path=/; max-age=31536000; SameSite=Lax`
              }}
              aria-label="Poster shelf view"
              aria-pressed={viewMode === "shelf"}
              className={`flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-md transition-colors ${
                viewMode === "shelf"
                  ? "bg-primary/15 text-primary"
                  : "text-muted hover:text-foreground hover:bg-surface-elevated"
              }`}
            >
              <GridViewIcon sx={{ fontSize: 15 }} />
            </button>
          </VaultTooltip>
          <VaultTooltip label="Compact list view" placement="bottom">
            <button
              type="button"
              onClick={() => {
                setViewMode("list")
                document.cookie = `vault-view-${type}=list; path=/; max-age=31536000; SameSite=Lax`
              }}
              aria-label="Compact list view"
              aria-pressed={viewMode === "list"}
              className={`flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-md transition-colors ${
                viewMode === "list"
                  ? "bg-primary/15 text-primary"
                  : "text-muted hover:text-foreground hover:bg-surface-elevated"
              }`}
            >
              <ViewListIcon sx={{ fontSize: 16 }} />
            </button>
          </VaultTooltip>
        </div>
      </div>
    </div>
  )

  return (
    <ViewTransition enter="vault-content" default="none">
      <div className="w-full">
        {title && (
          <PageHeader
            title={title}
            accent={accent}
            description={description}
            action={syncAction}
          />
        )}

        {filterBar}

        <div>
          {/* Expanded Searchable Filter Tray (Tags or Author / Director) */}
          {activeTray && (
            <div className="animate-fade-in border-border bg-surface/80 mb-6 flex flex-col gap-2.5 rounded-xl border p-3 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-muted text-xs font-semibold">
                  Filter by {activeTray.label}
                </span>

                <div className="flex w-full items-center justify-end gap-2 sm:w-auto">
                  <div className="relative flex-1 sm:w-56 sm:flex-initial">
                    <SearchIcon
                      sx={{ fontSize: 15 }}
                      className="text-muted pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2"
                    />
                    <input
                      type="text"
                      value={filterQuery}
                      onChange={(e) => setFilterQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && visibleTrayOptions.length === 1) {
                          e.preventDefault()
                          activeTray.onToggle(visibleTrayOptions[0].name)
                        } else if (e.key === "Escape") {
                          if (filterQuery) setFilterQuery("")
                          else setOpenFilter(null)
                        }
                      }}
                      placeholder={`Search ${activeTray.plural}...`}
                      aria-label={`Search ${activeTray.plural}`}
                      className="bg-background border-border text-foreground placeholder:text-muted focus:border-primary focus:ring-primary/25 h-7 w-full rounded-lg border pr-7 pl-8 text-xs transition-colors focus:ring-2 focus:outline-none"
                    />
                    {filterQuery && (
                      <button
                        type="button"
                        onClick={() => setFilterQuery("")}
                        aria-label={`Clear ${activeTray.label} search`}
                        className="text-muted hover:text-foreground absolute top-1/2 right-1.5 flex h-5 w-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded transition-colors"
                      >
                        <CloseIcon sx={{ fontSize: 13 }} className="text-current" />
                      </button>
                    )}
                  </div>

                  {activeTray.selectedKeys.size > 0 && (
                    <button
                      type="button"
                      onClick={activeTray.onClear}
                      className="border-border bg-surface hover:bg-surface-elevated text-muted hover:border-primary/40 hover:text-foreground inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors"
                    >
                      <CloseIcon sx={{ fontSize: 13 }} className="text-current" />
                      <span>Clear</span>
                    </button>
                  )}
                </div>
              </div>

              {visibleTrayOptions.length > 0 ? (
                <div className="custom-scrollbar flex max-h-44 flex-wrap items-center gap-1.5 overflow-y-auto">
                  {visibleTrayOptions.map(({ name, count }) => {
                    const isSelected = activeTray.selectedKeys.has(name.toLowerCase())
                    return (
                      <button
                        key={name}
                        type="button"
                        onClick={() => activeTray.onToggle(name)}
                        className={pillClass(isSelected)}
                      >
                        <span>{name}</span>
                        <span
                          className={`font-mono text-[10px] ${isSelected ? "text-primary" : "text-muted/70"}`}
                        >
                          {count}
                        </span>
                      </button>
                    )
                  })}
                </div>
              ) : (
                <p className="text-muted py-1 text-xs">
                  No {activeTray.plural} matching &ldquo;{filterQuery}&rdquo;.
                </p>
              )}
            </div>
          )}

          {/* Active Filter Chips when Tray is Collapsed */}
          {openFilter === null && hasActiveFilters && (
            <div className="animate-fade-in mb-5 flex flex-wrap items-center gap-1.5">
              <span className="text-muted mr-1 text-xs font-medium">
                Active:
              </span>
              {activeChips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={chip.onRemove}
                  className="bg-primary/15 text-primary border-primary/35 hover:bg-primary/25 inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium transition-colors"
                >
                  <span>{chip.label}</span>
                  <CloseIcon sx={{ fontSize: 12 }} className="text-current" aria-hidden="true" />
                </button>
              ))}
              <button
                type="button"
                onClick={clearAllFilters}
                className="border-border bg-surface hover:bg-surface-elevated text-muted hover:border-primary/40 hover:text-foreground inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium transition-colors"
              >
                <CloseIcon sx={{ fontSize: 12 }} className="text-current" aria-hidden="true" />
                <span>Clear all</span>
              </button>
            </div>
          )}

          {/* Media Grid */}
          <MediaGrid
            key={activeTab.id}
            items={filteredItems}
            viewMode={viewMode}
            onOptimisticChange={applyOptimisticUpdate}
            emptyMessage={`No items found in ${activeTab.label.toLowerCase()}${
              emptyParts.length > 0 ? ` matching ${emptyParts.join(" and ")}` : ""
            }.`}
          />
        </div>
      </div>
    </ViewTransition>
  )
}
