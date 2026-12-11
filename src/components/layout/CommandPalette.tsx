/**
 * Keyboard-driven search and navigation overlay for the vault.
 * Triggered globally with Ctrl+K (or Cmd+K on Mac).
 *
 * Features:
 *  - Without a query: shows quick-navigation links to all main sections.
 *  - With a query: searches all vault items with relevance ranking, accent/punctuation
 *    normalization, and Damerau-Levenshtein typo tolerance, filterable by media type.
 *  - Keyboard navigation: Arrow Up/Down to move selection, Enter to navigate.
 *
 * @packageDocumentation
 */
"use client"

import { useState, useEffect, useRef, useMemo } from "react"
import { createPortal } from "react-dom"
import { useRouter, usePathname } from "next/navigation"
import SearchIcon from "@mui/icons-material/Search"
import MovieIcon from "@mui/icons-material/Movie"
import TvIcon from "@mui/icons-material/Tv"
import HubIcon from "@mui/icons-material/Hub"
import MenuBookIcon from "@mui/icons-material/MenuBook"
import RestaurantMenuIcon from "@mui/icons-material/RestaurantMenu"
import BarChartIcon from "@mui/icons-material/BarChart"
import HomeIcon from "@mui/icons-material/Home"
import FileUploadIcon from "@mui/icons-material/FileUpload"
import DarkModeOutlinedIcon from "@mui/icons-material/DarkModeOutlined"
import LightModeOutlinedIcon from "@mui/icons-material/LightModeOutlined"
import CloseIcon from "@mui/icons-material/Close"
import { getAllMediaAction } from "@/lib/actions/mediaActions"
import type { MediaItem, MediaType } from "@/lib/supabase/database.types"
import { TYPE_LABELS } from "@/lib/constants"
import { useTheme } from "@/lib/mui/MuiProvider"
import { VaultTooltip } from "@/components/ui/VaultTooltip"
import { Skeleton } from "@/components/ui/Skeleton"
import { scoreAndFilterVaultItems } from "@/lib/utils/vaultSearch"
import { PaletteItemAction, PaletteNavAction } from "./CommandPaletteRows"

type PaletteOption =
  | { type: "nav"; id: string; label: string; icon: React.ReactNode; path: string }
  | { type: "item"; id: string; item: MediaItem; path: string }

const NAV_PATHS = [
  "/",
  "/movies",
  "/series",
  "/franchises",
  "/books",
  "/recipes",
  "/import",
  "/analytics",
]

let cachedVaultItems: MediaItem[] | null = null

/**
 * Full-screen command palette dialog — lazily mounted on Ctrl+K or Search click.
 * Fetches all vault items once on first open and caches them for the session.
 */
export function CommandPalette({ onClose }: { onClose: () => void }) {
  const router = useRouter()
  const pathname = usePathname()
  const inputRef = useRef<HTMLInputElement>(null)
  const { theme, toggleTheme } = useTheme()

  const [query, setQuery] = useState("")
  const [activeType, setActiveType] = useState<MediaType | "all">("all")
  const [items, setItems] = useState<MediaItem[]>(() => cachedVaultItems ?? [])
  const [isLoading, setIsLoading] = useState(() => cachedVaultItems === null)
  const [selectedIndex, setSelectedIndex] = useState(() => {
    const idx = NAV_PATHS.indexOf(pathname)
    return idx !== -1 ? idx : 0
  })

  useEffect(() => {
    if (cachedVaultItems !== null) return
    let active = true
    getAllMediaAction()
      .then((data) => {
        cachedVaultItems = data
        if (active) setItems(data)
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", handleKeyDown)
    const timer = setTimeout(() => inputRef.current?.focus(), 50)
    return () => {
      window.removeEventListener("keydown", handleKeyDown)
      clearTimeout(timer)
    }
  }, [onClose])

  const filteredItems = useMemo(() => scoreAndFilterVaultItems(items, query), [items, query])

  const typeCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: filteredItems.length,
      movie: 0,
      series: 0,
      book: 0,
      recipe: 0,
    }
    for (const item of filteredItems) {
      if (counts[item.type] !== undefined) counts[item.type]++
    }
    return counts
  }, [filteredItems])

  const displayItems = useMemo(() => {
    if (activeType === "all") return filteredItems
    return filteredItems.filter((i) => i.type === activeType)
  }, [filteredItems, activeType])

  const options: PaletteOption[] = useMemo(() => {
    const navItems: Extract<PaletteOption, { type: "nav" }>[] = [
      { type: "nav", id: "nav-home", label: "Dashboard", icon: <HomeIcon fontSize="small" />, path: "/" },
      { type: "nav", id: "nav-movies", label: "Movies", icon: <MovieIcon fontSize="small" />, path: "/movies" },
      { type: "nav", id: "nav-series", label: "Series", icon: <TvIcon fontSize="small" />, path: "/series" },
      { type: "nav", id: "nav-franchises", label: "Franchises", icon: <HubIcon fontSize="small" />, path: "/franchises" },
      { type: "nav", id: "nav-books", label: "Books", icon: <MenuBookIcon fontSize="small" />, path: "/books" },
      { type: "nav", id: "nav-recipes", label: "Recipes", icon: <RestaurantMenuIcon fontSize="small" />, path: "/recipes" },
      { type: "nav", id: "nav-import", label: "Import Data", icon: <FileUploadIcon fontSize="small" />, path: "/import" },
      { type: "nav", id: "nav-analytics", label: "Analytics", icon: <BarChartIcon fontSize="small" />, path: "/analytics" },
      {
        type: "nav",
        id: "nav-theme",
        label: theme === "dark" ? "Switch to Warm Light Theme" : "Switch to Moonlit Night Theme",
        icon: theme === "dark" ? <LightModeOutlinedIcon fontSize="small" /> : <DarkModeOutlinedIcon fontSize="small" />,
        path: "#toggle-theme",
      },
    ]

    if (!query) return navItems

    const q = query.toLowerCase().trim()
    const matchingNav = navItems.filter(
      (n) =>
        n.label.toLowerCase().includes(q) ||
        (n.id === "nav-theme" &&
          ("theme".includes(q) || "mode".includes(q) || "dark".includes(q) || "light".includes(q)))
    )

    const itemOptions: PaletteOption[] = displayItems.map((item) => ({
      type: "item",
      id: item.id,
      item,
      path: `/${item.type === "series" ? "series" : item.type === "book" ? "books" : item.type === "recipe" ? "recipes" : "movies"}/${item.id}`,
    }))

    return [...matchingNav, ...itemOptions]
  }, [query, displayItems, theme])

  const handleNavigate = (path: string) => {
    onClose()
    if (path === "#toggle-theme") {
      toggleTheme()
      return
    }
    router.push(path)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setSelectedIndex((prev) => Math.min(prev + 1, Math.max(options.length - 1, 0)))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setSelectedIndex((prev) => Math.max(prev - 1, 0))
    } else if (e.key === "Enter") {
      e.preventDefault()
      const selectedOption = options[selectedIndex]
      if (selectedOption) handleNavigate(selectedOption.path)
    }
  }

  return createPortal(
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      className="animate-fade-in fixed inset-0 z-100 flex items-center justify-center bg-black/50 p-3 backdrop-blur-sm sm:p-4 dark:bg-black/75"
    >
      <div className="bg-surface border-border flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border shadow-2xl">
        {/* Header */}
        <div className="border-border bg-surface border-b p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-foreground text-base font-semibold tracking-tight sm:text-lg">
              Search Vault
            </h2>
            <div className="flex items-center gap-2">
              <VaultTooltip label="Close (Esc)" placement="left">
                <button
                  type="button"
                  onClick={onClose}
                  className="text-muted hover:text-primary hover:bg-surface-elevated cursor-pointer rounded-md p-1 text-xs transition-colors"
                  aria-label="Close"
                >
                  <CloseIcon sx={{ fontSize: 16 }} />
                </button>
              </VaultTooltip>
            </div>
          </div>

          {/* Search Input */}
          <div className="relative">
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setSelectedIndex(0)
              }}
              onKeyDown={handleKeyDown}
              placeholder="Search vault by title, author, director, tag, genre..."
              className="bg-surface border-border hover:border-border-hover text-foreground placeholder:text-muted focus:border-primary focus:ring-primary/40 w-full rounded-xl border py-2.5 pr-8 pl-9 text-sm transition-all focus:ring-2 focus:outline-none"
            />
            <SearchIcon
              className="text-muted absolute top-1/2 left-3 -translate-y-1/2"
              sx={{ fontSize: 18 }}
            />
            {query && (
              <VaultTooltip label="Clear search" placement="left">
                <button
                  type="button"
                  onClick={() => {
                    setQuery("")
                    setActiveType("all")
                    setSelectedIndex(0)
                    inputRef.current?.focus()
                  }}
                  className="text-muted hover:text-primary absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer p-1 text-xs"
                  aria-label="Clear search"
                >
                  <CloseIcon sx={{ fontSize: 15 }} />
                </button>
              </VaultTooltip>
            )}
          </div>

          {/* Category Filter Pills */}
          {query.trim() && !isLoading && filteredItems.length > 0 && (
            <div className="border-border-subtle custom-scrollbar mt-3 flex items-center gap-1.5 overflow-x-auto border-t pt-2.5">
              {(["all", "movie", "series", "book", "recipe"] as const).map((t) => {
                const count = typeCounts[t]
                if (t !== "all" && count === 0) return null
                const isActive = activeType === t
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setActiveType(t)
                      setSelectedIndex(0)
                    }}
                    className={`shrink-0 cursor-pointer rounded-md border px-2.5 py-1 font-mono text-[11px] transition-all ${
                      isActive
                        ? "bg-primary text-primary-fg border-primary font-semibold shadow-xs"
                        : "bg-surface-elevated text-primary/80 hover:text-primary border-primary/25 hover:border-primary"
                    }`}
                  >
                    {t === "all" ? "All" : TYPE_LABELS[t]} ({count})
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {/* Results Body */}
        <div className="custom-scrollbar flex-1 overflow-y-auto p-2">
          {!query && (
            <div className="text-muted px-3 py-1.5 text-xs font-semibold">Quick Navigation</div>
          )}

          {query && !isLoading && displayItems.length > 0 && (
            <div className="text-muted flex items-center justify-between px-3 py-1.5 text-xs font-semibold">
              <span>Matches</span>
              <span className="font-mono text-[11px] font-normal">
                {displayItems.length} {displayItems.length === 1 ? "item" : "items"}
              </span>
            </div>
          )}

          {isLoading && (
            <div className="flex flex-col gap-2 p-3">
              <div className="text-muted animate-pulse px-1 font-mono text-[11px]">
                Loading vault...
              </div>
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="bg-surface border-border flex items-center gap-3 rounded-lg border p-2.5"
                >
                  <Skeleton className="h-14 w-10 shrink-0 rounded-md" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-3.5 w-1/3" />
                    <Skeleton className="h-2.5 w-1/4" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {!isLoading && query && displayItems.length === 0 && (
            <div className="animate-fade-in flex flex-col items-center justify-center px-4 py-12 text-center">
              <div className="bg-surface-elevated border-border text-muted mb-3 flex h-12 w-12 items-center justify-center rounded-full border">
                <SearchIcon sx={{ fontSize: 22, opacity: 0.6 }} />
              </div>
              <p className="text-foreground mb-1 text-sm font-medium">No items found in vault</p>
              <p className="text-muted mb-4 max-w-xs text-xs">
                No vault items match &ldquo;{query}&rdquo;
                {activeType !== "all" ? ` under ${TYPE_LABELS[activeType]}` : ""}.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose()
                  window.dispatchEvent(
                    new CustomEvent("open-add-media", {
                      detail: { query, type: activeType !== "all" ? activeType : undefined },
                    })
                  )
                }}
                className="bg-primary text-primary-fg cursor-pointer rounded-lg px-3.5 py-2 text-xs font-semibold shadow-sm transition-opacity hover:opacity-90"
              >
                + Search external media to add &ldquo;{query}&rdquo;
              </button>
            </div>
          )}

          <div className="flex flex-col gap-1">
            {options.map((opt, idx) => {
              const isSelected = idx === selectedIndex
              if (opt.type === "nav") {
                return (
                  <PaletteNavAction
                    key={opt.id}
                    icon={opt.icon}
                    label={opt.label}
                    isSelected={isSelected}
                    onClick={() => handleNavigate(opt.path)}
                  />
                )
              }
              return (
                <PaletteItemAction
                  key={opt.item.id}
                  item={opt.item}
                  query={query}
                  isSelected={isSelected}
                  onClick={() => handleNavigate(opt.path)}
                />
              )
            })}
          </div>
        </div>

        {/* Footer Toolbar */}
        <div className="border-border bg-surface-elevated/40 text-muted flex items-center justify-between border-t px-4 py-2 font-mono text-[11px] select-none">
          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-1 sm:flex">
              <kbd className="bg-primary/10 text-primary border-primary/25 rounded border px-1.5 py-0.5 text-[10px]">
                ↑
              </kbd>
              <kbd className="bg-primary/10 text-primary border-primary/25 rounded border px-1.5 py-0.5 text-[10px]">
                ↓
              </kbd>
              <span className="ml-0.5 text-[10px]">navigate</span>
            </span>
            <span className="flex items-center gap-1">
              <kbd className="bg-primary/10 text-primary border-primary/25 rounded border px-1.5 py-0.5 text-[10px]">
                ↵
              </kbd>
              <span className="ml-0.5 text-[10px]">open</span>
            </span>
            <span className="flex items-center gap-1">
              <kbd className="bg-primary/10 text-primary border-primary/25 rounded border px-1.5 py-0.5 text-[10px]">
                esc
              </kbd>
              <span className="ml-0.5 text-[10px]">close</span>
            </span>
          </div>
          <div className="text-[10px]">
            {query ? `${filteredItems.length} found` : "Moonlit Violet Vault"}
          </div>
        </div>
      </div>
    </div>,
    document.body
  )
}
