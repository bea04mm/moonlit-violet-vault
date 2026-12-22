/**
 * @module
 *
 * Live stopwatch component for tracking reading sessions with start, pause,
 * resume, discard, and finish controls. Timer state is persisted in
 * `localStorage` keyed by item ID so active or paused sessions survive reloads.
 */
"use client"

import { useState, useEffect } from "react"
import { VaultTooltip } from "@/components/ui/VaultTooltip"
import PlayArrowIcon from "@mui/icons-material/PlayArrow"
import PauseIcon from "@mui/icons-material/Pause"
import CheckIcon from "@mui/icons-material/Check"
import CloseIcon from "@mui/icons-material/Close"

/** Props for {@link ReadingTimer}. */
export interface ReadingTimerProps {
  /** UUID of the book being read — used as part of the localStorage key. */
  itemId: string
  /** Called when the user finishes a timed session (minimum 1 minute). */
  onStop: (minutes: number) => void
}

interface StoredTimerState {
  startedAt: number | null
  accumulatedMs: number
}

function readTimerState(key: string): StoredTimerState {
  if (typeof window === "undefined") return { startedAt: null, accumulatedMs: 0 }
  const raw = localStorage.getItem(key)
  if (!raw) return { startedAt: null, accumulatedMs: 0 }
  try {
    const parsed = JSON.parse(raw)
    if (typeof parsed === "number") return { startedAt: parsed, accumulatedMs: 0 }
    return {
      startedAt: typeof parsed.startedAt === "number" ? parsed.startedAt : null,
      accumulatedMs: typeof parsed.accumulatedMs === "number" ? parsed.accumulatedMs : 0,
    }
  } catch {
    const num = parseInt(raw, 10)
    return Number.isFinite(num) ? { startedAt: num, accumulatedMs: 0 } : { startedAt: null, accumulatedMs: 0 }
  }
}

const formatClock = (ms: number) => {
  const totalSeconds = Math.floor(ms / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const pad = (n: number) => n.toString().padStart(2, "0")
  return hours > 0 ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`
}

/**
 * Compact app-like reading stopwatch with Start, Pause/Resume, Finish, and Discard.
 */
export function ReadingTimer({ itemId, onStop }: ReadingTimerProps) {
  const storageKey = `reading_timer_start_${itemId}`
  const [timer, setTimer] = useState<StoredTimerState>(() => readTimerState(storageKey))
  const [now, setNow] = useState(() => Date.now())

  const isRunning = timer.startedAt !== null
  const isActive = isRunning || timer.accumulatedMs > 0
  const elapsedMs =
    timer.accumulatedMs + (timer.startedAt !== null ? Math.max(0, now - timer.startedAt) : 0)

  useEffect(() => {
    if (!isRunning) return
    const interval = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(interval)
  }, [isRunning])

  const saveTimer = (next: StoredTimerState) => {
    setTimer(next)
    setNow(Date.now())
    if (next.startedAt === null && next.accumulatedMs === 0) {
      localStorage.removeItem(storageKey)
    } else {
      localStorage.setItem(storageKey, JSON.stringify(next))
    }
  }

  const handleStartOrResume = () =>
    saveTimer({ startedAt: Date.now(), accumulatedMs: timer.accumulatedMs })

  const handlePause = () => {
    if (timer.startedAt === null) return
    saveTimer({
      startedAt: null,
      accumulatedMs: timer.accumulatedMs + Math.max(0, Date.now() - timer.startedAt),
    })
  }

  const handleFinish = () => {
    const finalMs =
      timer.accumulatedMs +
      (timer.startedAt !== null ? Math.max(0, Date.now() - timer.startedAt) : 0)
    const minutes = finalMs > 0 ? Math.max(1, Math.round(finalMs / 60000)) : 0
    saveTimer({ startedAt: null, accumulatedMs: 0 })
    if (minutes > 0) onStop(minutes)
  }

  const handleDiscard = () => saveTimer({ startedAt: null, accumulatedMs: 0 })

  if (!isActive) {
    return (
      <button
        type="button"
        onClick={handleStartOrResume}
        className="bg-primary hover:bg-primary-hover text-primary-fg inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1 rounded-lg px-3 text-xs font-semibold shadow-2xs transition-all active:scale-95 sm:w-auto"
      >
        <PlayArrowIcon sx={{ fontSize: 15 }} />
        Timer
      </button>
    )
  }

  return (
    <div className="bg-surface-elevated border-primary/30 flex h-8 w-full items-center gap-2 rounded-lg border px-2.5 sm:inline-flex sm:w-auto">
      <div className="flex items-center gap-2 pr-1">
        <span
          className={`h-2 w-2 rounded-full ${isRunning ? "bg-primary animate-pulse" : "bg-muted"}`}
        />
        <span className="text-foreground font-mono text-sm font-bold tabular-nums">
          {formatClock(elapsedMs)}
        </span>
        {!isRunning && <span className="text-muted text-[11px] font-medium">Paused</span>}
      </div>

      <div className="ml-auto flex items-center gap-1">
        <VaultTooltip label={isRunning ? "Pause timer" : "Resume timer"}>
          <button
            type="button"
            onClick={isRunning ? handlePause : handleStartOrResume}
            className="bg-surface border-border hover:border-primary/50 text-foreground hover:text-primary flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border transition-colors"
            aria-label={isRunning ? "Pause timer" : "Resume timer"}
          >
            {isRunning ? <PauseIcon sx={{ fontSize: 15 }} /> : <PlayArrowIcon sx={{ fontSize: 15 }} />}
          </button>
        </VaultTooltip>

        <button
          type="button"
          onClick={handleFinish}
          className="bg-primary hover:bg-primary-hover text-primary-fg inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition-colors"
        >
          <CheckIcon sx={{ fontSize: 14 }} />
          Finish
        </button>

        <VaultTooltip label="Discard timer">
          <button
            type="button"
            onClick={handleDiscard}
            className="text-muted hover:text-foreground hover:bg-surface flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg transition-colors"
            aria-label="Discard timer"
          >
            <CloseIcon sx={{ fontSize: 14 }} />
          </button>
        </VaultTooltip>
      </div>
    </div>
  )
}
