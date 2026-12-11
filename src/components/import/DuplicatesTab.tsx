/**
 * Lazy-loaded duplicate finder and cleanup tab that groups duplicate Vault records
 * and lets the user pick which copy to keep while deleting extras.
 *
 * @packageDocumentation
 */
"use client"

import { useState } from "react"
import {
  findDuplicateGroupsAction,
  deleteDuplicateIdsAction,
  type DuplicateGroup,
} from "@/lib/actions/importActions"
import { toast } from "sonner"
import DeleteSweepIcon from "@mui/icons-material/DeleteSweep"

export default function DuplicatesTab() {
  const [duplicateGroups, setDuplicateGroups] = useState<DuplicateGroup[]>([])
  const [keepByGroup, setKeepByGroup] = useState<Record<string, string>>({})
  const [isScanningDupes, setIsScanningDupes] = useState(false)
  const [isDeletingDupes, setIsDeletingDupes] = useState(false)
  const [hasScannedDupes, setHasScannedDupes] = useState(false)

  const scanDuplicates = async () => {
    setIsScanningDupes(true)
    setHasScannedDupes(false)
    try {
      const res = await findDuplicateGroupsAction()
      if (!res.success) {
        toast.error(res.error || "Failed to scan duplicates")
        return
      }
      setDuplicateGroups(res.groups)
      const initialKeep: Record<string, string> = {}
      for (const g of res.groups) {
        initialKeep[g.key] = g.items[0].id
      }
      setKeepByGroup(initialKeep)
      setHasScannedDupes(true)
    } finally {
      setIsScanningDupes(false)
    }
  }

  const removeUnselectedDuplicates = async () => {
    const idsToDelete = duplicateGroups.flatMap((g) => {
      const keepId = keepByGroup[g.key] ?? g.items[0].id
      return g.items.filter((i) => i.id !== keepId).map((i) => i.id)
    })
    if (idsToDelete.length === 0) return

    setIsDeletingDupes(true)
    try {
      const res = await deleteDuplicateIdsAction(idsToDelete)
      if (res.success) {
        toast.success(`Removed ${res.deleted} duplicate items!`)
        setDuplicateGroups([])
        setKeepByGroup({})
      } else {
        toast.error(res.error || "Failed to delete duplicates")
      }
    } finally {
      setIsDeletingDupes(false)
    }
  }

  return (
    <div className="bg-surface border-border rounded-xl border p-6 sm:p-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="text-primary bg-primary/10 border-primary/20 flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border">
            <DeleteSweepIcon sx={{ fontSize: 24 }} />
          </div>
          <div>
            <h2 className="text-foreground text-base font-semibold">Clean Up Duplicates</h2>
            <span className="font-handwriting text-accent text-lg leading-none select-none">
              keep the right copy
            </span>
            <p className="text-muted mt-1 text-xs">
              Scan your entire vault for duplicate entries, choose which copy to keep for each
              title, and remove the extras.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={isScanningDupes || isDeletingDupes}
          onClick={() => void scanDuplicates()}
          className="bg-primary hover:bg-primary-hover text-primary-fg border-primary/30 inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold transition-all active:scale-95 disabled:opacity-60"
        >
          <DeleteSweepIcon sx={{ fontSize: 16 }} />
          <span>{isScanningDupes ? "Scanning..." : "Scan for Duplicates"}</span>
        </button>
      </div>

      {hasScannedDupes && duplicateGroups.length === 0 && (
        <p className="text-muted mt-4 text-xs">No duplicates found in your vault!</p>
      )}

      {duplicateGroups.length > 0 && (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <p className="text-foreground font-semibold">
              Found {duplicateGroups.length} duplicate{" "}
              {duplicateGroups.length === 1 ? "group" : "groups"} (the best copy is pre-selected
              to keep)
            </p>
            <button
              type="button"
              disabled={isDeletingDupes}
              onClick={() => void removeUnselectedDuplicates()}
              className="cursor-pointer rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-500 disabled:opacity-60"
            >
              {isDeletingDupes
                ? "Removing..."
                : `Keep Selected & Delete ${duplicateGroups.reduce((acc, g) => acc + g.items.length - 1, 0)} Extras`}
            </button>
          </div>

          <div className="max-h-96 space-y-2.5 overflow-y-auto pr-1">
            {duplicateGroups.map((g) => {
              const keepId = keepByGroup[g.key] ?? g.items[0].id
              return (
                <div
                  key={g.key}
                  className="bg-surface-elevated border-border rounded-xl border p-3 text-xs"
                >
                  <p className="text-foreground mb-2 font-semibold">
                    {g.title} {g.year ? `(${g.year})` : ""}{" "}
                    <span className="text-muted font-mono text-[10px] uppercase">· {g.type}</span>
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {g.items.map((copy) => {
                      const isKeep = keepId === copy.id
                      return (
                        <label
                          key={copy.id}
                          className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border p-2.5 transition-colors ${
                            isKeep
                              ? "border-primary bg-primary/10"
                              : "border-border bg-surface hover:border-primary/40"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <input
                              type="radio"
                              name={`keep-${g.key}`}
                              checked={isKeep}
                              onChange={() =>
                                setKeepByGroup((prev) => ({ ...prev, [g.key]: copy.id }))
                              }
                              className="accent-primary shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-foreground truncate font-medium">
                                {copy.status.replace(/_/g, " ")}
                                {copy.type === "series" ? ` · ${copy.episodes_seen} ep` : ""}
                                {copy.user_rating ? ` · ★${copy.user_rating}` : ""}
                                {copy.is_favorite ? " · ♥" : ""}
                              </p>
                              <p className="text-muted text-[10px]">
                                Added {new Date(copy.date_added).toLocaleDateString()}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              isKeep
                                ? "bg-primary text-primary-fg"
                                : "text-rose-500 dark:text-rose-400"
                            }`}
                          >
                            {isKeep ? "Keep" : "Delete"}
                          </span>
                        </label>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
