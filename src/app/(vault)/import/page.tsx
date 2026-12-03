/**
 * Import page for adding bulk media via Goodreads CSV or AI Book Spine Scanner.
 *
 * @packageDocumentation
 */
"use client"

import { useState, useEffect } from "react"
import Papa from "papaparse"
import {
  importGoodreadsBatch,
  importWatchlistBatch,
  previewWatchlistBatch,
  findDuplicateGroupsAction,
  deleteDuplicateIdsAction,
  type WatchlistImportItem,
  type WatchlistPreviewItem,
  type DuplicateGroup,
} from "@/lib/actions/importActions"
import { extractTitlesFromImage } from "@/lib/actions/ocrActions"
import { toast } from "sonner"
import { PageHeader } from "@/components/layout/PageHeader"
import FileUploadIcon from "@mui/icons-material/FileUpload"
import PhotoCameraIcon from "@mui/icons-material/PhotoCamera"
import LiveTvIcon from "@mui/icons-material/LiveTv"
import ContentCopyIcon from "@mui/icons-material/ContentCopy"
import DeleteSweepIcon from "@mui/icons-material/DeleteSweep"

const JUSTWATCH_SNIPPET = `(async()=>{const bad=/^(imdb|rotten tomatoes|tmdb|justwatch|metacritic)$/i,m=new Map(),cards=[...document.querySelectorAll('.title-card,.tv-show-tracking-card')],grab=(c,fb)=>{const t=[...c.querySelectorAll('img[alt]')].map(i=>i.alt.trim()).find(x=>x&&!bad.test(x));const h=c.querySelector('a[href]')?.getAttribute('href')||'';const txt=fb?(c.innerText||'').split(/\\n/).map(s=>s.trim()).find(s=>s&&!/^(\\d+(\\.\\d+)?%?$|TV$|Currently)/i.test(s))||'':'';const title=t||(fb&&h?decodeURIComponent(h.split('?')[0].split('/').filter(Boolean).pop()||'').replace(/-/g,' '):'')||txt;if(!title)return;const ep=(c.innerText||'').match(/\\bS(\\d+)\\s*E(\\d+)\\b/i);const ym=(c.innerText||'').match(/\\(((?:19|20)\\d{2})\\)/)||h.match(/(?:^|-)((?:19|20)\\d{2})(?:-|\\/|$)/);m.set(c,{title,type:h?(/\\/(tv-show|tv-shows|serie|series|serien|serier)\\//i.test(h)?'series':'movie'):(ep?'series':'auto'),...(ym?{year:+ym[1]}:{}),...(ep?{nextSeason:+ep[1],nextEpisode:+ep[2]}:{})})};for(let i=0;i<cards.length;i+=15){cards[i].scrollIntoView({block:'center'});await new Promise(r=>setTimeout(r,250));cards.forEach(c=>grab(c,false))}for(const c of cards.filter(x=>!m.has(x))){c.scrollIntoView({block:'center'});await new Promise(r=>setTimeout(r,300));grab(c,true)}window.__jw=JSON.stringify([...m.values()]);console.log('Collected '+m.size+' of '+cards.length+' titles! Now run: copy(window.__jw)')})()`

function normalizeRowType(
  raw: unknown,
  fallback: "movie" | "series" | "auto"
): "movie" | "series" | "auto" {
  const val = String(raw ?? "").toLowerCase()
  if (val.includes("tv") || val.includes("series") || val.includes("show")) return "series"
  if (val.includes("movie") || val.includes("film")) return "movie"
  return fallback
}

function normalizeRowStatus(
  raw: unknown,
  fallback: "want_to_watch" | "watching" | "watched"
): "want_to_watch" | "watching" | "watched" {
  const val = String(raw ?? "").toLowerCase()
  if (val.includes("watching") || val.includes("continue") || val.includes("progress")) {
    return "watching"
  }
  if (val.includes("watch") && !val.includes("want")) return "watched"
  if (val === "seen" || val === "true" || val === "completed" || val.includes("caught")) {
    return "watched"
  }
  if (val.includes("want") || val === "watchlist" || val === "false") return "want_to_watch"
  return fallback
}

function parseWatchlistInput(
  raw: string,
  defaultStatus: "want_to_watch" | "watching" | "watched",
  defaultType: "movie" | "series" | "auto"
): WatchlistImportItem[] {
  const trimmed = raw.trim()
  if (!trimmed) return []

  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed)
      const list = Array.isArray(parsed) ? parsed : [parsed]
      return list
        .map((r: Record<string, unknown>) => {
          const title = String(r.title ?? r.Title ?? r.name ?? r.Name ?? "").trim()
          const yearRaw = Number(r.year ?? r.Year ?? r.release_year ?? 0)
          const ratingRaw = Number(r.rating ?? r.Rating ?? r.user_rating ?? 0)
          const nextSeasonRaw = Number(r.nextSeason ?? 0)
          const nextEpisodeRaw = Number(r.nextEpisode ?? 0)
          return {
            title,
            type: normalizeRowType(r.type ?? r.Type ?? r.media_type, defaultType),
            status: normalizeRowStatus(r.status ?? r.Status ?? r.watched, defaultStatus),
            year: yearRaw > 1800 ? yearRaw : undefined,
            rating: ratingRaw > 0 ? ratingRaw : undefined,
            nextSeason: nextSeasonRaw > 0 ? nextSeasonRaw : undefined,
            nextEpisode: nextEpisodeRaw > 0 ? nextEpisodeRaw : undefined,
          }
        })
        .filter((x) => x.title)
    } catch {
      // Fall through to CSV/plain-text parsing
    }
  }

  const firstLine = trimmed.split(/\r?\n/)[0] || ""
  if (firstLine.includes(",") && /title|name/i.test(firstLine)) {
    const csv = Papa.parse<Record<string, string>>(trimmed, {
      header: true,
      skipEmptyLines: true,
    })
    return csv.data
      .map((r) => {
        const title = (r.Title || r.title || r.Name || r.name || "").trim()
        const yearRaw = parseInt(r.Year || r.year || r["Release Year"] || "0", 10)
        const ratingRaw = parseFloat(r.Rating || r.rating || r["Your Rating"] || "0")
        return {
          title,
          type: normalizeRowType(r.Type || r.type || r["Title Type"], defaultType),
          status: normalizeRowStatus(r.Status || r.status || r.Watched, defaultStatus),
          year: yearRaw > 1800 ? yearRaw : undefined,
          rating: ratingRaw > 0 ? ratingRaw : undefined,
        }
      })
      .filter((x) => x.title)
  }

  return trimmed
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*\d.)\s]+/, "").trim())
    .filter(Boolean)
    .map((line) => {
      const yearMatch = line.match(/\((\d{4})\)\s*$/)
      return {
        title: line.replace(/\s*\(\d{4}\)\s*$/, "").trim(),
        type: defaultType,
        status: defaultStatus,
        year: yearMatch ? parseInt(yearMatch[1], 10) : undefined,
      }
    })
    .filter((x) => x.title)
}

/**
 * Renders the Import page, providing drag-and-drop zones and file upload inputs for
 * AI image spine scanning and Goodreads CSV imports.
 */
export default function ImportPage() {
  const [isUploading, setIsUploading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [isExtracting, setIsExtracting] = useState(false)
  const [extractedTitles, setExtractedTitles] = useState<
    Array<{ title: string; type: string; status?: string }>
  >([])
  const [isDraggingImage, setIsDraggingImage] = useState(false)
  const [isDraggingCSV, setIsDraggingCSV] = useState(false)

  const [watchlistText, setWatchlistText] = useState("")
  const [watchlistStatus, setWatchlistStatus] = useState<
    "want_to_watch" | "watching" | "watched"
  >("want_to_watch")
  const [watchlistType, setWatchlistType] = useState<"auto" | "movie" | "series">("auto")
  const [watchlistProgress, setWatchlistProgress] = useState(0)
  const [isImportingWatchlist, setIsImportingWatchlist] = useState(false)
  const [isPreviewingWatchlist, setIsPreviewingWatchlist] = useState(false)
  const [previewItems, setPreviewItems] = useState<Array<WatchlistPreviewItem & { checked: boolean }>>(
    []
  )
  const [previewFailed, setPreviewFailed] = useState<string[]>([])
  const [watchlistSummary, setWatchlistSummary] = useState<{
    inserted: number
    updated: number
    skipped: number
    skippedDetails: string[]
    failed: string[]
  } | null>(null)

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

  useEffect(() => {
    /**
     * Prevents the user from accidentally leaving the page while an upload or import process is ongoing.
     */
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isUploading || isImportingWatchlist) {
        e.preventDefault()
        e.returnValue = ""
      }
    }

    window.addEventListener("beforeunload", handleBeforeUnload)
    return () => window.removeEventListener("beforeunload", handleBeforeUnload)
  }, [isUploading, isImportingWatchlist])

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
    const summary = {
      inserted: 0,
      updated: 0,
      skipped: 0,
      skippedDetails: [] as string[],
      failed: [] as string[],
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
    const collected: Array<WatchlistPreviewItem & { checked: boolean }> = []
    const failed: string[] = []

    for (let i = 0; i < items.length; i += BATCH_SIZE) {
      const batch = items.slice(i, i + BATCH_SIZE)
      const res = await previewWatchlistBatch(batch)
      if (res.success) {
        collected.push(
          ...res.resolved.map((r) => ({ ...r, checked: !r.existing }))
        )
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
      toast.success("Script copied! Paste it in your JustWatch browser Console (F12).")
    } catch {
      toast.error("Could not copy to clipboard.")
    }
  }

  /**
   * Reads an uploaded image file, converts it to base64, and triggers the AI extraction process.
   */
  const processImage = async (file: File) => {
    setIsExtracting(true)
    setExtractedTitles([])

    /**
     * FileReader instance used to convert the selected image into a Data URL.
     */
    const reader = new FileReader()
    reader.onload = async () => {
      try {
        const base64 = reader.result as string

        if (base64.length > 4_000_000) {
          toast.error("Image is too large (max ~3MB). Please crop or compress it.")
          setIsExtracting(false)
          return
        }

        const formData = new FormData()
        formData.append("image", base64)
        formData.append("mimeType", file.type)
        formData.append("mediaType", "movie, series, book, or recipe")

        const res = await extractTitlesFromImage(formData)

        if (res.success && res.titles) {
          // Initialize list with pending status
          const items = res.titles.map((t) => ({
            ...t,
            title: t.title || "",
            type: t.type || "movie",
            status: "pending",
          }))
          setExtractedTitles(items)
          toast.success(`Extracted ${items.length} items. Ingesting...`)

          // Auto ingest sequentially
          for (let i = 0; i < items.length; i++) {
            const item = items[i]
            setExtractedTitles((prev) =>
              prev.map((p, idx) => (idx === i ? { ...p, status: "loading" } : p))
            )

            try {
              const { ingestExtractedTitle } = await import("@/lib/actions/ocrActions")
              const ingestRes = await ingestExtractedTitle(item)
              if (ingestRes.success) {
                setExtractedTitles((prev) =>
                  prev.map((p, idx) => (idx === i ? { ...p, status: "success" } : p))
                )
              } else {
                setExtractedTitles((prev) =>
                  prev.map((p, idx) => (idx === i ? { ...p, status: "failed" } : p))
                )
              }
            } catch {
              setExtractedTitles((prev) =>
                prev.map((p, idx) => (idx === i ? { ...p, status: "failed" } : p))
              )
            }
          }
          toast.success("Ingestion complete!")
        } else {
          toast.error(res.error || "Failed to extract titles")
        }
      } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : "Unknown error"
        toast.error("Server error: " + errorMsg)
      } finally {
        setIsExtracting(false)
      }
    }
    reader.onerror = () => {
      toast.error("Failed to read image file")
      setIsExtracting(false)
    }
    reader.readAsDataURL(file)
  }

  /**
   * Handles the file input change event for image uploads.
   */
  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    /**
     * Declaration for file.
     */
    const file = e.target.files?.[0]
    if (file) processImage(file)
  }

  /**
   * Parses and processes an uploaded Goodreads CSV file, importing valid books in batches.
   */
  const processCSV = (file: File) => {
    setIsUploading(true)
    setProgress(0)

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        const rows = results.data as Record<string, string>[]

        const items = rows
          .map((row) => {
            const rawRating = parseFloat(row["My Rating"] || "0")
            const userRating = rawRating > 0 ? rawRating : undefined
            const yearRaw = parseInt(row["Original Publication Year"] || "0", 10)
            const releaseYear = yearRaw > 0 ? yearRaw : undefined

            let status: "read" | "reading" | "want_to_read" = "want_to_read"
            const shelf = row["Exclusive Shelf"] || ""
            if (shelf === "read") status = "read"
            if (shelf === "currently-reading") status = "reading"

            const isbnRaw = String(row["ISBN13"] || row["ISBN"] || "").replace(/[^0-9X]/g, "")
            const isbn = isbnRaw.length > 0 ? isbnRaw : undefined

            const totalPagesRaw = parseInt(row["Number of Pages"] || "0", 10)
            const totalPages = totalPagesRaw > 0 ? totalPagesRaw : undefined
            const pagesRead = status === "read" && totalPages ? totalPages : 0

            return {
              type: "book" as const,
              title: row["Title"]?.trim(),
              author: row["Author"]?.trim() || undefined,
              isbn,
              status,
              user_rating: userRating,
              release_year: releaseYear,
              total_pages: totalPages,
              pages_read: pagesRead,
              date_completed: row["Date Read"] || undefined,
              date_added: row["Date Added"] || undefined,
              ingestion_source: "goodreads_csv" as const,
            }
          })
          .filter((item) => item.title)

        toast.info(`Found ${items.length} books in CSV. Importing in batches...`)

        const BATCH_SIZE = 10
        let totalInserted = 0

        for (let i = 0; i < items.length; i += BATCH_SIZE) {
          const batch = items.slice(i, i + BATCH_SIZE)
          const res = await importGoodreadsBatch(batch)
          if (res.success && res.inserted) {
            totalInserted += res.inserted
          }
          setProgress(Math.round(((i + batch.length) / items.length) * 100))
        }

        setIsUploading(false)
        toast.success(`Import complete! Inserted ${totalInserted} new books.`)
      },
      error: (err) => {
        console.error(err)
        toast.error("Failed to parse CSV")
        setIsUploading(false)
      },
    })
  }

  /**
   * Declaration for handleFileUpload.
   */
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    /**
     * Declaration for file.
     */
    const file = e.target.files?.[0]
    if (file) processCSV(file)
  }

  /**
   * Declaration for handleDragOver.
   */
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }

  /**
   * Declaration for handleDragEnterImage.
   */
  const handleDragEnterImage = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingImage(true)
  }

  /**
   * Declaration for handleDragLeaveImage.
   */
  const handleDragLeaveImage = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingImage(false)
  }

  /**
   * Declaration for handleDragEnterCSV.
   */
  const handleDragEnterCSV = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingCSV(true)
  }

  /**
   * Declaration for handleDragLeaveCSV.
   */
  const handleDragLeaveCSV = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingCSV(false)
  }

  /**
   * Declaration for handleImageDrop.
   */
  const handleImageDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingImage(false)

    if (isExtracting) return

    /**
     * Declaration for file.
     */
    const file = e.dataTransfer.files?.[0]
    if (file && file.type.startsWith("image/")) {
      processImage(file)
    } else if (file) {
      toast.error("Please drop an image file")
    }
  }

  /**
   * Declaration for handleCSVDrop.
   */
  const handleCSVDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingCSV(false)

    if (isUploading) return

    /**
     * Declaration for file.
     */
    const file = e.dataTransfer.files?.[0]
    if (file && (file.type === "text/csv" || file.name.endsWith(".csv"))) {
      processCSV(file)
    } else if (file) {
      toast.error("Please drop a CSV file")
    }
  }

  return (
    <div className="animate-fade-in space-y-6">
      <PageHeader
        title="Import Data"
        accent="vault sync"
        description="Bring existing books and watchlists into my vault."
      />

      <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
        {/* Screenshot OCR */}
        <div
          className={`bg-surface relative flex flex-col items-center justify-center gap-3 overflow-hidden rounded-xl border p-6 text-center transition-colors duration-200 sm:p-8 ${
            isDraggingImage
              ? "border-primary bg-primary/10"
              : "border-border hover:border-primary/45 hover:bg-surface-hover"
          }`}
          onDragOver={handleDragOver}
          onDragEnter={handleDragEnterImage}
          onDragLeave={handleDragLeaveImage}
          onDrop={handleImageDrop}
        >
          <div className="text-primary bg-primary/10 border-primary/20 mb-1 flex h-12 w-12 items-center justify-center rounded-xl border">
            <PhotoCameraIcon sx={{ fontSize: 24 }} />
          </div>
          <div className="flex flex-col items-center">
            <h2 className="text-foreground text-base font-semibold">
              Photo &amp; Screenshot Import
            </h2>
            <span className="font-handwriting text-accent text-lg leading-none select-none">
              from your camera roll
            </span>
          </div>
          <p className="text-muted max-w-sm text-xs">
            Drop a screenshot of a movie list, or a photo of a bookshelf or recipe. Titles will be
            extracted and saved.
          </p>

          <div className="mt-3 flex items-center justify-center gap-2">
            <label
              className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold transition-all duration-200 select-none ${
                isExtracting
                  ? "bg-surface-elevated text-muted border-border cursor-not-allowed border opacity-60"
                  : "bg-primary hover:bg-primary-hover text-primary-fg shadow-card hover:shadow-card-hover border-primary/30 border active:scale-95"
              }`}
            >
              <PhotoCameraIcon sx={{ fontSize: 16 }} />
              <span>{isExtracting ? "Extracting..." : "Upload Image"}</span>
              <input
                type="file"
                hidden
                accept="image/*"
                disabled={isExtracting}
                onChange={handleImageUpload}
              />
            </label>

            <label
              className={`inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-xs font-semibold transition-all select-none md:hidden ${
                isExtracting
                  ? "bg-surface-elevated text-muted border-border cursor-not-allowed border opacity-60"
                  : "bg-surface hover:bg-surface-elevated border-border hover:border-primary/50 text-foreground hover:text-primary border shadow-xs active:scale-95"
              }`}
              title="Take Photo"
              aria-label="Take Photo"
            >
              <PhotoCameraIcon fontSize="small" className="text-primary" />
              <input
                type="file"
                hidden
                accept="image/*"
                capture="environment"
                disabled={isExtracting}
                onChange={handleImageUpload}
              />
            </label>
          </div>

          {extractedTitles.length > 0 && (
            <div className="mt-3 w-full max-w-xs text-left">
              <p className="text-primary mb-1.5 text-xs font-semibold">
                Adding titles
              </p>
              <ul className="text-foreground bg-surface-elevated border-border divide-border max-h-32 divide-y overflow-y-auto rounded-lg border p-2.5 text-xs">
                {extractedTitles.map((t, i) => (
                  <li
                    key={i}
                    className="flex items-center justify-between py-1.5 first:pt-0 last:pb-0"
                  >
                    <span className="truncate pr-2">{t.title}</span>
                    {t.status === "pending" && (
                      <span className="text-muted text-[10px]">Waiting...</span>
                    )}
                    {t.status === "loading" && (
                      <span className="text-primary animate-pulse text-[10px]">Searching...</span>
                    )}
                    {t.status === "success" && (
                      <span className="text-[10px] font-semibold text-emerald-500 dark:text-emerald-400">
                        Added
                      </span>
                    )}
                    {t.status === "failed" && (
                      <span className="text-[10px] font-semibold text-rose-500 dark:text-rose-400">
                        Failed
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Goodreads CSV */}
        <div
          className={`bg-surface relative flex flex-col items-center justify-center gap-3 overflow-hidden rounded-xl border p-6 text-center transition-colors duration-200 sm:p-8 ${
            isDraggingCSV
              ? "border-primary bg-primary/10"
              : "border-border hover:border-primary/45 hover:bg-surface-hover"
          }`}
          onDragOver={handleDragOver}
          onDragEnter={handleDragEnterCSV}
          onDragLeave={handleDragLeaveCSV}
          onDrop={handleCSVDrop}
        >
          <div className="text-primary bg-primary/10 border-primary/20 mb-1 flex h-12 w-12 items-center justify-center rounded-xl border">
            <FileUploadIcon sx={{ fontSize: 24 }} />
          </div>
          <div className="flex flex-col items-center">
            <h2 className="text-foreground text-base font-semibold">Goodreads CSV</h2>
            <span className="font-handwriting text-accent text-lg leading-none select-none">
              reading shelves
            </span>
          </div>
          <p className="text-muted max-w-sm text-xs">
            Export your library from Goodreads and upload the CSV here to automatically sync your
            reading vault.
          </p>

          <div className="mt-3">
            <label
              className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold transition-all duration-200 select-none ${
                isUploading
                  ? "bg-surface-elevated text-muted border-border cursor-not-allowed border opacity-60"
                  : "bg-primary hover:bg-primary-hover text-primary-fg shadow-card hover:shadow-card-hover border-primary/30 border active:scale-95"
              }`}
            >
              <FileUploadIcon sx={{ fontSize: 16 }} />
              <span>{isUploading ? `Importing... ${progress}%` : "Select CSV"}</span>
              <input
                type="file"
                hidden
                accept=".csv"
                disabled={isUploading}
                onChange={handleFileUpload}
              />
            </label>
          </div>

          {isUploading && (
            <div className="mt-3 flex w-full max-w-xs flex-col items-center gap-2">
              <div className="bg-surface-elevated border-border h-2 w-full overflow-hidden rounded-full border p-0.5">
                <div
                  className="bg-primary h-full rounded-full shadow-xs transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <p className="text-muted mt-1 text-xs">
                Keep this page open until finished.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* JustWatch & Watchlist Bulk Importer */}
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
                Import your JustWatch Watchlist or Seen list (or any CSV/JSON/plain list of titles).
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

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <div className="bg-surface-elevated border-border inline-flex rounded-xl border p-1 text-xs">
            {(
              [
                ["want_to_watch", "Want to Watch"],
                ["watching", "Currently Watching"],
                ["watched", "Already Seen"],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setWatchlistStatus(val)}
                className={`cursor-pointer rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                  watchlistStatus === val
                    ? "bg-primary text-primary-fg"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            value={watchlistType}
            onChange={(e) => setWatchlistType(e.target.value as "auto" | "movie" | "series")}
            aria-label="Default media type"
            className="bg-surface-elevated border-border text-foreground rounded-xl border px-3 py-2 text-xs font-medium"
          >
            <option value="auto">Type: Auto-detect</option>
            <option value="movie">Type: Movies only</option>
            <option value="series">Type: Series only</option>
          </select>

          <label className="bg-surface-elevated hover:bg-surface-hover border-border hover:border-primary/50 text-foreground inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors">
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

        <textarea
          value={watchlistText}
          onChange={(e) => setWatchlistText(e.target.value)}
          disabled={isImportingWatchlist}
          rows={5}
          placeholder={`Paste copied JustWatch JSON here, or one title per line:\nSeverance\nDune: Part Two (2024)\nThe Bear`}
          className="bg-surface-elevated border-border text-foreground placeholder:text-muted/60 focus:border-primary mt-3 w-full rounded-xl border p-3 font-mono text-xs outline-none"
        />

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isPreviewingWatchlist || isImportingWatchlist || !watchlistText.trim()}
              onClick={() => runWatchlistPreview(watchlistText)}
              className="bg-surface-elevated hover:bg-surface-hover border-border hover:border-primary/50 text-foreground inline-flex cursor-pointer items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span>
                {isPreviewingWatchlist ? `Checking... ${watchlistProgress}%` : "Preview Matches"}
              </span>
            </button>

            <button
              type="button"
              disabled={isImportingWatchlist || isPreviewingWatchlist || !watchlistText.trim()}
              onClick={() => runWatchlistImport(watchlistText)}
              className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold transition-all duration-200 select-none ${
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
                <li key={`${p.tmdbId}-${idx}`} className="flex items-center justify-between gap-3 py-2">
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
                      <img
                        src={p.coverUrl}
                        alt=""
                        className="border-border h-11 w-8 shrink-0 rounded border object-cover"
                        loading="lazy"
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
              Import complete: {watchlistSummary.inserted} added, {watchlistSummary.updated}{" "}
              updated, {watchlistSummary.skipped} already in vault.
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

      {/* Duplicate Finder & Cleanup */}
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
    </div>
  )
}
