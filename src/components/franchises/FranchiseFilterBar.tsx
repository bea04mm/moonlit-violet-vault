/**
 * Filter, search, sort, and era-drawer toolbar for the Franchise viewing checklist,
 * plus pure `filterAndSortFranchiseItems` and `parseReleaseDateTimestamp` helpers.
 *
 * @packageDocumentation
 */
"use client"

import { useState } from "react"
import type { FranchiseVaultItem } from "@/lib/actions/franchiseQueries"
import SearchIcon from "@mui/icons-material/Search"
import RestartAltIcon from "@mui/icons-material/RestartAlt"
import SortIcon from "@mui/icons-material/Sort"
import AddIcon from "@mui/icons-material/Add"
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown"
import { VaultTooltip } from "@/components/ui/VaultTooltip"

export type ChecklistSortOption = "year-asc" | "year-desc" | "catalog"
export type StatusFilter = "all" | "watched" | "unwatched" | "upcoming"
export type TypeFilter = "all" | "movie" | "series" | "book"

/**
 * Converts any release date string and year into a deterministic millisecond timestamp.
 * Guaranteed to return a valid numeric timestamp (never NaN) for strict, transitive sorting
 * that prevents server/client hydration mismatches.
 */
function parseReleaseDateTimestamp(releaseDate: string, year: number): number {
  if (!releaseDate || releaseDate.toLowerCase().includes("development")) {
    return new Date(year || 2099, 11, 31).getTime()
  }

  const lower = releaseDate.toLowerCase()
  if (lower.startsWith("early")) return new Date(year || 2026, 2, 1).getTime()
  if (lower.startsWith("mid") || lower.startsWith("summer")) {
    return new Date(year || 2026, 6, 1).getTime()
  }
  if (lower.startsWith("late") || lower.startsWith("fall")) {
    return new Date(year || 2026, 10, 1).getTime()
  }

  const startPart = releaseDate.split(/[–—\/\+]/)[0].trim()
  let parsed = Date.parse(startPart)
  if (!isNaN(parsed)) return parsed

  const cleanMonth = startPart
    .replace(/^Sept\b/i, "Sep")
    .replace(/^March\b/i, "Mar")
    .replace(/^April\b/i, "Apr")
    .replace(/^June\b/i, "Jun")
    .replace(/^July\b/i, "Jul")

  parsed = Date.parse(cleanMonth)
  if (!isNaN(parsed)) return parsed

  parsed = Date.parse(`1 ${cleanMonth}`)
  if (!isNaN(parsed)) return parsed

  const yearMatch = startPart.match(/^\d{4}$/)
  if (yearMatch) return new Date(parseInt(yearMatch[0], 10), 0, 1).getTime()

  return new Date(year || 2026, 5, 15).getTime()
}

export function filterAndSortFranchiseItems(
  items: FranchiseVaultItem[],
  {
    statusFilter,
    typeFilter,
    selectedEra,
    searchQuery,
    sortBy,
  }: {
    statusFilter: StatusFilter
    typeFilter: TypeFilter
    selectedEra: string
    searchQuery: string
    sortBy: ChecklistSortOption
  }
): FranchiseVaultItem[] {
  const currentYear = new Date().getFullYear()
  const list = items.filter((item) => {
    const isItemUpcoming = item.isUpcoming || item.year >= currentYear
    if (statusFilter === "watched" && !item.watched) return false
    if (statusFilter === "unwatched" && (item.watched || isItemUpcoming)) return false
    if (statusFilter === "upcoming" && !isItemUpcoming) return false
    if (typeFilter !== "all" && item.vaultType !== typeFilter) return false
    if (selectedEra !== "all" && item.era !== selectedEra) return false

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim()
      return (
        item.title.toLowerCase().includes(q) ||
        item.era.toLowerCase().includes(q) ||
        item.releaseDate.toLowerCase().includes(q) ||
        item.type.toLowerCase().includes(q)
      )
    }
    return true
  })

  if (sortBy === "year-asc" || sortBy === "year-desc") {
    const dir = sortBy === "year-asc" ? 1 : -1
    return [...list].sort((a, b) => {
      if (a.year !== b.year) return (a.year - b.year) * dir
      const tsDiff =
        parseReleaseDateTimestamp(a.releaseDate, a.year) -
        parseReleaseDateTimestamp(b.releaseDate, b.year)
      if (tsDiff !== 0) return tsDiff * dir
      return a.id.localeCompare(b.id) * dir
    })
  }
  return list
}

interface FranchiseFilterBarProps {
  searchQuery: string
  onSearchChange: (value: string) => void
  statusFilter: StatusFilter
  onStatusFilterChange: (value: StatusFilter) => void
  typeFilter: TypeFilter
  onTypeFilterChange: (value: TypeFilter) => void
  sortBy: ChecklistSortOption
  onSortByChange: (value: ChecklistSortOption) => void
  selectedEra: string
  onSelectedEraChange: (value: string) => void
  availableEras: string[]
  brandColor: string
  onResetProgress: () => void
  onOpenDiscover: () => void
  onOpenAddTitle: () => void
}

const STATUS_OPTIONS = [
  { id: "all", label: "All" },
  { id: "watched", label: "Done" },
  { id: "unwatched", label: "Not Done" },
  { id: "upcoming", label: "Upcoming" },
] as const

const TYPE_OPTIONS = [
  { id: "all", label: "All Types" },
  { id: "movie", label: "Films" },
  { id: "series", label: "Series" },
  { id: "book", label: "Books" },
] as const

const SORT_OPTIONS = [
  { id: "year-asc", label: "Year (Oldest ↑)" },
  { id: "year-desc", label: "Year (Newest ↓)" },
  { id: "catalog", label: "Checklist Order" },
] as const

export function FranchiseFilterBar({
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  typeFilter,
  onTypeFilterChange,
  sortBy,
  onSortByChange,
  selectedEra,
  onSelectedEraChange,
  availableEras,
  brandColor,
  onResetProgress,
  onOpenDiscover,
  onOpenAddTitle,
}: FranchiseFilterBarProps) {
  const [isErasOpen, setIsErasOpen] = useState(false)

  return (
    <section className="border-border bg-surface/75 space-y-3 rounded-xl border p-3.5">
      <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
        <div className="relative w-full sm:w-80">
          <SearchIcon
            sx={{ fontSize: 18 }}
            className="text-muted absolute top-1/2 left-3 -translate-y-1/2"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search titles, eras, release dates..."
            className="bg-background border-border text-foreground placeholder:text-muted focus:border-primary focus:ring-primary/25 h-9 w-full rounded-xl border pr-4 pl-9 text-xs transition-all focus:ring-2 focus:outline-none"
          />
        </div>

        <div className="flex w-full items-center justify-between gap-2 sm:w-auto">
          <div className="bg-background border-border flex items-center rounded-xl border p-1 text-xs font-semibold">
            {STATUS_OPTIONS.map((status) => (
              <button
                key={status.id}
                onClick={() => onStatusFilterChange(status.id)}
                className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs transition-all ${
                  statusFilter === status.id
                    ? "bg-primary/15 text-primary border-primary/35 border font-semibold shadow-2xs"
                    : "text-muted hover:text-foreground border border-transparent"
                }`}
              >
                {status.label}
              </button>
            ))}
          </div>

          <VaultTooltip label="Reset current checklist">
            <button
              onClick={onResetProgress}
              className="text-muted flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition-colors hover:text-rose-400"
            >
              <RestartAltIcon sx={{ fontSize: 16 }} />
              <span className="hidden md:inline">Reset</span>
            </button>
          </VaultTooltip>
        </div>
      </div>

      {/* Sort Order Selector & Add Title Action */}
      <div className="border-border flex flex-wrap items-center justify-between gap-3 border-t pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-muted flex items-center gap-1 text-xs font-medium">
            <SortIcon sx={{ fontSize: 14 }} />
            Sort:
          </span>
          <div className="bg-background border-border flex items-center rounded-xl border p-1 text-xs font-semibold">
            {SORT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSortByChange(opt.id)}
                className={`rounded-lg px-2.5 py-1 text-xs transition-all ${
                  sortBy === opt.id
                    ? "bg-primary/15 text-primary border-primary/35 border font-semibold shadow-2xs"
                    : "text-muted hover:text-foreground border border-transparent"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Type Filter */}
          <div className="bg-background border-border flex items-center rounded-xl border p-1 text-xs font-semibold">
            {TYPE_OPTIONS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onTypeFilterChange(t.id)}
                className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs transition-all ${
                  typeFilter === t.id
                    ? "bg-primary/15 text-primary border-primary/35 border font-semibold shadow-2xs"
                    : "text-muted hover:text-foreground border border-transparent"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Era Filter Toggle Button */}
          <button
            type="button"
            onClick={() => setIsErasOpen((prev) => !prev)}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all ${
              selectedEra !== "all" || isErasOpen
                ? "bg-primary/15 text-primary border-primary/35 font-semibold shadow-2xs"
                : "bg-background border-border text-muted hover:text-foreground hover:border-primary/40"
            }`}
          >
            <span className="text-xs font-semibold">Era filter</span>
            {selectedEra !== "all" && (
              <span
                className="rounded-full px-2 py-0.5 font-mono text-[10px] font-bold"
                style={{ backgroundColor: `${brandColor}26`, color: brandColor }}
              >
                {selectedEra.includes(" — ") ? selectedEra.split(" — ")[1] : selectedEra}
              </span>
            )}
            <KeyboardArrowDownIcon
              sx={{ fontSize: 16 }}
              className={`transition-transform duration-200 ${isErasOpen ? "rotate-180" : ""}`}
            />
          </button>
        </div>

        {/* Find & Add Title Buttons */}
        <div className="ml-auto flex items-center gap-2 sm:ml-0">
          <VaultTooltip label="Search for missing books, films, or series to add">
            <button
              type="button"
              onClick={onOpenDiscover}
              className="border-border bg-background hover:border-primary/40 hover:text-primary text-foreground flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-2xs transition-all active:scale-95"
            >
              <SearchIcon sx={{ fontSize: 15 }} className="text-primary" />
              <span>Find Titles</span>
            </button>
          </VaultTooltip>

          <VaultTooltip label="Add a new film, series season, book, or milestone to this checklist">
            <button
              type="button"
              onClick={onOpenAddTitle}
              className="bg-primary hover:bg-primary/90 text-primary-fg flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold shadow-2xs transition-all active:scale-95"
            >
              <AddIcon sx={{ fontSize: 15 }} />
              <span>Add Title</span>
            </button>
          </VaultTooltip>
        </div>
      </div>

      {/* Era Filter Drawer (revealed only when toggled open) */}
      {isErasOpen && (
        <div className="animate-fade-in border-border space-y-2 border-t pt-3">
          <div className="flex items-center justify-between">
            <span className="text-muted text-xs font-semibold">Filter by era</span>
            {selectedEra !== "all" && (
              <button
                type="button"
                onClick={() => onSelectedEraChange("all")}
                className="text-muted hover:text-foreground cursor-pointer text-[11px] transition-colors"
              >
                Reset to All Eras
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {availableEras.map((era) => {
              const isSelected = selectedEra === era
              const label =
                era === "all" ? "All Eras" : era.includes(" — ") ? era.split(" — ")[1] : era
              return (
                <button
                  key={era}
                  onClick={() => onSelectedEraChange(era)}
                  title={era}
                  className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium transition-all ${
                    isSelected
                      ? "font-semibold text-white shadow-xs"
                      : "bg-background border-border text-muted hover:text-foreground"
                  }`}
                  style={
                    isSelected ? { backgroundColor: brandColor, borderColor: brandColor } : {}
                  }
                >
                  {label}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </section>
  )
}
