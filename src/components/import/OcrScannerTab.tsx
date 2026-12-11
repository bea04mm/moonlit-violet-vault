/**
 * Lazy-loaded Magic AI OCR scanner tab for extracting book, movie, or series titles
 * from uploaded covers, screenshots, or mobile camera photos via Gemini Vision.
 *
 * @packageDocumentation
 */
"use client"

import { useState } from "react"
import { extractTitlesFromImage } from "@/lib/actions/ocrActions"
import { toast } from "sonner"
import PhotoCameraIcon from "@mui/icons-material/PhotoCamera"

export default function OcrScannerTab() {
  const [isExtracting, setIsExtracting] = useState(false)
  const [extractedTitles, setExtractedTitles] = useState<
    Array<{ title: string; type: string; status?: string }>
  >([])
  const [isDraggingImage, setIsDraggingImage] = useState(false)

  const processImage = async (file: File) => {
    setIsExtracting(true)
    setExtractedTitles([])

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
          const items = res.titles.map((t) => ({
            ...t,
            title: t.title || "",
            type: t.type || "movie",
            status: "pending",
          }))
          setExtractedTitles(items)
          toast.success(`Extracted ${items.length} items. Ingesting...`)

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

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) processImage(file)
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }

  const handleDragEnterImage = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingImage(true)
  }

  const handleDragLeaveImage = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingImage(false)
  }

  const handleImageDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingImage(false)

    if (isExtracting) return

    const file = e.dataTransfer.files?.[0]
    if (file && file.type.startsWith("image/")) {
      processImage(file)
    } else if (file) {
      toast.error("Please drop an image file")
    }
  }

  return (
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
        <h2 className="text-foreground text-base font-semibold">Photo &amp; Screenshot Import</h2>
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
          <p className="text-primary mb-1.5 text-xs font-semibold">Adding titles</p>
          <ul className="text-foreground bg-surface-elevated border-border divide-border max-h-32 divide-y overflow-y-auto rounded-lg border p-2.5 text-xs">
            {extractedTitles.map((t, i) => (
              <li key={i} className="flex items-center justify-between py-1.5 first:pt-0 last:pb-0">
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
  )
}
