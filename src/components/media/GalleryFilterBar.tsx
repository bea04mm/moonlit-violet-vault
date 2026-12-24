/**
 * Status tabs, inline shelf search, favorites toggle, tag/creator filter toggles,
 * sort selector (including Next Airing for series), shelf/list view switcher,
 * searchable filter tray, and active filter chips for `TabbedDashboard`.
 *
 * @packageDocumentation
 */
"use client"

import { useState, useMemo } from "react"
import type { MediaType } from "@/lib/supabase/database.types"
import { FormControl, Select, MenuItem } from "@mui/material"
import SearchIcon from "@mui/icons-material/Search"
import CloseIcon from "@mui/icons-material/Close"
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown"
import GridViewIcon from "@mui/icons-material/GridView"
import ViewListIcon from "@mui/icons-material/ViewList"
import FavoriteIcon from "@mui/icons-material/Favorite"
import FavoriteBorderIcon from "@mui/icons-material/FavoriteBorder"
import { VaultTooltip } from "@/components/ui/VaultTooltip"

export const SORT_OPTIONS = [
  "date_added",
  "updated_at",
  "title",
  "release_year",
  "user_rating",
  "next_air_date",
] as const
export type SortOption = (typeof SORT_OPTIONS)[number]
export const VIEW_MODES = ["shelf", "list"] as const
export type ViewMode = (typeof VIEW_MODES)[number]
export type FacetOption = { name: string; count: number }

const SELECT_SX = {
  height: 30,
  fontSize: "0.75rem",
  fontWeight: 500,
  borderRadius: "0.5rem",
  bgcolor: "transparent",
  color: "inherit",
  "& .MuiOutlinedInput-notchedOutline, &:hover .MuiOutlinedInput-notchedOutline, &.Mui-focused .MuiOutlinedInput-notchedOutline":
    {
      border: "none",
    },
  "& .MuiSelect-select": {
    py: "5px",
    pl: "10px",
    pr: "25px !important",
    display: "flex",
    alignItems: "center",
  },
  "& .MuiSvgIcon-root": {
    color: "currentColor",
    fontSize: 15,
    right: "7px",
  },
} as const

const VIEW_OPTIONS = [
  { mode: "shelf" as const, label: "Poster shelf view", Icon: GridViewIcon, iconSize: 15 },
  { mode: "list" as const, label: "Compact list view", Icon: ViewListIcon, iconSize: 16 },
]

export interface GalleryFilterBarProps {
  type: MediaType
  tabs: { id: string; label: string }[]
  tabCounts: Record<string, number>
  activeTabId: string
  onTabChange: (tabId: string) => void
  searchQuery: string
  onSearchChange: (query: string) => void
  onlyFavorites: boolean
  onToggleFavorites: () => void
  sortBy: SortOption
  onSortChange: (sort: SortOption) => void
  viewMode: ViewMode
  onViewModeChange: (mode: ViewMode) => void
  availableTags: FacetOption[]
  selectedTags: string[]
  onToggleTag: (tag: string) => void
  onClearTags: () => void
  creatorConfig?: { label: string; plural: string }
  availableCreators: FacetOption[]
  selectedCreators: string[]
  onToggleCreator: (creator: string) => void
  onClearCreators: () => void
  onClearAllFilters: () => void
}

const pillClass = (isSelected: boolean) =>
  `inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
    isSelected
      ? "bg-primary/20 text-primary border-primary/40 font-semibold shadow-2xs"
      : "bg-surface text-muted border-border hover:border-primary hover:text-foreground"
  }`

export function GalleryFilterBar({
  type,
  tabs,
  tabCounts,
  activeTabId,
  onTabChange,
  searchQuery,
  onSearchChange,
  onlyFavorites,
  onToggleFavorites,
  sortBy,
  onSortChange,
  viewMode,
  onViewModeChange,
  availableTags,
  selectedTags,
  onToggleTag,
  onClearTags,
  creatorConfig,
  availableCreators,
  selectedCreators,
  onToggleCreator,
  onClearCreators,
  onClearAllFilters,
}: GalleryFilterBarProps) {
  const [openFilter, setOpenFilter] = useState<"tags" | "creator" | null>(null)
  const [filterQuery, setFilterQuery] = useState("")
  const [sortOpen, setSortOpen] = useState(false)

  const selectedTagKeys = useMemo(() => new Set(selectedTags.map((t) => t.toLowerCase())), [selectedTags])
  const selectedCreatorKeys = useMemo(
    () => new Set(selectedCreators.map((c) => c.toLowerCase())),
    [selectedCreators]
  )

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
          onToggle: onToggleTag,
          onClear: () => { setFilterQuery(""); onClearTags() },
        }
      : openFilter === "creator" && showCreatorFilter && creatorConfig
        ? {
            label: creatorConfig.label.toLowerCase(),
            plural: creatorConfig.plural,
            options: availableCreators,
            selectedKeys: selectedCreatorKeys,
            onToggle: onToggleCreator,
            onClear: () => { setFilterQuery(""); onClearCreators() },
          }
        : null

  const normalizedQuery = filterQuery.trim().toLowerCase()
  const visibleTrayOptions = activeTray
    ? normalizedQuery
      ? activeTray.options.filter((o) => o.name.toLowerCase().includes(normalizedQuery))
      : activeTray.options
    : []

  const filterToggles = [
    ...(showTagsFilter ? [{ id: "tags" as const, label: "Tags", count: selectedTags.length, tooltip: "Filter by tags or genres" }] : []),
    ...(showCreatorFilter && creatorConfig
      ? [{ id: "creator" as const, label: creatorConfig.label, count: selectedCreators.length, tooltip: `Filter by ${creatorConfig.label.toLowerCase()}` }]
      : []),
  ]

  const activeChips = [
    ...(onlyFavorites
      ? [{ key: "favorites", label: "Favorites only", onRemove: onToggleFavorites }]
      : []),
    ...(searchQuery.trim()
      ? [{ key: "search", label: `Search: “${searchQuery.trim()}”`, onRemove: () => onSearchChange("") }]
      : []),
    ...selectedTags.map((tag) => ({ key: `tag-${tag}`, label: `Tag: ${tag}`, onRemove: () => onToggleTag(tag) })),
    ...(creatorConfig
      ? selectedCreators.map((creator) => ({ key: `creator-${creator}`, label: `${creatorConfig.label}: ${creator}`, onRemove: () => onToggleCreator(creator) }))
      : []),
  ]

  const hasActiveFilters = activeChips.length > 0

  return (
    <>
      <div className="mb-5 space-y-2.5 sm:mb-6 sm:space-y-0 sm:border-border sm:flex sm:flex-row sm:items-end sm:justify-between sm:gap-2 sm:border-b">
        {/* Underline Status Tabs */}
        <div className="border-border custom-scrollbar flex min-w-0 items-center gap-1 overflow-x-auto border-b sm:border-b-0">
          {tabs.map((tab) => {
            const count = tabCounts[tab.id] ?? 0
            const isActive = activeTabId === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setFilterQuery("")
                  onTabChange(tab.id)
                }}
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

        {/* Search, Favorites, Filters, Sort, and Shelf/List Toggle */}
        <div className="flex flex-col gap-2 sm:shrink-0 sm:flex-row sm:flex-wrap sm:items-center sm:gap-1.5 sm:pb-2">
          {/* Mobile Row 1: Full-width Search + Favorites + View Toggle */}
          <div className="flex items-center gap-1.5 sm:contents">
            <div className="relative min-w-0 flex-1 sm:flex-initial">
              <SearchIcon
                sx={{ fontSize: 14 }}
                className="text-muted pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape" && searchQuery) onSearchChange("")
                }}
                placeholder="Filter shelf..."
                aria-label={`Search ${type} shelf`}
                className="border-border bg-surface text-foreground placeholder:text-muted focus:border-primary focus:ring-primary/25 h-8 w-full rounded-lg border pr-6 pl-7 text-xs transition-all focus:ring-2 focus:outline-none sm:w-40 sm:focus:w-52"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange("")}
                  aria-label="Clear shelf search"
                  className="text-muted hover:text-foreground absolute top-1/2 right-1.5 flex h-5 w-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded transition-colors"
                >
                  <CloseIcon sx={{ fontSize: 12 }} />
                </button>
              )}
            </div>

            <VaultTooltip label={onlyFavorites ? "Showing favorites only" : "Filter favorites"} placement="bottom">
              <button
                type="button"
                onClick={onToggleFavorites}
                aria-pressed={onlyFavorites}
                aria-label="Toggle favorites filter"
                className={`flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border transition-colors ${
                  onlyFavorites
                    ? "border-rose-500/40 bg-rose-500/12 text-rose-500"
                    : "border-border bg-surface text-muted hover:text-foreground hover:bg-surface-elevated"
                }`}
              >
                {onlyFavorites ? (
                  <FavoriteIcon sx={{ fontSize: 15 }} />
                ) : (
                  <FavoriteBorderIcon sx={{ fontSize: 15 }} />
                )}
              </button>
            </VaultTooltip>

            <div
              className="border-border bg-surface flex h-8 shrink-0 items-center gap-0.5 rounded-lg border px-0.5 sm:order-last"
              role="group"
              aria-label="View layout"
            >
              {VIEW_OPTIONS.map(({ mode, label, Icon, iconSize }) => (
                <VaultTooltip key={mode} label={label} placement="bottom">
                  <button
                    type="button"
                    onClick={() => {
                      onViewModeChange(mode)
                      document.cookie = `vault-view-${type}=${mode}; path=/; max-age=31536000; SameSite=Lax`
                    }}
                    aria-label={label}
                    aria-pressed={viewMode === mode}
                    className={`flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-md transition-colors ${
                      viewMode === mode
                        ? "bg-primary/15 text-primary"
                        : "text-muted hover:text-foreground hover:bg-surface-elevated"
                    }`}
                  >
                    <Icon sx={{ fontSize: iconSize }} />
                  </button>
                </VaultTooltip>
              ))}
            </div>
          </div>

          {/* Mobile Row 2: Filter Toggles + Sort */}
          <div className="flex items-center justify-between gap-1.5 sm:contents">
            <div className="flex items-center gap-1.5 sm:contents">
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
            </div>

            <VaultTooltip label="Sort items" enabled={!sortOpen} placement="bottom">
              <div className="border-border bg-surface text-muted hover:text-foreground hover:bg-surface-elevated flex h-8 shrink-0 items-center rounded-lg border transition-colors">
                <FormControl size="small">
                  <Select
                    value={sortBy}
                    open={sortOpen}
                    onOpen={() => setSortOpen(true)}
                    onClose={() => setSortOpen(false)}
                    onChange={(e) => onSortChange(e.target.value as SortOption)}
                    displayEmpty
                    IconComponent={KeyboardArrowDownIcon}
                    sx={SELECT_SX}
                  >
                    <MenuItem value="date_added">Recently Added</MenuItem>
                    <MenuItem value="updated_at">Last Modified</MenuItem>
                    {type === "series" && (
                      <MenuItem value="next_air_date">Next Airing (Soonest)</MenuItem>
                    )}
                    <MenuItem value="title">Title (A-Z)</MenuItem>
                    <MenuItem value="release_year">Release Year (Newest)</MenuItem>
                    <MenuItem value="user_rating">Rating (Highest)</MenuItem>
                  </Select>
                </FormControl>
              </div>
            </VaultTooltip>
          </div>
        </div>
      </div>

      {/* Expanded Searchable Filter Tray (Tags or Author / Director) */}
      {activeTray && (
        <div className="animate-fade-in border-border bg-surface/80 mb-6 flex flex-col gap-2.5 rounded-xl border p-3 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-muted text-xs font-semibold">Filter by {activeTray.label}</span>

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
          <span className="text-muted mr-1 text-xs font-medium">Active:</span>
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
            onClick={() => {
              setFilterQuery("")
              onClearAllFilters()
            }}
            className="border-border bg-surface hover:bg-surface-elevated text-muted hover:border-primary/40 hover:text-foreground inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium transition-colors"
          >
            <CloseIcon sx={{ fontSize: 12 }} className="text-current" aria-hidden="true" />
            <span>Clear all</span>
          </button>
        </div>
      )}
    </>
  )
}
