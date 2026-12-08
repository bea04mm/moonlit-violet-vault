/**
 * Custom touch pull-to-refresh indicator styled in the vault's violet palette,
 * replacing the browser's native overscroll spinner.
 *
 * @packageDocumentation
 */
"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import SyncIcon from "@mui/icons-material/Sync"

const THRESHOLD = 72
const MAX_PULL = 110

export function PullToRefresh() {
  const router = useRouter()
  const [pullY, setPullY] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const startYRef = useRef<number | null>(null)
  const pullYRef = useRef(0)

  useEffect(() => {
    const onTouchStart = (e: TouchEvent) => {
      if (refreshing || window.scrollY > 0 || e.touches.length !== 1) return
      startYRef.current = e.touches[0].clientY
    }

    const onTouchMove = (e: TouchEvent) => {
      if (startYRef.current === null || refreshing) return
      if (window.scrollY > 0) {
        startYRef.current = null
        pullYRef.current = 0
        setPullY(0)
        return
      }
      const delta = e.touches[0].clientY - startYRef.current
      if (delta > 8) {
        const damped = Math.min(MAX_PULL, (delta - 8) * 0.5)
        pullYRef.current = damped
        setPullY(damped)
      } else {
        pullYRef.current = 0
        setPullY(0)
      }
    }

    const onTouchEnd = () => {
      if (startYRef.current === null) return
      const pulled = pullYRef.current
      startYRef.current = null
      pullYRef.current = 0

      if (pulled >= THRESHOLD && !refreshing) {
        setRefreshing(true)
        setPullY(52)
        router.refresh()
        setTimeout(() => {
          setRefreshing(false)
          setPullY(0)
        }, 700)
      } else {
        setPullY(0)
      }
    }

    window.addEventListener("touchstart", onTouchStart, { passive: true })
    window.addEventListener("touchmove", onTouchMove, { passive: true })
    window.addEventListener("touchend", onTouchEnd, { passive: true })
    window.addEventListener("touchcancel", onTouchEnd, { passive: true })
    return () => {
      window.removeEventListener("touchstart", onTouchStart)
      window.removeEventListener("touchmove", onTouchMove)
      window.removeEventListener("touchend", onTouchEnd)
      window.removeEventListener("touchcancel", onTouchEnd)
    }
  }, [refreshing, router])

  if (pullY <= 0 && !refreshing) return null

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center transition-transform duration-150"
      style={{ transform: `translateY(${Math.max(12, pullY - 24)}px)` }}
    >
      <div className="bg-surface border-primary/40 text-primary flex h-10 w-10 items-center justify-center rounded-full border shadow-lg">
        <SyncIcon
          sx={{ fontSize: 20 }}
          className={refreshing ? "animate-spin" : ""}
          style={
            refreshing
              ? undefined
              : { transform: `rotate(${Math.round((pullY / THRESHOLD) * 240)}deg)` }
          }
        />
      </div>
    </div>
  )
}
