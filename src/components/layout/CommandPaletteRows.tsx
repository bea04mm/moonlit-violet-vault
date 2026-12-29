/**
 * Selectable navigation and media-item row components for `CommandPalette`
 * with query match highlighting and automatic scroll-into-view.
 *
 * @packageDocumentation
 */
"use client"

import { useEffect, useRef } from "react"
import Image from "next/image"
import MovieIcon from "@mui/icons-material/Movie"
import TvIcon from "@mui/icons-material/Tv"
import MenuBookIcon from "@mui/icons-material/MenuBook"
import RestaurantMenuIcon from "@mui/icons-material/RestaurantMenu"
import FavoriteIcon from "@mui/icons-material/Favorite"
import StarIcon from "@mui/icons-material/Star"
import type { MediaItem } from "@/lib/supabase/database.types"
import { STATUS_LABELS, STATUS_COLORS, TYPE_LABELS, TYPE_COLORS } from "@/lib/constants"
import { VaultTooltip } from "@/components/ui/VaultTooltip"

function highlightMatch(text: string, query: string) {
  if (!query.trim()) return text
  const terms = query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
  if (!terms.length) return text

  const splitRegex = new RegExp(`(${terms.join("|")})`, "gi")
  const testRegex = new RegExp(`^(${terms.join("|")})$`, "i")
  return text.split(splitRegex).map((part, i) =>
    testRegex.test(part) ? (
      <span
        key={i}
        className="text-primary decoration-primary/50 font-semibold underline underline-offset-2"
      >
        {part}
      </span>
    ) : (
      part
    )
  )
}

function useAutoScroll(isSelected: boolean) {
  const ref = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (isSelected && ref.current) {
      ref.current.scrollIntoView({ block: "nearest" })
    }
  }, [isSelected])
  return ref
}

export function PaletteNavAction({
  icon,
  label,
  isSelected,
  onClick,
}: {
  icon: React.ReactNode
  label: string
  isSelected: boolean
  onClick: () => void
}) {
  const ref = useAutoScroll(isSelected)

  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      className={`group flex w-full cursor-pointer items-center justify-between rounded-lg border p-2.5 text-left transition-colors ${
        isSelected
          ? "border-transparent hover:bg-surface-elevated/70 sm:bg-surface-elevated sm:border-primary/35"
          : "hover:bg-surface-elevated/70 border-transparent"
      }`}
    >
      <div className="flex items-center gap-3">
        <div
          className={`border-border flex h-8 w-8 shrink-0 items-center justify-center rounded-md border transition-colors ${
            isSelected
              ? "bg-surface-elevated text-primary/70 sm:bg-primary/20 sm:text-primary"
              : "bg-surface-elevated text-primary/70 group-hover:bg-surface group-hover:text-primary"
          }`}
        >
          {icon}
        </div>
        <span
          className={`text-xs font-medium transition-colors ${
            isSelected ? "text-foreground sm:text-primary sm:font-semibold" : "text-foreground"
          }`}
        >
          {label}
        </span>
      </div>
      <span
        className={`hidden font-mono text-[10px] transition-opacity sm:inline ${
          isSelected ? "text-primary opacity-100" : "text-muted opacity-0 group-hover:opacity-100"
        }`}
      >
        ↵
      </span>
    </button>
  )
}

export function PaletteItemAction({
  item,
  query,
  isSelected,
  onClick,
}: {
  item: MediaItem
  query: string
  isSelected: boolean
  onClick: () => void
}) {
  const ref = useAutoScroll(isSelected)

  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      className={`group flex w-full cursor-pointer items-center justify-between rounded-lg border p-2.5 text-left transition-colors ${
        isSelected
          ? "border-transparent hover:bg-surface-elevated/70 sm:bg-surface-elevated sm:border-primary/40 sm:shadow-xs"
          : "hover:bg-surface-elevated/70 border-transparent"
      }`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="bg-surface-elevated border-border relative flex h-14 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md border">
          {item.cover_url ? (
            <Image
              src={item.cover_url}
              alt={item.title}
              fill
              sizes="40px"
              className="object-cover"
              unoptimized
            />
          ) : (
            <span className="text-primary">
              {item.type === "series" ? (
                <TvIcon sx={{ fontSize: 20 }} />
              ) : item.type === "book" ? (
                <MenuBookIcon sx={{ fontSize: 20 }} />
              ) : item.type === "recipe" ? (
                <RestaurantMenuIcon sx={{ fontSize: 20 }} />
              ) : (
                <MovieIcon sx={{ fontSize: 20 }} />
              )}
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3
              className={`truncate text-sm font-medium transition-colors ${
                isSelected
                  ? "text-foreground group-hover:text-primary sm:text-primary sm:font-semibold"
                  : "text-foreground group-hover:text-primary"
              }`}
            >
              {highlightMatch(item.title, query)}
            </h3>
            <span
              className={`inline-flex h-4 shrink-0 items-center justify-center rounded border px-1.5 text-[9px] leading-none font-semibold tracking-wider ${
                TYPE_COLORS[item.type] ?? "bg-primary/10 text-primary border-primary/20"
              }`}
            >
              {TYPE_LABELS[item.type]}
            </span>
            {item.is_favorite && (
              <VaultTooltip label="Favorite" placement="top">
                <FavoriteIcon sx={{ fontSize: 13 }} className="text-primary shrink-0" />
              </VaultTooltip>
            )}
          </div>

          <div className="text-muted mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px]">
            {item.release_year && <span>{item.release_year}</span>}
            {(item.author || item.director) && (
              <span className="max-w-[140px] truncate sm:max-w-[200px]">
                {item.author || item.director}
              </span>
            )}
            {item.status && (
              <>
                <span className="opacity-40">•</span>
                <span
                  className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] leading-none font-medium ${STATUS_COLORS[item.status]}`}
                >
                  {STATUS_LABELS[item.status]}
                </span>
              </>
            )}
            {item.user_rating != null && (
              <>
                <span className="opacity-40">•</span>
                <span className="text-primary inline-flex items-center gap-0.5 text-[10px] font-semibold">
                  <StarIcon sx={{ fontSize: 11 }} />
                  <span>{item.user_rating}</span>
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="hidden shrink-0 pl-2 sm:block">
        <span
          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[10px] transition-all ${
            isSelected
              ? "bg-primary/10 text-primary border-primary/25 border opacity-100"
              : "text-muted opacity-0 group-hover:opacity-100"
          }`}
        >
          <span>Open</span>
          <span>↵</span>
        </span>
      </div>
    </button>
  )
}
