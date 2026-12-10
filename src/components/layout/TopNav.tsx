/**
 * Sticky editorial top navigation shell for all authenticated vault pages.
 * Houses primary media routes, utility links, theme toggle, a responsive mobile drawer,
 * and lazy-loaded triggers for CommandPalette (Ctrl+K), RandomPicker, and AddMediaModal.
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
import MenuIcon from "@mui/icons-material/Menu"
import CloseIcon from "@mui/icons-material/Close"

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
  { href: "/franchises", label: "Franchises" },
  { href: "/books", label: "Books" },
  { href: "/recipes", label: "Recipes" },
] as const

const SECONDARY_NAV = [
  { href: "/analytics", label: "Analytics" },
  { href: "/import", label: "Import" },
] as const

/**
 * Slim sticky header navigation replacing the persistent sidebar rail.
 */
export function TopNav() {
  const pathname = usePathname()
  const [openAtPath, setOpenAtPath] = useState<string | null>(null)
  const [addModalOpen, setAddModalOpen] = useState(false)
  const [addInitialOptions, setAddInitialOptions] = useState<{
    query?: string
    type?: MediaType
  } | null>(null)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const mobileOpen = openAtPath === pathname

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

  useEffect(() => {
    if (!mobileOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenAtPath(null)
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [mobileOpen])

  const closeMobile = () => setOpenAtPath(null)

  const openCommandPalette = () => {
    closeMobile()
    setPaletteOpen(true)
  }

  const openAddModal = () => {
    closeMobile()
    setAddInitialOptions(null)
    setAddModalOpen(true)
  }

  const isRouteActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`)

  return (
    <>
      <header className="border-border bg-background/85 sticky top-0 z-30 border-b backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          {/* Left: Mobile Trigger + Brand */}
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setOpenAtPath(mobileOpen ? null : pathname)}
              aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileOpen}
              aria-controls="vault-mobile-nav"
              className="bg-surface/70 hover:bg-surface border-border hover:border-primary/40 text-muted hover:text-foreground flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border shadow-2xs transition-colors lg:hidden"
            >
              {mobileOpen ? <CloseIcon sx={{ fontSize: 18 }} /> : <MenuIcon sx={{ fontSize: 18 }} />}
            </button>

            <Link
              href="/"
              onClick={closeMobile}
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
          </div>

          {/* Center: Inline Primary & Utility Navigation */}
          <nav aria-label="Main navigation" className="hidden items-center gap-1 lg:flex">
            {PRIMARY_NAV.map((item) => {
              const active = isRouteActive(item.href)
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`relative flex h-14 items-center px-2.5 text-[13px] transition-colors ${
                    active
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
                  className={`relative flex h-14 items-center px-2.5 text-[13px] transition-colors ${
                    active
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

            <div className="hidden lg:block">
              <SignOutButton />
            </div>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div
            id="vault-mobile-nav"
            className="border-border bg-surface/95 space-y-3 border-t px-4 py-3 backdrop-blur-md lg:hidden"
          >
            <nav aria-label="Mobile navigation" className="grid grid-cols-2 gap-1.5">
              {[...PRIMARY_NAV, ...SECONDARY_NAV].map((item) => {
                const active = isRouteActive(item.href)
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={closeMobile}
                    aria-current={active ? "page" : undefined}
                    className={`rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                      active
                        ? "bg-primary/12 text-primary font-semibold"
                        : "text-muted hover:bg-surface-elevated hover:text-foreground"
                    }`}
                  >
                    {item.label}
                  </Link>
                )
              })}
            </nav>

            <div className="border-border-subtle flex items-center justify-between gap-2 border-t pt-2.5">
              <div className="flex-1">
                <ThemeToggle variant="row" />
              </div>
              <div className="flex-1">
                <SignOutButton variant="row" />
              </div>
            </div>
          </div>
        )}
      </header>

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
