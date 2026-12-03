/**
 * Responsive shelf / index layout for a list of MediaCard items.
 *
 * @packageDocumentation
 */
"use client"

import type { MediaItem } from "@/lib/supabase/database.types"
import { MediaCard } from "./MediaCard"
import NightlightIcon from "@mui/icons-material/Nightlight"

/**
 * Props for the MediaGrid component.
 */
export interface MediaGridProps {
  items: MediaItem[]
  /**
   * Message shown when the filtered list is empty.
   */
  emptyMessage?: string
  /**
   * Poster shelf grid vs compact index list.
   */
  viewMode?: "shelf" | "list"
  /**
   * Optional extra classes for the grid container.
   */
  className?: string
}

/**
 * Responsive poster shelf or compact index view for vault media items.
 */
export function MediaGrid({
  items,
  emptyMessage = "Nothing here yet. Start adding to vault!",
  viewMode = "shelf",
  className = "",
}: MediaGridProps) {
  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <NightlightIcon sx={{ fontSize: 42 }} className="text-primary/50 mb-3" />
        <p className="font-handwriting text-accent mb-1 text-2xl select-none">
          nothing on this shelf yet
        </p>
        <p className="text-muted max-w-xs text-xs">{emptyMessage}</p>
      </div>
    )
  }

  if (viewMode === "list") {
    return (
      <div className="border-border bg-surface divide-border divide-y overflow-hidden rounded-xl border">
        {items.map((item, index) => (
          <MediaCard key={item.id} item={item} priority={index < 12} variant="row" />
        ))}
      </div>
    )
  }

  return (
    <div
      className={`grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 ${className}`}
    >
      {items.map((item, index) => (
        <MediaCard key={item.id} item={item} priority={index < 12} variant="shelf" />
      ))}
    </div>
  )
}
