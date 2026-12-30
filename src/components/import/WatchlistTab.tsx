/**
 * Lazy-loaded bulk watchlist import tab supporting JustWatch exports, CSV, JSON,
 * and plain-text lists with TMDB preview, episode detection, and selective import.
 *
 * @packageDocumentation
 */
"use client"

import { useState, useEffect } from "react"
import Image from "next/image"
import {
  importWatchlistBatch,
  previewWatchlistBatch,
  type WatchlistImportItem,
} from "@/lib/actions/importActions"
import { toast } from "sonner"
import FileUploadIcon from "@mui/icons-material/FileUpload"
import LiveTvIcon from "@mui/icons-material/LiveTv"
import ContentCopyIcon from "@mui/icons-material/ContentCopy"
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown"
import { FormControl, Select, MenuItem } from "@mui/material"
import {
  JUSTWATCH_SNIPPET,
  parseWatchlistInput,
  type WatchlistPreviewRow,
  type WatchlistStatus,
  type WatchlistSummary,
  type WatchlistType,
} from "./watchlistParser"

export default function WatchlistTab() {
  const [watchlistText, setWatchlistText] = useState("")
  const [watchlistStatus, setWatchlistStatus] = useState<WatchlistStatus>("want_to_watch")
  const [watchlistType, setWatchlistType] = useState<WatchlistType>("auto")
  const [watchlistProgress, setWatchlistProgress] = useState(0)
  const [isImportingWatchlist, setIsImportingWatchlist] = useState(false)
  const [isPreviewingWatchlist, setIsPreviewingWatchlist] = useState(false)
  const [previewItems, setPreviewItems] = useState<WatchlistPreviewRow[]>([])
  const [previewFailed, setPreviewFailed] = useState<string[]>([])
  const [watchlistSummary, setWatchlistSummary] = useState<WatchlistSummary | null>(null)

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isImportingWatchlist) {
        e.preventDefault()
        e.returnValue = ""
      }
    }

    window.addEventListener("beforeunload", handleBeforeUnload)
    return () => window.removeEventListener("beforeunload", handleBeforeUnload)
  }, [isImportingWatchlist])

  const runWatchlistBatch = async (items: WatchlistImportItem[]) => {
    if (items.length === 0) {
      toast.error("No titles selected.")
      return
    }

    setIsImportingWatchlist(true)
    setWatchlistProgress(0)
    setWatchlistSummary(null)
    toast.info(`Importing ${items.length} titles from TMDB...`)

    const BATCH_SIZE = 10
    const summary: WatchlistSummary = {
      inserted: 0,
      updated: 0,
      skipped: 0,
      skippedDetails: [],
      failed: [],
    }

    for (let i = 0; i < items.length; i += BATCH_SIZE) {
      const batch = items.slice(i, i + BATCH_SIZE)
      const res = await importWatchlistBatch(batch)
      if (res.success) {
        summary.inserted += res.inserted ?? 0
        summary.updated += res.updated ?? 0
        summary.skipped += res.skipped ?? 0
        if (res.skippedDetails?.length && summary.skippedDetails.length < 15) {
          summary.skippedDetails.push(...res.skippedDetails)
        }
        if (res.failed?.length) summary.failed.push(...res.failed)
      } else {
        toast.error(res.error || "Batch import failed")
      }
      setWatchlistProgress(Math.round(((i + batch.length) / items.length) * 100))
    }

    setWatchlistSummary(summary)
    setPreviewItems([])
    setIsImportingWatchlist(false)
    toast.success(
      `Done! Added ${summary.inserted}, updated ${summary.updated}, skipped ${summary.skipped}.`
    )
  }

  const runWatchlistImport = async (raw: string) => {
    const items = parseWatchlistInput(raw, watchlistStatus, watchlistType)
    if (items.length === 0) {
      toast.error("No titles found. Paste JSON, CSV, or one title per line.")
      return
    }
    await runWatchlistBatch(items)
  }

  const runWatchlistPreview = async (raw: string) => {
    const items = parseWatchlistInput(raw, watchlistStatus, watchlistType)
    if (items.length === 0) {
      toast.error("No titles found. Paste JSON, CSV, or one title per line.")
      return
    }

    setIsPreviewingWatchlist(true)
    setWatchlistProgress(0)
    setWatchlistSummary(null)
    setPreviewItems([])
    setPreviewFailed([])

    const BATCH_SIZE = 10
    const collected: WatchlistPreviewRow[] = []
    const failed: string[] = []

    for (let i = 0; i < items.length; i += BATCH_SIZE) {
      const batch = items.slice(i, i + BATCH_SIZE)
      const res = await previewWatchlistBatch(batch)
      if (res.success) {
        collected.push(...res.resolved.map((r) => ({ ...r, checked: !r.existing })))
        if (res.failed?.length) failed.push(...res.failed)
      } else {
        toast.error(res.error || "Preview failed")
      }
      setWatchlistProgress(Math.round(((i + batch.length) / items.length) * 100))
    }

    collected.sort((a, b) => Number(b.checked) - Number(a.checked))
    setPreviewItems(collected)
    setPreviewFailed(failed)
    setIsPreviewingWatchlist(false)
  }

  const handleWatchlistFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const text = await file.text()
    setWatchlistText(text)
    await runWatchlistImport(text)
    e.target.value = ""
  }

  const copyJustWatchSnippet = async () => {
    try {
      await navigator.clipboard.writeText(JUSTWATCH_SNIPPET)
      toast.success("Script copied! Paste it in the JustWatch browser Console (F12).")
    } catch {
      toast.error("Could not copy to clipboard.")
    }
  }

  return (
    <div className="bg-surface border-border rounded-xl border p-6 sm:p-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="text-primary bg-primary/10 border-primary/20 flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border">
            <LiveTvIcon sx={{ fontSize: 24 }} />
          </div>
          <div>
            <h2 className="text-foreground text-base font-semibold">JustWatch &amp; Watchlists</h2>
            <span className="font-handwriting text-accent text-lg leading-none select-none">
              movies &amp; series in bulk
            </span>
            <p className="text-muted mt-1 max-w-2xl text-xs">
              Import a JustWatch Watchlist or Seen list (or any CSV/JSON/plain list of titles).
              Duplicates are skipped automatically, and existing Watchlist items are upgraded to
              Watched.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={copyJustWatchSnippet}
          className="bg-surface-elevated hover:bg-surface-hover border-border hover:border-primary/50 text-foreground inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors"
        >
          <ContentCopyIcon sx={{ fontSize: 14 }} />
          <span>Copy JustWatch Script</span>
        </button>
      </div>

      <ol className="text-muted bg-surface-elevated/60 border-border mt-4 grid grid-cols-1 gap-2 rounded-lg border p-3 text-xs sm:grid-cols-3">
        <li>
          <span className="text-foreground font-semibold">1.</span> Open JustWatch Watchlist or
          Seen list and scroll to the bottom.
        </li>
        <li>
          <span className="text-foreground font-semibold">2.</span> Press{" "}
          <kbd className="bg-surface border-border rounded border px-1 py-0.5 text-[10px]">
            F12
          </kbd>{" "}
          → Console, paste the script (wait ~8s for it to auto-scroll), then run{" "}
          <code className="bg-surface border-border rounded border px-1 py-0.5 text-[10px]">
            copy(window.__jw)
          </code>
          .
        </li>
        <li>
          <span className="text-foreground font-semibold">3.</span> Paste below (or upload a
          CSV/JSON), pick status, and click Import.
        </li>
      </ol>

      <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
        <div className="bg-surface-elevated border-border grid w-full grid-cols-3 rounded-xl border p-1 text-xs sm:inline-flex sm:w-auto">
          {(
            [
              ["want_to_watch", "To Watch"],
              ["watching", "Watching"],
              ["watched", "Already Seen"],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setWatchlistStatus(val)}
              className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-center font-semibold whitespace-nowrap transition-colors sm:px-3 ${
                watchlistStatus === val
                  ? "bg-primary text-primary-fg"
                  : "text-muted hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid w-full grid-cols-2 gap-2 sm:contents">
          <div className="border-border bg-surface-elevated text-foreground hover:border-primary/50 flex h-9 items-center rounded-xl border transition-colors">
            <FormControl size="small" fullWidth>
              <Select
                value={watchlistType}
                onChange={(e) => setWatchlistType(e.target.value as WatchlistType)}
                inputProps={{ "aria-label": "Default media type" }}
                IconComponent={KeyboardArrowDownIcon}
                sx={{
                  height: 34,
                  fontSize: "0.75rem",
                  fontWeight: 500,
                  borderRadius: "0.75rem",
                  bgcolor: "transparent",
                  color: "inherit",
                  "& .MuiOutlinedInput-notchedOutline, &:hover .MuiOutlinedInput-notchedOutline, &.Mui-focused .MuiOutlinedInput-notchedOutline":
                    { border: "none" },
                  "& .MuiSelect-select": {
                    py: "5px",
                    pl: "12px",
                    pr: "28px !important",
                    display: "flex",
                    alignItems: "center",
                  },
                  "& .MuiSvgIcon-root": {
                    color: "var(--color-muted)",
                    fontSize: 16,
                    right: "8px",
                  },
                }}
              >
                <MenuItem value="auto">Type: Auto-detect</MenuItem>
                <MenuItem value="movie">Type: Movies only</MenuItem>
                <MenuItem value="series">Type: Series only</MenuItem>
              </Select>
            </FormControl>
          </div>

          <label className="bg-surface-elevated hover:bg-surface-hover border-border hover:border-primary/50 text-foreground inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold whitespace-nowrap transition-colors">
            <FileUploadIcon sx={{ fontSize: 15 }} />
            <span>Upload CSV / JSON</span>
            <input
              type="file"
              hidden
              accept=".csv,.json,.txt"
              disabled={isImportingWatchlist}
              onChange={handleWatchlistFile}
            />
          </label>
        </div>
      </div>

      <textarea
        value={watchlistText}
        onChange={(e) => setWatchlistText(e.target.value)}
        disabled={isImportingWatchlist}
        rows={5}
        placeholder={`Paste copied JustWatch JSON here, or one title per line:\nSeverance\nDune: Part Two (2024)\nThe Bear`}
        className="bg-surface-elevated border-border text-foreground placeholder:text-muted/60 focus:border-primary mt-3 w-full rounded-xl border p-3 font-mono text-xs outline-none"
      />

      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center">
          <button
            type="button"
            disabled={isPreviewingWatchlist || isImportingWatchlist || !watchlistText.trim()}
            onClick={() => runWatchlistPreview(watchlistText)}
            className="bg-surface-elevated hover:bg-surface-hover border-border hover:border-primary/50 text-foreground inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-60 sm:px-4"
          >
            <span>
              {isPreviewingWatchlist ? `Checking... ${watchlistProgress}%` : "Preview Matches"}
            </span>
          </button>

          <button
            type="button"
            disabled={isImportingWatchlist || isPreviewingWatchlist || !watchlistText.trim()}
            onClick={() => runWatchlistImport(watchlistText)}
            className={`inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap transition-all duration-200 select-none sm:px-5 ${
              isImportingWatchlist || isPreviewingWatchlist || !watchlistText.trim()
                ? "bg-surface-elevated text-muted border-border cursor-not-allowed border opacity-60"
                : "bg-primary hover:bg-primary-hover text-primary-fg shadow-card hover:shadow-card-hover border-primary/30 cursor-pointer border active:scale-95"
            }`}
          >
            <LiveTvIcon sx={{ fontSize: 16 }} />
            <span>
              {isImportingWatchlist ? `Importing... ${watchlistProgress}%` : "Import New Only"}
            </span>
          </button>
        </div>

        {(isImportingWatchlist || isPreviewingWatchlist) && (
          <div className="bg-surface-elevated border-border h-2 min-w-48 flex-1 overflow-hidden rounded-full border p-0.5">
            <div
              className="bg-primary h-full rounded-full transition-all duration-300"
              style={{ width: `${watchlistProgress}%` }}
            />
          </div>
        )}
      </div>

      {previewItems.length > 0 && (
        <div className="bg-surface-elevated border-border mt-4 space-y-3 rounded-xl border p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-foreground font-semibold">
              Preview ({previewItems.filter((p) => p.checked).length} selected of{" "}
              {previewItems.length})
            </p>
            <button
              type="button"
              disabled={isImportingWatchlist || !previewItems.some((p) => p.checked)}
              onClick={() =>
                runWatchlistBatch(
                  previewItems
                    .filter((p) => p.checked)
                    .map((p) => ({
                      title: p.title,
                      type: p.type,
                      status: p.status,
                      year: p.year,
                      tmdbId: p.tmdbId,
                      nextSeason: p.nextSeason,
                      nextEpisode: p.nextEpisode,
                      rating: p.rating,
                      allowUpdate: Boolean(p.existing),
                    }))
                )
              }
              className="bg-primary hover:bg-primary-hover text-primary-fg cursor-pointer rounded-lg px-3.5 py-1.5 font-semibold disabled:opacity-50"
            >
              Confirm &amp; Import ({previewItems.filter((p) => p.checked).length})
            </button>
          </div>

          <ul className="divide-border max-h-80 divide-y overflow-y-auto pr-1">
            {previewItems.map((p, idx) => (
              <li
                key={`${p.tmdbId}-${idx}`}
                className="flex items-center justify-between gap-3 py-2"
              >
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={p.checked}
                    onChange={() =>
                      setPreviewItems((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, checked: !x.checked } : x))
                      )
                    }
                    className="accent-primary h-3.5 w-3.5 shrink-0"
                  />
                  {p.coverUrl && (
                    <Image
                      src={p.coverUrl}
                      alt=""
                      width={32}
                      height={44}
                      unoptimized
                      className="border-border h-11 w-8 shrink-0 rounded border object-cover"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-foreground truncate font-medium">
                        {p.title} {p.year ? `(${p.year})` : ""}
                      </span>
                      <span className="text-muted shrink-0 font-mono text-[10px] uppercase">
                        · {p.type}
                      </span>
                    </div>
                    {p.inputTitle.trim().toLowerCase() !== p.title.trim().toLowerCase() && (
                      <p className="text-muted truncate text-[10px]">
                        From JustWatch: &ldquo;{p.inputTitle}&rdquo;
                      </p>
                    )}
                  </div>
                </label>
                {p.existing && (
                  <a
                    href={`/${p.type === "series" ? "series" : "movies"}/${p.existing.id}`}
                    target="_blank"
                    rel="noreferrer"
                    title="Open in new tab to compare or Fix TMDB Match"
                    className="text-primary shrink-0 text-right text-[10px] hover:underline"
                  >
                    In vault: {p.existing.title} ({p.existing.year ?? "?"}) ↗
                  </a>
                )}
              </li>
            ))}
          </ul>

          {previewFailed.length > 0 && (
            <p className="text-rose-500 dark:text-rose-400">
              Not found on TMDB ({previewFailed.length}): {previewFailed.join(", ")}
            </p>
          )}
        </div>
      )}

      {watchlistSummary && (
        <div className="bg-surface-elevated border-border mt-4 rounded-xl border p-3 text-xs">
          <p className="text-foreground font-semibold">
            Import complete: {watchlistSummary.inserted} added, {watchlistSummary.updated} updated,{" "}
            {watchlistSummary.skipped} already in vault.
          </p>
          {Boolean(watchlistSummary.skippedDetails?.length) && (
            <p className="text-muted mt-1">
              Already in vault: {watchlistSummary.skippedDetails.slice(0, 15).join(" · ")}
            </p>
          )}
          {Boolean(watchlistSummary.failed?.length) && (
            <p className="mt-1 text-rose-500 dark:text-rose-400">
              Not found on TMDB ({watchlistSummary.failed.length}):{" "}
              {watchlistSummary.failed.join(", ")}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
