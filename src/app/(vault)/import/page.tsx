"use client"

import { useState } from "react"
import dynamic from "next/dynamic"
import { PageHeader } from "@/components/layout/PageHeader"
import { Skeleton } from "@/components/ui/Skeleton"

type ImportTabId = "watchlist" | "goodreads" | "ocr" | "duplicates"

function WatchlistSkeleton() {
  return (
    <div
      className="bg-surface border-border space-y-4 rounded-xl border p-5 sm:p-6"
      aria-label="Loading watchlist importer"
    >
      <div className="flex items-start gap-3">
        <Skeleton className="h-11 w-11 shrink-0 rounded-xl" />
        <div className="flex-1 space-y-1.5">
          <Skeleton className="h-4 w-44" />
          <Skeleton className="h-3.5 w-72 max-w-full" />
        </div>
      </div>
      <Skeleton className="h-20 w-full rounded-xl" />
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <Skeleton className="h-9 w-full rounded-xl sm:w-64" />
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Skeleton className="h-9 w-full rounded-xl sm:w-40" />
          <Skeleton className="h-9 w-full rounded-xl sm:w-36" />
        </div>
      </div>
      <Skeleton className="h-28 w-full rounded-xl" />
      <div className="grid grid-cols-2 gap-2 sm:flex">
        <Skeleton className="h-10 w-full rounded-xl sm:w-36" />
        <Skeleton className="h-10 w-full rounded-xl sm:w-40" />
      </div>
    </div>
  )
}

function DropzoneTabSkeleton() {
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

function DuplicatesSkeleton() {
  return (
    <div
      className="bg-surface border-border rounded-xl border p-6 sm:p-8"
      aria-label="Loading duplicate scanner"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <Skeleton className="h-12 w-12 shrink-0 rounded-xl" />
          <div className="space-y-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3.5 w-72 max-w-full" />
          </div>
        </div>
        <Skeleton className="h-10 w-full shrink-0 rounded-xl sm:w-40" />
      </div>
    </div>
  )
}

const WatchlistTab = dynamic(() => import("@/components/import/WatchlistTab"), {
  ssr: false,
  loading: WatchlistSkeleton,
})

const GoodreadsTab = dynamic(() => import("@/components/import/GoodreadsTab"), {
  ssr: false,
  loading: DropzoneTabSkeleton,
})

const OcrScannerTab = dynamic(() => import("@/components/import/OcrScannerTab"), {
  ssr: false,
  loading: DropzoneTabSkeleton,
})

const DuplicatesTab = dynamic(() => import("@/components/import/DuplicatesTab"), {
  ssr: false,
  loading: DuplicatesSkeleton,
})

const TABS: ReadonlyArray<{ id: ImportTabId; label: string }> = [
  { id: "watchlist", label: "Watchlists" },
  { id: "goodreads", label: "Goodreads CSV" },
  { id: "ocr", label: "Photo OCR" },
  { id: "duplicates", label: "Duplicates" },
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
        className="border-border custom-scrollbar flex items-center overflow-x-auto border-b"
      >
        {TABS.map(({ id, label }) => {
          const isActive = activeTab === id
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(id)}
              className={`relative flex shrink-0 cursor-pointer items-center px-2.5 py-2.5 text-xs whitespace-nowrap transition-colors ${
                isActive
                  ? "text-heading font-semibold"
                  : "text-muted hover:text-foreground font-medium"
              }`}
            >
              <span>{label}</span>
              {isActive && (
                <span
                  aria-hidden="true"
                  className="bg-primary absolute inset-x-2 bottom-0 h-0.5 rounded-full"
                />
              )}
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
