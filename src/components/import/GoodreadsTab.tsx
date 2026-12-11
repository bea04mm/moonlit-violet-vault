/**
 * Lazy-loaded Goodreads CSV import tab with drag-and-drop upload,
 * batched enrichment, progress tracking, and unload protection.
 *
 * @packageDocumentation
 */
"use client"

import { useState, useEffect } from "react"
import Papa from "papaparse"
import { importGoodreadsBatch } from "@/lib/actions/importActions"
import { toast } from "sonner"
import FileUploadIcon from "@mui/icons-material/FileUpload"

export default function GoodreadsTab() {
  const [isUploading, setIsUploading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [isDraggingCSV, setIsDraggingCSV] = useState(false)

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isUploading) {
        e.preventDefault()
        e.returnValue = ""
      }
    }

    window.addEventListener("beforeunload", handleBeforeUnload)
    return () => window.removeEventListener("beforeunload", handleBeforeUnload)
  }, [isUploading])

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

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) processCSV(file)
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }

  const handleDragEnterCSV = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingCSV(true)
  }

  const handleDragLeaveCSV = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingCSV(false)
  }

  const handleCSVDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingCSV(false)

    if (isUploading) return

    const file = e.dataTransfer.files?.[0]
    if (file && (file.type === "text/csv" || file.name.endsWith(".csv"))) {
      processCSV(file)
    } else if (file) {
      toast.error("Please drop a CSV file")
    }
  }

  return (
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
          <p className="text-muted mt-1 text-xs">Keep this page open until finished.</p>
        </div>
      )}
    </div>
  )
}
