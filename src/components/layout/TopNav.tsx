/**
 * Sticky editorial top navigation shell for all authenticated vault pages.
 * Houses primary media routes, utility links, theme toggle, a floating glass mobile bottom dock
 * (with a compact `More` popover for Franchises, Analytics, and Import), and lazy-loaded
 * triggers for CommandPalette (Ctrl+K), RandomPicker, and AddMediaModal.
 *
 * @packageDocumentation
 */
"use client"

import { useEffect, useState } from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { SignOutButton } from "@/components/auth/SignOutButton"
import { ThemeToggle } from "@/components/layout/ThemeToggle"
import { VaultTooltip } from "@/components/ui/VaultTooltip"
import type { MediaType } from "@/lib/supabase/database.types"
import AddIcon from "@mui/icons-material/Add"
import CasinoIcon from "@mui/icons-material/Casino"
import NightlightIcon from "@mui/icons-material/Nightlight"
import SearchIcon from "@mui/icons-material/Search"
import HomeIcon from "@mui/icons-material/Home"
import MovieIcon from "@mui/icons-material/Movie"
import TvIcon from "@mui/icons-material/Tv"
import MenuBookIcon from "@mui/icons-material/MenuBook"
import RestaurantMenuIcon from "@mui/icons-material/RestaurantMenu"
import CollectionsBookmarkIcon from "@mui/icons-material/CollectionsBookmark"
import MoreHorizIcon from "@mui/icons-material/MoreHoriz"
import BarChartIcon from "@mui/icons-material/BarChart"
import FileUploadIcon from "@mui/icons-material/FileUpload"

const RandomPicker = dynamic(
  () => import("@/components/media/RandomPicker").then((m) => m.RandomPicker),
  {
    ssr: false,
    loading: () => (
      <button
        type="button"
        disabled
        aria-label="Pick something to watch or read"
        className="bg-surface/70 border-border text-muted flex h-8 w-8 items-center justify-center rounded-lg border shadow-2xs sm:w-auto sm:gap-1.5 sm:px-2.5"
      >
        <CasinoIcon sx={{ fontSize: 17 }} />
        <span className="hidden text-xs font-medium xl:inline">Pick</span>
      </button>
    ),
  }
)

const AddMediaModal = dynamic(
  () => import("@/components/media/AddMediaModal").then((m) => m.AddMediaModal),
  { ssr: false }
)

const CommandPalette = dynamic(
  () => import("@/components/layout/CommandPalette").then((m) => m.CommandPalette),
  { ssr: false }
)

const PRIMARY_NAV = [
  { href: "/movies", label: "Movies" },
  { href: "/series", label: "Series" },
  { href: "/books", label: "Books" },
  { href: "/recipes", label: "Recipes" },
] as const

const SECONDARY_NAV = [
  { href: "/franchises", label: "Franchises" },
  { href: "/analytics", label: "Analytics" },
  { href: "/import", label: "Import" },
] as const

const FLOATING_DOCK_TABS = [
  { href: "/", label: "Vault", Icon: HomeIcon, exact: true },
  { href: "/movies", label: "Movies", Icon: MovieIcon, exact: false },
  { href: "/series", label: "Series", Icon: TvIcon, exact: false },
  { href: "/books", label: "Books", Icon: MenuBookIcon, exact: false },
  { href: "/recipes", label: "Recipes", Icon: RestaurantMenuIcon, exact: false },
] as const

const FLOATING_DOCK_MORE = [
  { href: "/franchises", label: "Franchises", Icon: CollectionsBookmarkIcon },
  { href: "/analytics", label: "Analytics", Icon: BarChartIcon },
  { href: "/import", label: "Import", Icon: FileUploadIcon },
] as const

/**
 * Slim sticky header navigation replacing the persistent sidebar rail.
 */
export function TopNav() {
  const pathname = usePathname()
  const [addModalOpen, setAddModalOpen] = useState(false)
  const [addInitialOptions, setAddInitialOptions] = useState<{
    query?: string
    type?: MediaType
  } | null>(null)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [moreOpenAtPath, setMoreOpenAtPath] = useState<string | null>(null)
  const moreOpen = moreOpenAtPath === pathname

  useEffect(() => {
    const handleOpenAdd = (e: Event) => {
      const detail = (e as CustomEvent<{ query?: string; type?: MediaType } | undefined>).detail
      setAddInitialOptions(detail ?? null)
      setAddModalOpen(true)
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setPaletteOpen((prev) => !prev)
      }
    }
    window.addEventListener("open-add-media", handleOpenAdd)
    window.addEventListener("keydown", handleKeyDown)
    return () => {
      window.removeEventListener("open-add-media", handleOpenAdd)
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [])

  const openCommandPalette = () => setPaletteOpen(true)

  const openAddModal = () => {
    setAddInitialOptions(null)
    setAddModalOpen(true)
  }

  const isRouteActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`)

  return (
    <>
      <header className="border-border bg-background/85 sticky top-0 z-30 border-b backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          {/* Left: Brand */}
          <Link
            href="/"
            className="group flex min-w-0 items-center gap-2 transition-opacity hover:opacity-90"
          >
            <NightlightIcon
              sx={{ fontSize: 20 }}
              className="text-primary shrink-0 transition-transform group-hover:-rotate-12"
            />
            <span className="font-display text-heading group-hover:text-primary truncate text-[15px] font-semibold tracking-tight transition-colors">
              Moonlit Violet Vault
            </span>
            <span className="font-handwriting text-accent hidden -rotate-2 text-lg leading-none select-none sm:inline">
              journal
            </span>
          </Link>

          {/* Center: Inline Primary & Utility Navigation */}
          <nav aria-label="Main navigation" className="hidden items-center gap-1 lg:flex">
            {PRIMARY_NAV.map((item) => {
              const active = isRouteActive(item.href)
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`relative flex h-14 items-center px-2.5 text-[13px] transition-colors ${active
                      ? "text-heading font-semibold"
                      : "text-muted hover:text-foreground font-medium"
                    }`}
                >
                  <span>{item.label}</span>
                  {active && (
                    <span
                      aria-hidden="true"
                      className="bg-primary absolute right-2 bottom-0 left-2 h-0.5 rounded-full"
                    />
                  )}
                </Link>
              )
            })}

            <div className="bg-border mx-2 h-4 w-px" aria-hidden="true" />

            {SECONDARY_NAV.map((item) => {
              const active = isRouteActive(item.href)
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`relative flex h-14 items-center px-2.5 text-[13px] transition-colors ${active
                      ? "text-heading font-semibold"
                      : "text-muted hover:text-foreground font-medium"
                    }`}
                >
                  <span>{item.label}</span>
                  {active && (
                    <span
                      aria-hidden="true"
                      className="bg-primary absolute right-2 bottom-0 left-2 h-0.5 rounded-full"
                    />
                  )}
                </Link>
              )
            })}
          </nav>

          {/* Right: Quick Search, Add, Theme, Sign out */}
          <div className="flex shrink-0 items-center gap-1.5">
            <VaultTooltip label="Search vault (Ctrl+K)" placement="bottom">
              <button
                type="button"
                onClick={openCommandPalette}
                aria-label="Search vault"
                className="bg-surface/70 hover:bg-surface border-border hover:border-primary/40 text-muted hover:text-foreground flex h-8 cursor-pointer items-center gap-2 rounded-lg border px-2 text-xs shadow-2xs transition-colors sm:px-2.5"
              >
                <SearchIcon sx={{ fontSize: 16 }} />
                <span className="hidden xl:inline">Search</span>
                <kbd className="bg-surface-elevated text-muted border-border hidden rounded border px-1 py-0.2 font-mono text-[10px] xl:inline">
                  Ctrl+K
                </kbd>
              </button>
            </VaultTooltip>

            <RandomPicker />

            <VaultTooltip label="Add to Vault" placement="bottom">
              <button
                type="button"
                onClick={openAddModal}
                aria-label="Add to Vault"
                className="bg-primary hover:bg-primary-hover text-primary-fg flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg shadow-2xs transition-colors"
              >
                <AddIcon sx={{ fontSize: 18 }} />
              </button>
            </VaultTooltip>

            <ThemeToggle />

            <SignOutButton />
          </div>
        </div>
      </header>

      {/* Mobile Floating Glass Bottom Dock */}
      <div className="fixed bottom-3.5 left-1/2 z-40 flex -translate-x-1/2 flex-col items-end gap-2 lg:hidden">
        {moreOpen && (
          <div className="animate-fade-in border-border/80 bg-surface/95 flex items-center gap-1 rounded-full border p-1.5 shadow-xl backdrop-blur-xl">
            {FLOATING_DOCK_MORE.map(({ href, label, Icon }) => {
              const active = isRouteActive(href)
              return (
                <Link
                  key={href}
                  href={href}
                  onClick={() => setMoreOpenAtPath(null)}
                  aria-current={active ? "page" : undefined}
                  className={`flex h-9 items-center gap-1.5 rounded-full px-3 text-xs transition-colors ${
                    active
                      ? "bg-primary/15 text-primary font-semibold"
                      : "text-muted hover:text-foreground hover:bg-surface-elevated font-medium"
                  }`}
                >
                  <Icon sx={{ fontSize: 16 }} />
                  <span>{label}</span>
                </Link>
              )
            })}
          </div>
        )}

        <nav
          aria-label="Mobile navigation"
          className="border-border/80 bg-surface/90 flex items-center gap-1 rounded-full border p-1.5 shadow-xl backdrop-blur-xl"
        >
          {FLOATING_DOCK_TABS.map(({ href, label, Icon, exact }) => {
            const active = exact ? pathname === "/" : isRouteActive(href)
            return (
              <Link
                key={href}
                href={href}
                onClick={() => setMoreOpenAtPath(null)}
                aria-label={label}
                aria-current={active ? "page" : undefined}
                className={`flex h-10 items-center justify-center gap-1.5 rounded-full transition-all ${
                  active
                    ? "bg-primary/15 text-primary px-3 font-semibold"
                    : "text-muted hover:text-foreground hover:bg-surface-elevated/80 w-9"
                }`}
              >
                <Icon sx={{ fontSize: 19 }} />
                {active && <span className="text-xs leading-none">{label}</span>}
              </Link>
            )
          })}

          <button
            type="button"
            onClick={() => setMoreOpenAtPath(moreOpen ? null : pathname)}
            aria-label="Franchises, Analytics, and Import"
            aria-expanded={moreOpen}
            className={`flex h-10 w-9 cursor-pointer items-center justify-center rounded-full transition-all ${
              moreOpen ||
              isRouteActive("/franchises") ||
              isRouteActive("/analytics") ||
              isRouteActive("/import")
                ? "bg-primary/15 text-primary"
                : "text-muted hover:text-foreground hover:bg-surface-elevated/80"
            }`}
          >
            <MoreHorizIcon sx={{ fontSize: 19 }} />
          </button>
        </nav>
      </div>

      {addModalOpen && (
        <AddMediaModal
          initialOptions={addInitialOptions}
          onClose={() => {
            setAddModalOpen(false)
            setAddInitialOptions(null)
          }}
        />
      )}
      {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} />}
    </>
  )
}
