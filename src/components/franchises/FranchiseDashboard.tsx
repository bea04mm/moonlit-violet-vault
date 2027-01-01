/**
 * Editorial Master Franchise Viewing Archives for the Moonlit Violet Vault.
 * Connected directly to the Vault database: movies appear in Movies (/movies) and series
 * appear in Series (/series), with Gemini AI slate assistant, live sync, and markdown export.
 *
 * @packageDocumentation
 */
"use client"

import { useState, useMemo, useTransition, useCallback } from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { FranchiseItem, parseChecklistMarkdown } from "@/data/franchises/franchiseData"
import {
  getFranchiseItemsWithVault,
  type FranchiseVaultItem,
  type FranchiseSummary,
} from "@/lib/actions/franchiseQueries"
import {
  populateFranchiseToVaultAction,
  enrichAllFranchiseItemsAction,
  toggleVaultItemWatchedAction,
  toggleFranchiseItemWatchedAction,
} from "@/lib/actions/franchiseSyncActions"
import {
  addAiProjectToVaultAction,
  syncFranchiseWithAI,
  type AiFranchiseSyncResult,
} from "@/lib/actions/franchiseAiActions"
import {
  deleteFranchiseAction,
  saveFranchiseItemAction,
  deleteFranchiseItemAction,
} from "@/lib/actions/franchiseCrudActions"
import { FranchiseItemRow, formatRuntime } from "@/components/franchises/FranchiseItemRow"
import {
  FranchiseFilterBar,
  filterAndSortFranchiseItems,
  type StatusFilter,
  type TypeFilter,
} from "@/components/franchises/FranchiseFilterBar"
import { toast } from "sonner"
import CalendarMonthIcon from "@mui/icons-material/CalendarMonth"
import SyncIcon from "@mui/icons-material/Sync"
import MovieIcon from "@mui/icons-material/Movie"
import CloudUploadIcon from "@mui/icons-material/CloudUpload"
import DownloadIcon from "@mui/icons-material/Download"
import DeleteIcon from "@mui/icons-material/Delete"
import EditIcon from "@mui/icons-material/Edit"
import ArrowBackIcon from "@mui/icons-material/ArrowBack"
import { PageHeader } from "@/components/layout/PageHeader"
import { splitFranchiseTitle, resolveFranchiseMediaType } from "@/lib/utils/franchiseTitle"
import { ConfirmDialog } from "@/components/ui/ConfirmDialog"
import { VaultTooltip } from "@/components/ui/VaultTooltip"
import { usePersistedSort } from "@/lib/hooks/usePersistedSort"

const AddFranchiseModal = dynamic(
  () => import("@/components/franchises/AddFranchiseModal").then((m) => m.AddFranchiseModal),
  { ssr: false }
)
const FranchiseItemEditorModal = dynamic(
  () =>
    import("@/components/franchises/FranchiseItemEditorModal").then(
      (m) => m.FranchiseItemEditorModal
    ),
  { ssr: false }
)
const DiscoverFranchiseTitlesModal = dynamic(
  () =>
    import("@/components/franchises/DiscoverFranchiseTitlesModal").then(
      (m) => m.DiscoverFranchiseTitlesModal
    ),
  { ssr: false }
)
const TmdbLinkerModal = dynamic(
  () => import("@/components/franchises/TmdbLinkerModal").then((m) => m.TmdbLinkerModal),
  { ssr: false }
)
const SlateSyncModal = dynamic(
  () => import("@/components/franchises/FranchiseSyncModals").then((m) => m.SlateSyncModal),
  { ssr: false }
)
const MarkdownExportModal = dynamic(
  () => import("@/components/franchises/FranchiseSyncModals").then((m) => m.MarkdownExportModal),
  { ssr: false }
)

const CHECKLIST_SORT_OPTIONS = ["year-asc", "year-desc", "catalog"] as const

interface FranchiseDashboardProps {
  /** Optional pre-loaded list of franchise summaries */
  initialFranchises?: FranchiseSummary[]
  /** Initial checklist items mapped by franchise ID */
  initialData: Record<string, FranchiseVaultItem[]>
  /** Pre-calculated vault possession counts mapped by franchise ID */
  initialInVaultCounts: Record<string, number>
  /** Initial selected universe identifier */
  initialUniverse?: string
}

export function FranchiseDashboard({
  initialFranchises,
  initialData,
  initialInVaultCounts,
  initialUniverse,
}: FranchiseDashboardProps) {
  const router = useRouter()
  const [franchises, setFranchises] = useState<FranchiseSummary[]>(() => {
    if (!initialFranchises?.length) return []
    const map = new Map<string, FranchiseSummary>()
    initialFranchises.forEach((f) => map.set(f.id, f))
    return Array.from(map.values())
  })
  const universe = initialUniverse || franchises[0]?.id || ""
  const [items, setItems] = useState<Record<string, FranchiseVaultItem[]>>(initialData)
  const [inVaultCounts, setInVaultCounts] = useState<Record<string, number>>(initialInVaultCounts)
  const [searchQuery, setSearchQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all")
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all")
  const [selectedEra, setSelectedEra] = useState<string>("all")
  const [sortBy, setSortBy] = usePersistedSort(
    "vault-sort-franchise-checklist",
    "year-asc",
    CHECKLIST_SORT_OPTIONS
  )
  const [linkingItem, setLinkingItem] = useState<FranchiseVaultItem | null>(null)
  const [isAddTitleOpen, setIsAddTitleOpen] = useState(false)
  const [isDiscoverOpen, setIsDiscoverOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<FranchiseVaultItem | null>(null)
  const [isEditFranchiseOpen, setIsEditFranchiseOpen] = useState(false)
  const [isExportOpen, setIsExportOpen] = useState(false)
  const [isAiModalOpen, setIsAiModalOpen] = useState(false)
  const [aiResult, setAiResult] = useState<AiFranchiseSyncResult | null>(null)
  const [isPending, startTransition] = useTransition()
  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string
    description: string
    confirmLabel: string
    tone?: "danger" | "default"
    onConfirm: () => void
  } | null>(null)

  const currentFranchise = useMemo(
    () =>
      franchises.find((f) => f.id === universe) ||
      franchises[0] || {
        id: universe,
        name: universe,
        shortName: universe,
        tagline: "",
        accentColor: "#8B6CE8",
      },
    [franchises, universe]
  )
  const [franchiseBrand, franchiseSubtitle] = splitFranchiseTitle(
    currentFranchise.name,
    currentFranchise.shortName
  )
  const currentList = useMemo(() => items[universe] || [], [items, universe])
  const currentInVaultCount = inVaultCounts[universe] || 0
  const brandColor = currentFranchise?.accentColor || "#8B6CE8"

  const refreshUniverse = useCallback(async () => {
    const refreshed = await getFranchiseItemsWithVault(universe)
    setItems((prev) => ({ ...prev, [universe]: refreshed.items }))
    setInVaultCounts((prev) => ({ ...prev, [universe]: refreshed.inVaultCount }))
  }, [universe])

  const handleDeleteFranchise = (id: string) => {
    setPendingConfirm({
      title: `Delete "${currentFranchise.shortName}"?`,
      description: "This removes the franchise and its checklist items from my vault.",
      confirmLabel: "Delete franchise",
      tone: "danger",
      onConfirm: () => {
        startTransition(async () => {
          const res = await deleteFranchiseAction(id)
          setPendingConfirm(null)
          if (res.success) {
            toast.success(res.message)
            router.push("/franchises")
            router.refresh()
          } else {
            toast.error(res.message)
          }
        })
      },
    })
  }

  const handleSaveTitle = async (saved: Partial<FranchiseItem>) => {
    const res = await saveFranchiseItemAction({
      universe,
      item: {
        id: saved.id,
        title: saved.title || "Untitled",
        releaseDate: saved.releaseDate || "2026",
        year: saved.year || 2026,
        type: saved.type || "Film",
        era: saved.era || "Mainline Canon",
        runtime: saved.runtime || 120,
        watched: saved.watched ?? false,
      },
    })

    if (res.success && res.savedItem) {
      toast.success(res.message)
      await refreshUniverse()
    } else {
      toast.error(res.message || "Failed to save title.")
    }
  }

  const handleDeleteTitle = useCallback(
    (item: FranchiseVaultItem) => {
      setPendingConfirm({
        title: `Remove "${item.title}"?`,
        description: "This removes the title from the current franchise checklist.",
        confirmLabel: "Remove title",
        tone: "danger",
        onConfirm: () => {
          startTransition(async () => {
            const res = await deleteFranchiseItemAction({ universe, itemId: item.id })
            setPendingConfirm(null)
            if (res.success) {
              toast.success(res.message)
              await refreshUniverse()
            } else {
              toast.error(res.message || "Failed to delete title.")
            }
          })
        },
      })
    },
    [universe, refreshUniverse]
  )

  const handlePopulateToVault = () => {
    startTransition(async () => {
      const res = await populateFranchiseToVaultAction(universe)
      if (res.success) {
        toast.success(res.message)
        await refreshUniverse()
      } else {
        toast.error(res.message)
      }
    })
  }

  const handleEnrichTmdb = () => {
    startTransition(async () => {
      const res = await enrichAllFranchiseItemsAction(universe)
      if (res.success) {
        toast.success(res.message)
        await refreshUniverse()
      } else {
        toast.error(res.message)
      }
    })
  }

  const toggleItemWatched = useCallback(
    (item: FranchiseVaultItem) => {
      const newWatched = !item.watched
      setItems((prev) => ({
        ...prev,
        [universe]: prev[universe].map((i) =>
          i.id === item.id ? { ...i, watched: newWatched } : i
        ),
      }))

      startTransition(async () => {
        const res =
          item.inVault && item.vaultId
            ? await toggleVaultItemWatchedAction(
                item.vaultId,
                newWatched,
                item.vaultType,
                item.seasonNumber
              )
            : await toggleFranchiseItemWatchedAction(universe, item.id, newWatched)

        if (!res.success) {
          toast.error("Failed to update watched status")
          setItems((prev) => ({
            ...prev,
            [universe]: prev[universe].map((i) =>
              i.id === item.id ? { ...i, watched: item.watched } : i
            ),
          }))
        }
      })
    },
    [universe]
  )

  const handleResetProgress = () => {
    setPendingConfirm({
      title: `Reset ${universe.toUpperCase()} progress?`,
      description: `All ${universe.toUpperCase()} titles in this checklist will be marked unwatched.`,
      confirmLabel: "Reset progress",
      tone: "danger",
      onConfirm: () => {
        setItems((prev) => ({
          ...prev,
          [universe]: prev[universe].map((i) => ({ ...i, watched: false })),
        }))
        setPendingConfirm(null)
        toast.success(`Reset ${universe.toUpperCase()} progress`)
      },
    })
  }

  const handleRunAiSync = () => {
    setIsAiModalOpen(true)
    startTransition(async () => {
      const result = await syncFranchiseWithAI(
        universe,
        currentList.map((i) => i.title)
      )
      setAiResult(result)
    })
  }

  const handleApplyAiAdditions = () => {
    if (!aiResult?.newItems?.length) return
    startTransition(async () => {
      let addedToVault = 0
      for (const newItem of aiResult.newItems) {
        const res = await addAiProjectToVaultAction({
          title: newItem.title,
          releaseDate: newItem.releaseDate,
          year: newItem.year,
          type: newItem.type,
          era: newItem.era,
          runtime: newItem.runtime || 120,
          universe,
        })
        if (res.success) addedToVault++
      }

      await refreshUniverse()
      toast.success(
        `Added ${addedToVault} new projects directly to the Vault (Movies in /movies, Series in /series)!`
      )
      setIsAiModalOpen(false)
    })
  }

  const handleApplyAiDateUpdates = () => {
    if (!aiResult?.dateUpdates?.length) return
    setItems((prev) => {
      const updatesMap = new Map(aiResult.dateUpdates.map((u) => [u.title.toLowerCase().trim(), u]))
      let count = 0
      const updated = prev[universe].map((item) => {
        const match = updatesMap.get(item.title.toLowerCase().trim())
        if (!match) return item
        count++
        return {
          ...item,
          releaseDate: match.newReleaseDate,
          year: match.newYear,
          isUpcoming: match.newYear >= 2026,
        }
      })

      toast.success(`Updated release dates for ${count} titles!`)
      setIsAiModalOpen(false)
      return { ...prev, [universe]: updated }
    })
  }

  const handleApplyCustomMarkdown = (markdown: string) => {
    if (!markdown.trim()) return
    const parsed = parseChecklistMarkdown(markdown, universe)
    if (parsed.length === 0) {
      toast.error("Could not find any checklist items in the provided Markdown.")
      return
    }

    setItems((prev) => ({
      ...prev,
      [universe]: parsed.map((p) => ({
        ...p,
        inVault: false,
        vaultType: resolveFranchiseMediaType(p.type),
      })),
    }))
    toast.success(`Loaded ${parsed.length} titles from custom Markdown checklist!`)
    setIsAiModalOpen(false)
  }

  const stats = useMemo(() => {
    const total = currentList.length
    const watchedItems = currentList.filter((i) => i.watched)
    const watchedCount = watchedItems.length
    const remaining = total - watchedCount
    const totalMinutes = watchedItems.reduce((acc, curr) => acc + (curr.runtime || 0), 0)
    const percent = total > 0 ? Math.round((watchedCount / total) * 100) : 0
    return { total, watchedCount, remaining, totalMinutes, percent }
  }, [currentList])

  const availableEras = useMemo(
    () => ["all", ...Array.from(new Set(currentList.map((i) => i.era)))],
    [currentList]
  )

  const filteredItems = useMemo(
    () =>
      filterAndSortFranchiseItems(currentList, {
        statusFilter,
        typeFilter,
        selectedEra,
        searchQuery,
        sortBy,
      }),
    [currentList, statusFilter, typeFilter, selectedEra, searchQuery, sortBy]
  )

  const allConnected = currentInVaultCount === currentList.length

  return (
    <div className="space-y-6 pb-16">
      {/* Back to Franchises Navigation */}
      <div className="flex items-center justify-between">
        <Link
          href="/franchises"
          className="text-muted hover:text-foreground group border-border bg-surface/70 hover:bg-surface inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-2xs transition-colors"
        >
          <ArrowBackIcon
            sx={{ fontSize: 16 }}
            className="transition-transform group-hover:-translate-x-0.5"
          />
          <span>All Franchises</span>
        </Link>

        <div className="flex items-center gap-2">
          <VaultTooltip label={`Edit ${currentFranchise.shortName} details`} placement="bottom">
            <button
              type="button"
              onClick={() => setIsEditFranchiseOpen(true)}
              className="text-muted border-border/70 hover:text-foreground hover:bg-surface inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-xs transition-colors"
            >
              <EditIcon sx={{ fontSize: 15 }} />
              <span>Edit Franchise</span>
            </button>
          </VaultTooltip>

          <VaultTooltip label={`Delete ${currentFranchise.shortName} franchise`} placement="bottom">
            <button
              type="button"
              onClick={() => handleDeleteFranchise(currentFranchise.id)}
              disabled={isPending}
              className="text-muted border-border/70 inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-xs transition-colors hover:border-red-500/30 hover:text-red-400 disabled:opacity-50"
            >
              <DeleteIcon sx={{ fontSize: 15 }} />
              <span>Delete Franchise</span>
            </button>
          </VaultTooltip>
        </div>
      </div>

      {/* Standardized Header Section */}
      <PageHeader
        title={franchiseBrand}
        accent={franchiseSubtitle || undefined}
        description={
          currentFranchise.tagline ||
          `Chronological viewing checklist for ${currentFranchise.name}.`
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            <VaultTooltip
              label="Enrich films & series via TMDB and books via Google Books / OpenLibrary"
              enabled={!isPending}
              placement="bottom"
            >
              <button
                onClick={handleEnrichTmdb}
                disabled={isPending}
                className="border-border bg-surface-elevated/70 text-foreground hover:border-primary/40 hover:bg-surface-elevated flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-2xs transition-all active:scale-95 disabled:opacity-50"
              >
                <SyncIcon
                  sx={{ fontSize: 15 }}
                  className={isPending ? "text-primary animate-spin" : "text-primary/75"}
                />
                <span>{isPending ? "Enriching..." : "Enrich Metadata"}</span>
              </button>
            </VaultTooltip>

            {!allConnected && (
              <button
                onClick={handlePopulateToVault}
                disabled={isPending}
                className="bg-primary hover:bg-primary/90 text-primary-fg flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold shadow-xs transition-all active:scale-95 disabled:opacity-50"
              >
                <CloudUploadIcon sx={{ fontSize: 15 }} />
                <span>{isPending ? "Connecting..." : "Populate to Vault"}</span>
              </button>
            )}

            <VaultTooltip
              label="Check for new releases and upcoming dates"
              enabled={!isPending}
              placement="bottom"
            >
              <button
                onClick={handleRunAiSync}
                disabled={isPending}
                className="border-border bg-surface-elevated/70 text-foreground hover:border-primary/40 hover:bg-surface-elevated flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-2xs transition-all active:scale-95 disabled:opacity-50"
              >
                <CalendarMonthIcon sx={{ fontSize: 15 }} className="text-primary" />
                <span>Update Slate</span>
              </button>
            </VaultTooltip>

            <VaultTooltip
              label="Export checklist to Markdown for Obsidian / VS Code"
              placement="bottom"
            >
              <button
                onClick={() => setIsExportOpen(true)}
                className="border-border text-muted hover:text-foreground hover:bg-surface-elevated flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors"
              >
                <DownloadIcon sx={{ fontSize: 15 }} />
                <span>Export MD</span>
              </button>
            </VaultTooltip>
          </div>
        }
      />

      {/* Unified Franchise Progress Bar */}
      <section className="border-border bg-surface rounded-xl border p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-2.5">
            <span className="font-display text-heading text-2xl font-bold sm:text-3xl">
              {stats.percent}%
            </span>
            <span className="font-handwriting text-accent text-xl leading-none select-none">
              {currentList.some((i) => i.vaultType === "book")
                ? "completed so far"
                : "watched so far"}
            </span>
            <span className="text-muted text-xs">
              ({stats.watchedCount} of {stats.total}
              {stats.remaining > 0 ? ` · ${stats.remaining} left` : ""})
            </span>
          </div>
          <div className="text-muted flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            <span>
              <strong className="text-heading font-mono font-semibold">
                {currentInVaultCount}
              </strong>{" "}
              in vault
            </span>
            <span>
              <strong className="text-heading font-mono font-semibold">
                {formatRuntime(stats.totalMinutes)}
              </strong>{" "}
              logged
            </span>
          </div>
        </div>
        <div className="bg-surface-elevated border-border-subtle mt-3 h-1.5 w-full overflow-hidden rounded-full border">
          <div
            className="bg-primary h-full rounded-full transition-all duration-500"
            style={{ width: `${stats.percent}%` }}
          />
        </div>
      </section>

      {/* Controls & Filter Bar */}
      <FranchiseFilterBar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        typeFilter={typeFilter}
        onTypeFilterChange={setTypeFilter}
        sortBy={sortBy}
        onSortByChange={setSortBy}
        selectedEra={selectedEra}
        onSelectedEraChange={setSelectedEra}
        availableEras={availableEras}
        brandColor={brandColor}
        onResetProgress={handleResetProgress}
        onOpenDiscover={() => setIsDiscoverOpen(true)}
        onOpenAddTitle={() => {
          setEditingItem(null)
          setIsAddTitleOpen(true)
        }}
      />

      {/* Continuous Flat Checklist View */}
      <section className="border-border bg-surface overflow-hidden rounded-2xl border shadow-2xs">
        <div className="border-border bg-background/70 text-muted flex items-center justify-between border-b px-4 py-3 text-xs font-medium sm:px-5">
          <div className="flex min-w-0 flex-1 items-center gap-3.5 pr-3">
            <span className="w-6 shrink-0 text-center">#</span>
            <span>Title & Details</span>
          </div>
          <div className="flex shrink-0 items-center gap-2.5 sm:gap-4">
            <span className="w-14 text-center sm:w-28">Match</span>
            <span className="hidden sm:block sm:w-16 sm:text-right">Length</span>
            <span className="w-10 text-center">Done</span>
            <span className="w-14 text-right">Actions</span>
          </div>
        </div>

        <div className="divide-border divide-y">
          {filteredItems.map((item, idx) => (
            <FranchiseItemRow
              key={item.id}
              item={item}
              index={idx}
              onLink={setLinkingItem}
              onToggleWatched={toggleItemWatched}
              onEdit={setEditingItem}
              onDelete={handleDeleteTitle}
            />
          ))}
        </div>

        {filteredItems.length === 0 && (
          <div className="py-16 text-center">
            <MovieIcon sx={{ fontSize: 36 }} className="text-muted/40 mx-auto mb-2" />
            <p className="font-display text-foreground text-sm font-semibold">
              No matching titles found
            </p>
            <p className="text-muted mt-1 text-xs">
              Try adjusting the search query or status filter pills.
            </p>
          </div>
        )}
      </section>

      {/* Slate Sync Modal */}
      {isAiModalOpen && (
        <SlateSyncModal
          universe={universe}
          isPending={isPending}
          aiResult={aiResult}
          onClose={() => setIsAiModalOpen(false)}
          onApplyAiAdditions={handleApplyAiAdditions}
          onApplyAiDateUpdates={handleApplyAiDateUpdates}
          onApplyCustomMarkdown={handleApplyCustomMarkdown}
        />
      )}

      {/* Markdown Export Modal */}
      {isExportOpen && (
        <MarkdownExportModal
          franchiseName={currentFranchise.name}
          universe={universe}
          items={currentList}
          stats={stats}
          onClose={() => setIsExportOpen(false)}
        />
      )}

      {/* TMDB Linker Modal */}
      {linkingItem && (
        <TmdbLinkerModal
          item={linkingItem}
          universe={universe}
          onClose={() => setLinkingItem(null)}
          onSuccess={(updated) => {
            setItems((prev) => ({
              ...prev,
              [universe]: prev[universe].map((i) =>
                i.id === linkingItem.id ? { ...i, ...updated } : i
              ),
            }))
            if (updated.inVault && !linkingItem.inVault) {
              setInVaultCounts((prev) => ({
                ...prev,
                [universe]: (prev[universe] || 0) + 1,
              }))
            }
          }}
        />
      )}

      {/* Discover & Pick Missing Titles Modal */}
      {isDiscoverOpen && (
        <DiscoverFranchiseTitlesModal
          isOpen
          universe={universe}
          franchiseName={currentFranchise.name}
          existingTitles={currentList.map((i) => i.title)}
          accentColor={brandColor}
          onClose={() => setIsDiscoverOpen(false)}
          onAdded={refreshUniverse}
        />
      )}

      {/* Add / Edit Individual Title Modal */}
      {(isAddTitleOpen || Boolean(editingItem)) && (
        <FranchiseItemEditorModal
          isOpen
          onClose={() => {
            setIsAddTitleOpen(false)
            setEditingItem(null)
          }}
          onSave={handleSaveTitle}
          existingItem={editingItem}
          availableEras={availableEras}
          accentColor={brandColor}
        />
      )}

      {/* Edit Franchise Modal */}
      {isEditFranchiseOpen && (
        <AddFranchiseModal
          key={currentFranchise.id}
          isOpen
          editingFranchise={currentFranchise}
          onClose={() => setIsEditFranchiseOpen(false)}
          onSuccess={(updated) => {
            setFranchises((prev) =>
              prev.map((f) => (f.id === updated.id ? { ...f, ...updated } : f))
            )
            router.refresh()
          }}
        />
      )}

      <ConfirmDialog
        isOpen={Boolean(pendingConfirm)}
        title={pendingConfirm?.title ?? ""}
        description={pendingConfirm?.description ?? ""}
        confirmLabel={pendingConfirm?.confirmLabel}
        tone={pendingConfirm?.tone ?? "danger"}
        isLoading={isPending}
        onCancel={() => {
          if (!isPending) setPendingConfirm(null)
        }}
        onConfirm={() => pendingConfirm?.onConfirm()}
      />
    </div>
  )
}
