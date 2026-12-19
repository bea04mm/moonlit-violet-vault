"use client"

import { useState } from "react"
import dynamic from "next/dynamic"
import { PageHeader } from "@/components/layout/PageHeader"
import { Skeleton } from "@/components/ui/Skeleton"
import FileUploadIcon from "@mui/icons-material/FileUpload"
import PhotoCameraIcon from "@mui/icons-material/PhotoCamera"
import LiveTvIcon from "@mui/icons-material/LiveTv"
import DeleteSweepIcon from "@mui/icons-material/DeleteSweep"

type ImportTabId = "watchlist" | "goodreads" | "ocr" | "duplicates"

function TabLoadingSkeleton() {
  return (
    <div
      className="bg-surface border-border flex min-h-56 flex-col items-center justify-center gap-3 rounded-xl border p-8"
      aria-label="Loading importer"
    >
      <Skeleton className="h-12 w-12 rounded-xl" />
      <Skeleton className="h-5 w-36" />
      <Skeleton className="h-3.5 w-64 max-w-full" />
      <Skeleton className="mt-2 h-9 w-32 rounded-xl" />
    </div>
  )
}

const WatchlistTab = dynamic(() => import("@/components/import/WatchlistTab"), {
  ssr: false,
  loading: TabLoadingSkeleton,
})

const GoodreadsTab = dynamic(() => import("@/components/import/GoodreadsTab"), {
  ssr: false,
  loading: TabLoadingSkeleton,
})

const OcrScannerTab = dynamic(() => import("@/components/import/OcrScannerTab"), {
  ssr: false,
  loading: TabLoadingSkeleton,
})

const DuplicatesTab = dynamic(() => import("@/components/import/DuplicatesTab"), {
  ssr: false,
  loading: TabLoadingSkeleton,
})

const TABS: ReadonlyArray<{
  id: ImportTabId
  label: string
  Icon: typeof LiveTvIcon
}> = [
  { id: "watchlist", label: "Watchlists", Icon: LiveTvIcon },
  { id: "goodreads", label: "Goodreads CSV", Icon: FileUploadIcon },
  { id: "ocr", label: "Photo OCR", Icon: PhotoCameraIcon },
  { id: "duplicates", label: "Duplicates", Icon: DeleteSweepIcon },
]

export default function ImportPage() {
  const [activeTab, setActiveTab] = useState<ImportTabId>("watchlist")

  return (
    <div className="animate-fade-in space-y-6">
      <PageHeader
        title="Import Data"
        accent="vault sync"
        description="Bring existing books and watchlists into my vault."
      />

      <div
        role="tablist"
        aria-label="Import tools"
        className="bg-surface-elevated border-border inline-flex flex-wrap gap-1 rounded-xl border p-1 text-xs"
      >
        {TABS.map(({ id, label, Icon }) => {
          const isActive = activeTab === id
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(id)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 font-semibold transition-colors ${
                isActive
                  ? "bg-primary text-primary-fg shadow-xs"
                  : "text-muted hover:text-foreground"
              }`}
            >
              <Icon sx={{ fontSize: 16 }} />
              <span>{label}</span>
            </button>
          )
        })}
      </div>

      <div role="tabpanel">
        {activeTab === "watchlist" && <WatchlistTab />}
        {activeTab === "goodreads" && <GoodreadsTab />}
        {activeTab === "ocr" && <OcrScannerTab />}
        {activeTab === "duplicates" && <DuplicatesTab />}
      </div>
    </div>
  )
}
