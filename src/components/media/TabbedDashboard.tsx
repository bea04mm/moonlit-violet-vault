"use client"

import { useState, useMemo, useEffect, useRef, useOptimistic, ViewTransition } from "react"
import { useSearchParams, usePathname } from "next/navigation"
import type { MediaItem, MediaType } from "@/lib/supabase/database.types"
import { MediaGrid } from "./MediaGrid"
import type { MediaOptimisticUpdate } from "./MediaCard"
import { GalleryFilterBar, SORT_OPTIONS, VIEW_MODES, type ViewMode, type FacetOption } from "./GalleryFilterBar"
import { PageHeader } from "@/components/layout/PageHeader"
import SyncIcon from "@mui/icons-material/Sync"
import { syncAllSeriesAction, syncAllMoviesAction } from "@/lib/actions/mediaSyncActions"
import { parseCreators, hasAiredUnwatchedEpisode, getLastModifiedTime } from "@/lib/utils/formatters"
import { usePersistedSort } from "@/lib/hooks/usePersistedSort"
import { toast } from "sonner"
import { VaultTooltip } from "@/components/ui/VaultTooltip"
import { MediaCardSkeleton, MediaCardRowSkeleton, Skeleton } from "@/components/ui/Skeleton"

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

type CreatorField = "author" | "director"
type TabConfig = { id: string; label: string; filterFn: (item: MediaItem) => boolean }

const TABS_BY_TYPE: Record<MediaType, TabConfig[]> = {
  series: [
    {
      id: "watching",
      label: "Watching",
      filterFn: (i) =>
        i.status === "watching" || (i.status === "watched" && hasAiredUnwatchedEpisode(i)),
    },
    { id: "want_to_watch", label: "Want to Watch", filterFn: (i) => i.status === "want_to_watch" },
    {
      id: "waiting",
      label: "Waiting",
      filterFn: (i) =>
        i.status === "watched" &&
        i.tmdb_status === "Returning Series" &&
        !hasAiredUnwatchedEpisode(i),
    },
    {
      id: "ended",
      label: "Ended",
      filterFn: (i) =>
        i.status === "watched" &&
        i.tmdb_status !== "Returning Series" &&
        !hasAiredUnwatchedEpisode(i),
    },
    { id: "other", label: "Other", filterFn: (i) => i.status === "dropped" || i.status === "on_hold" },
  ],
  movie: [
    { id: "want_to_watch", label: "Want to Watch", filterFn: (i) => i.status === "want_to_watch" },
    { id: "watching", label: "Watching", filterFn: (i) => i.status === "watching" },
    { id: "watched", label: "Watched", filterFn: (i) => i.status === "watched" },
    { id: "other", label: "Other", filterFn: (i) => i.status === "dropped" || i.status === "on_hold" },
  ],
  book: [
    { id: "reading", label: "Reading", filterFn: (i) => i.status === "reading" },
    { id: "want_to_read", label: "Want to Read", filterFn: (i) => i.status === "want_to_read" },
    { id: "read", label: "Read", filterFn: (i) => i.status === "read" },
    { id: "other", label: "Other", filterFn: (i) => i.status === "dropped" || i.status === "on_hold" },
  ],
  recipe: [
    { id: "want_to_cook", label: "To Cook", filterFn: (i) => i.status === "want_to_cook" },
    { id: "cooked", label: "Cooked", filterFn: (i) => i.status === "cooked" },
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
    { label: string; pendingLabel: string; tooltip: string; action: (forceAll: boolean) => Promise<{ success: boolean; message: string }> }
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
  const [viewMode, setViewMode] = usePersistedSort<ViewMode>(`vault-view-${type}`, "shelf", VIEW_MODES)
  const [selectedTags, setSelectedTags] = useState<string[]>([])
  const [isSyncing, setIsSyncing] = useState(false)

  const selectedCreators = useMemo(
    () => (creatorConfig ? readCreatorParams(searchParams, creatorConfig.field) : []),
    [searchParams, creatorConfig]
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

  const clearCreators = () => syncUrl(activeTabId, [])
  const clearAllFilters = () => {
    setSelectedTags([])
    syncUrl(activeTabId, [])
  }

  const handleSync = async () => {
    if (!syncConfig) return
    setIsSyncing(true)
    try {
      const res = await syncConfig.action(true)
      if (res.success) toast.success(res.message)
      else toast.error(res.message || `Failed to ${syncConfig.label.toLowerCase()}`)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Unknown error"
      toast.error(`Failed to ${syncConfig.label.toLowerCase()}: ${msg}`)
    } finally {
      setIsSyncing(false)
    }
  }

  const activeTab = activeTabs.find((t) => t.id === activeTabId) || activeTabs[0]

  const tabCounts = useMemo(
    () => Object.fromEntries(activeTabs.map((t) => [t.id, optimisticItems.filter(t.filterFn).length])),
    [activeTabs, optimisticItems]
  )
  const tabItems = useMemo(() => optimisticItems.filter(activeTab.filterFn), [optimisticItems, activeTab])
  const availableTags = useMemo(
    () => collectFacetCounts(tabItems, (i) => [...(i.tags || []), ...(i.genres || [])]),
    [tabItems]
  )
  const availableCreators = useMemo(
    () =>
      creatorConfig
        ? collectFacetCounts(tabItems, (i) => parseCreators(i[creatorConfig.field]), selectedCreators)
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

  const emptyParts: string[] = []
  if (selectedTags.length > 0) emptyParts.push("selected tags")
  if (creatorConfig && selectedCreators.length > 0) {
    emptyParts.push(`${creatorConfig.label.toLowerCase()} (${selectedCreators.join(", ")})`)
  }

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

        <GalleryFilterBar
          type={type}
          tabs={activeTabs}
          tabCounts={tabCounts}
          activeTabId={activeTabId}
          onTabChange={handleTabChange}
          sortBy={sortBy}
          onSortChange={setSortBy}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          availableTags={availableTags}
          selectedTags={selectedTags}
          onToggleTag={toggleTag}
          onClearTags={() => setSelectedTags([])}
          creatorConfig={creatorConfig}
          availableCreators={availableCreators}
          selectedCreators={selectedCreators}
          onToggleCreator={toggleCreator}
          onClearCreators={clearCreators}
          onClearAllFilters={clearAllFilters}
        />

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
    </ViewTransition>
  )
}
