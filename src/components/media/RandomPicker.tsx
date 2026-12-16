/**
 * Random backlog picker modal & global shake-to-pick listener.
 * Selects a random Movie (Want to Watch), Series (Want to Watch), or Book (Want to Read)
 * from the user's vault with type & length filters (persisted in localStorage) via button tap or mobile shake gesture.
 * The motion-sensor grant is also persisted so shake-to-pick stays enabled across app launches.
 *
 * @packageDocumentation
 */
"use client"

import { useState, useEffect, useCallback, useMemo, useRef, useSyncExternalStore } from "react"
import { createPortal } from "react-dom"
import Image from "next/image"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import CasinoIcon from "@mui/icons-material/Casino"
import CloseIcon from "@mui/icons-material/Close"
import PlayArrowIcon from "@mui/icons-material/PlayArrow"
import MenuBookIcon from "@mui/icons-material/MenuBook"
import OpenInNewIcon from "@mui/icons-material/OpenInNew"
import VibrationIcon from "@mui/icons-material/Vibration"
import { toast } from "sonner"
import { getAllMediaAction, updateMediaProgress } from "@/lib/actions/mediaActions"
import type { MediaItem } from "@/lib/supabase/database.types"
import { TYPE_COLORS, TYPE_LABELS } from "@/lib/constants"
import { getCoverPlaceholder, getOptimizedCoverUrl } from "@/lib/utils/formatters"
import { VaultTooltip } from "@/components/ui/VaultTooltip"
import { Skeleton } from "@/components/ui/Skeleton"
import {
  type DeviceMotionEventWithPermission, type FilterType, type LengthFilter, type PickableType,
  FILTER_OPTIONS, LENGTH_OPTIONS, ROUTE_PATH, SHAKE_COOLDOWN_MS, SHAKE_DELTA_THRESHOLD,
  filterPool, formatItemMeta, getDefaultFilter, getLengthCounts, getTypeCounts,
  isEligibleBacklogItem, pickRandomItem, readSavedPrefs, savePrefs,
} from "@/lib/utils/randomPickerUtils"

const emptySubscribe = () => () => {}
const MOTION_GRANTED_KEY = "random-picker-motion-granted"

/**
 * Renders the "Pick for me" header button, listens for phone shakes globally,
 * and displays a portal modal with a random Want-to-Watch / Want-to-Read suggestion.
 */
export function RandomPicker() {
  const pathname = usePathname()
  const router = useRouter()
  const isMounted = useSyncExternalStore(emptySubscribe, () => true, () => false)

  const [isOpen, setIsOpen] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [isStarting, setIsStarting] = useState(false)
  const [backlog, setBacklog] = useState<MediaItem[]>([])
  const [filter, setFilter] = useState<FilterType>(() => getDefaultFilter(pathname))
  const [lengthFilter, setLengthFilter] = useState<LengthFilter>("any")
  const [picked, setPicked] = useState<MediaItem | null>(null)
  // Remember the grant so Android doesn't ask again on every app launch
  const [motionGranted, setMotionGranted] = useState(
    () => typeof window !== "undefined" && localStorage.getItem(MOTION_GRANTED_KEY) === "1"
  )

  const isTouchDevice = useSyncExternalStore(
    emptySubscribe,
    () => window.matchMedia("(hover: none) and (pointer: coarse)").matches,
    () => false
  )
  const needsMotionPermission =
    useSyncExternalStore(
      emptySubscribe,
      () => {
        const dme = window.DeviceMotionEvent as unknown as
          | DeviceMotionEventWithPermission
          | undefined
        return Boolean(dme && typeof dme.requestPermission === "function")
      },
      () => false
    ) && !motionGranted

  const lastAccelRef = useRef<{ x: number; y: number; z: number } | null>(null)
  const lastShakeAtRef = useRef(0)
  const isOpenRef = useRef(isOpen)
  const pickedIdRef = useRef<string | undefined>(undefined)

  useEffect(() => { isOpenRef.current = isOpen }, [isOpen])
  useEffect(() => { pickedIdRef.current = picked?.id }, [picked])

  const loadAndPick = useCallback(async (targetType: FilterType, targetLength: LengthFilter) => {
    setIsLoading(true)
    try {
      const all = await getAllMediaAction()
      const eligible = all.filter(isEligibleBacklogItem)
      setBacklog(eligible)
      setPicked(pickRandomItem(filterPool(eligible, targetType, targetLength), pickedIdRef.current))
    } catch {
      toast.error("Could not load your watchlist or reading list.")
    } finally {
      setIsLoading(false)
    }
  }, [])

  const filteredPool = useMemo(
    () => filterPool(backlog, filter, lengthFilter),
    [backlog, filter, lengthFilter]
  )

  const rollFromCacheOrLoad = useCallback(
    (nextType?: FilterType, nextLength?: LengthFilter) => {
      const activeType = nextType ?? filter
      const activeLength = nextLength ?? lengthFilter
      if (backlog.length > 0) {
        setPicked(pickRandomItem(filterPool(backlog, activeType, activeLength), pickedIdRef.current))
      }
      void loadAndPick(activeType, activeLength)
    },
    [backlog, filter, lengthFilter, loadAndPick]
  )

  const handleOpen = useCallback(() => {
    const prefs = readSavedPrefs(pathname)
    setFilter(prefs.type)
    setLengthFilter(prefs.length)
    setIsOpen(true)
    if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(30)
    rollFromCacheOrLoad(prefs.type, prefs.length)
  }, [pathname, rollFromCacheOrLoad])

  const handleRollAgain = useCallback(() => {
    if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(30)
    if (backlog.length > 0) {
      setPicked(pickRandomItem(filteredPool, picked?.id))
    } else {
      void loadAndPick(filter, lengthFilter)
    }
  }, [backlog.length, filter, filteredPool, lengthFilter, loadAndPick, picked?.id])

  const handleFilterChange = (next: FilterType) => {
    setFilter(next)
    savePrefs(next, lengthFilter)
    setPicked(pickRandomItem(filterPool(backlog, next, lengthFilter)))
  }

  const handleLengthChange = (next: LengthFilter) => {
    setLengthFilter(next)
    savePrefs(filter, next)
    setPicked(pickRandomItem(filterPool(backlog, filter, next)))
  }

  const handleStartNow = async () => {
    if (!picked || isStarting) return
    setIsStarting(true)
    const nextStatus = picked.type === "book" ? "reading" : "watching"
    try {
      await updateMediaProgress(picked.id, { status: nextStatus })
      setBacklog((prev) => prev.filter((item) => item.id !== picked.id))
      toast.success(
        `Moved "${picked.title}" to ${picked.type === "book" ? "Reading" : "Watching"}`
      )
      setIsOpen(false)
      router.refresh()
    } catch {
      toast.error("Failed to update status.")
    } finally {
      setIsStarting(false)
    }
  }

  const requestShakePermission = async () => {
    const dme = window.DeviceMotionEvent as unknown as DeviceMotionEventWithPermission | undefined
    if (!dme?.requestPermission) return
    try {
      const result = await dme.requestPermission()
      if (result === "granted") {
        localStorage.setItem(MOTION_GRANTED_KEY, "1")
        setMotionGranted(true)
        toast.success("Shake-to-pick enabled! Shake your phone anytime.")
      } else {
        toast.error("Motion permission was denied.")
      }
    } catch {
      toast.error("Could not enable motion sensors.")
    }
  }

  useEffect(() => {
    if (needsMotionPermission) return
    const onDeviceMotion = (event: DeviceMotionEvent) => {
      const acc = event.accelerationIncludingGravity ?? event.acceleration
      if (!acc || acc.x === null || acc.y === null || acc.z === null) return
      const prev = lastAccelRef.current
      lastAccelRef.current = { x: acc.x, y: acc.y, z: acc.z }
      if (!prev) return
      const delta = Math.abs(acc.x - prev.x) + Math.abs(acc.y - prev.y) + Math.abs(acc.z - prev.z)
      const now = Date.now()
      if (delta > SHAKE_DELTA_THRESHOLD && now - lastShakeAtRef.current > SHAKE_COOLDOWN_MS) {
        lastShakeAtRef.current = now
        if (isOpenRef.current) handleRollAgain()
        else handleOpen()
      }
    }
    window.addEventListener("devicemotion", onDeviceMotion)
    return () => window.removeEventListener("devicemotion", onDeviceMotion)
  }, [needsMotionPermission, motionGranted, handleOpen, handleRollAgain])

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [isOpen])

  const counts = useMemo(() => getTypeCounts(backlog, lengthFilter), [backlog, lengthFilter])
  const lengthCounts = useMemo(() => getLengthCounts(backlog, filter), [backlog, filter])
  const coverSrc = picked
    ? getOptimizedCoverUrl(picked.cover_url) || getCoverPlaceholder(picked.title)
    : ""
  const pickedHref = picked ? `/${ROUTE_PATH[picked.type as PickableType]}/${picked.id}` : ""
  const pickedMeta = picked ? formatItemMeta(picked) : ""

  return (
    <>
      <VaultTooltip
        label={isTouchDevice ? "Pick something for me (or shake phone)" : "Pick something for me"}
        placement="bottom"
      >
        <button
          type="button"
          onClick={handleOpen}
          aria-label="Pick something to watch or read"
          className="bg-surface/70 hover:bg-surface border-border hover:border-primary/40 text-muted hover:text-primary flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border shadow-2xs transition-colors sm:w-auto sm:gap-1.5 sm:px-2.5"
        >
          <CasinoIcon sx={{ fontSize: 17 }} />
          <span className="hidden text-xs font-medium xl:inline">Pick</span>
        </button>
      </VaultTooltip>

      {isOpen &&
        isMounted &&
        createPortal(
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsOpen(false)
            }}
            className="animate-fade-in fixed inset-0 z-150 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm dark:bg-black/75"
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="random-picker-title"
              className="bg-surface-elevated border-border animate-slide-up flex w-full max-w-md flex-col gap-4 rounded-2xl border p-5 shadow-2xl"
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-baseline gap-2">
                    <h2
                      id="random-picker-title"
                      className="font-display text-heading text-lg font-semibold tracking-tight"
                    >
                      Random Pick
                    </h2>
                    <span className="font-handwriting text-accent -rotate-1 text-xl leading-none select-none">
                      fate decides
                    </span>
                  </div>
                  <p className="text-muted mt-0.5 text-xs">
                    From your Want to Watch &amp; Want to Read lists
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Close random picker"
                  className="text-muted hover:text-foreground hover:bg-surface cursor-pointer rounded-lg p-1.5 transition-colors"
                >
                  <CloseIcon sx={{ fontSize: 18 }} />
                </button>
              </div>

              {/* Filter Pills */}
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter by media type">
                  {FILTER_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      role="tab"
                      aria-selected={filter === opt.id}
                      onClick={() => handleFilterChange(opt.id)}
                      className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                        filter === opt.id
                          ? "bg-primary text-primary-fg shadow-2xs"
                          : "bg-surface text-muted hover:text-foreground border-border border"
                      }`}
                    >
                      {opt.label}
                      {backlog.length > 0 && <span className="ml-1 opacity-75">({counts[opt.id]})</span>}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter by length">
                  {LENGTH_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      role="tab"
                      aria-selected={lengthFilter === opt.id}
                      onClick={() => handleLengthChange(opt.id)}
                      className={`cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                        lengthFilter === opt.id
                          ? "bg-accent/20 text-accent border-accent/40 border"
                          : "bg-surface/60 text-muted hover:text-foreground border-border-subtle border"
                      }`}
                    >
                      {opt.label}
                      {backlog.length > 0 && <span className="ml-1 opacity-70">({lengthCounts[opt.id]})</span>}
                    </button>
                  ))}
                </div>
              </div>

              {/* Picked Item Card */}
              {isLoading && !picked ? (
                <div className="border-border bg-surface flex gap-4 rounded-xl border p-3.5">
                  <Skeleton className="h-36 w-24 shrink-0 rounded-lg" />
                  <div className="flex-1 space-y-2.5 py-1">
                    <Skeleton className="h-4 w-16 rounded-md" />
                    <Skeleton className="h-5 w-4/5" />
                    <Skeleton className="h-3.5 w-3/5" />
                    <Skeleton className="h-12 w-full" />
                  </div>
                </div>
              ) : picked ? (
                <div className="border-border bg-surface flex gap-4 rounded-xl border p-3.5">
                  <Link
                    href={pickedHref}
                    onClick={() => setIsOpen(false)}
                    className="border-border-subtle relative h-36 w-24 shrink-0 overflow-hidden rounded-lg border shadow-sm transition-transform hover:scale-[1.02]"
                  >
                    <Image src={coverSrc} alt={picked.title} fill sizes="96px" className="object-cover" />
                  </Link>

                  <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${TYPE_COLORS[picked.type]}`}
                        >
                          {TYPE_LABELS[picked.type]}
                        </span>
                      </div>
                      <Link
                        href={pickedHref}
                        onClick={() => setIsOpen(false)}
                        className="font-display text-heading hover:text-primary line-clamp-2 block text-base font-semibold leading-snug transition-colors"
                      >
                        {picked.title}
                      </Link>
                      {pickedMeta && <p className="text-muted truncate text-[11px]">{pickedMeta}</p>}
                      {picked.genres && picked.genres.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {picked.genres.slice(0, 3).map((genre) => (
                            <span
                              key={genre}
                              className="bg-surface-elevated border-border-subtle text-muted rounded border px-1.5 py-0.5 text-[10px]"
                            >
                              {genre}
                            </span>
                          ))}
                        </div>
                      )}
                      {picked.synopsis && (
                        <p className="text-muted/90 line-clamp-3 pt-0.5 text-xs leading-relaxed">
                          {picked.synopsis}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="border-border bg-surface/60 rounded-xl border px-5 py-8 text-center">
                  <p className="font-handwriting text-accent text-2xl select-none">
                    nothing in this list yet
                  </p>
                  <p className="text-muted mt-1 text-xs">
                    Add movies, series, or books to Want to Watch / Want to Read to get random picks.
                  </p>
                </div>
              )}

              {/* Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2">
                  {picked && (
                    <>
                      <button
                        type="button"
                        onClick={handleStartNow}
                        disabled={isStarting}
                        className="bg-surface hover:bg-surface-hover border-border text-foreground flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors disabled:opacity-50"
                      >
                        {picked.type === "book" ? <MenuBookIcon sx={{ fontSize: 15 }} /> : <PlayArrowIcon sx={{ fontSize: 16 }} />}
                        <span>{picked.type === "book" ? "Start Reading" : "Start Watching"}</span>
                      </button>

                      <Link
                        href={pickedHref}
                        onClick={() => setIsOpen(false)}
                        className="border-border bg-surface hover:bg-surface-hover text-muted hover:text-foreground flex items-center gap-1 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors"
                      >
                        <span>Details</span>
                        <OpenInNewIcon sx={{ fontSize: 13 }} />
                      </Link>
                    </>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleRollAgain}
                  disabled={isLoading || filteredPool.length === 0}
                  className="bg-primary hover:bg-primary-hover text-primary-fg ml-auto flex cursor-pointer items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold shadow-sm transition-all active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <CasinoIcon sx={{ fontSize: 16 }} />
                  <span>{picked ? "Pick Another" : "Pick One"}</span>
                </button>
              </div>

              {/* Shake hint / iOS permission prompt (mobile/touch only) */}
              {isTouchDevice && (
                <div className="border-border-subtle text-muted flex items-center justify-center gap-1.5 border-t pt-3 text-[11px]">
                  <VibrationIcon sx={{ fontSize: 14 }} className="text-accent" />
                  {needsMotionPermission ? (
                    <button
                      type="button"
                      onClick={requestShakePermission}
                      className="text-primary hover:text-primary-hover cursor-pointer font-medium underline underline-offset-2"
                    >
                      Tap to enable shake-to-pick on your phone
                    </button>
                  ) : (
                    <span>Tip: Shake your phone anytime to roll a new pick</span>
                  )}
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  )
}
