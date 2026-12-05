/**
 * Invisible background component that automatically keeps TV series data
 * up-to-date without the user having to do anything manually.
 * Mounted once inside VaultLayout; renders nothing to the DOM.
 *
 * @packageDocumentation
 */
"use client"

import { useEffect, useRef } from "react"

const AUTO_SYNC_KEY = "vault-last-auto-sync"
const AUTO_SYNC_COOLDOWN_MS = 12 * 60 * 60 * 1000

/**
 * Fires a single request to the cron sync endpoint 3 seconds after the page loads,
 * at most once every 12 hours per browser.
 */
export function AutoSyncTrigger() {
  const hasTriggered = useRef(false)

  useEffect(() => {
    if (hasTriggered.current) return
    hasTriggered.current = true

    try {
      const last = Number(localStorage.getItem(AUTO_SYNC_KEY) || "0")
      if (Date.now() - last < AUTO_SYNC_COOLDOWN_MS) return
    } catch {
      // ignore storage errors
    }

    // Wait a few seconds so it doesn't block initial page load performance
    const timer = setTimeout(async () => {
      try {
        try {
          localStorage.setItem(AUTO_SYNC_KEY, String(Date.now()))
        } catch {
          // ignore storage errors
        }
        const res = await fetch("/api/cron/sync-series", {
          headers: { "x-internal-sync": "true" },
        })
        const contentType = res.headers.get("content-type")
        if (!res.ok || !contentType?.includes("application/json")) {
          return
        }
        const data = await res.json()
        if (
          data?.success &&
          data?.message?.includes("Synced") &&
          !data.message.includes("Synced 0")
        ) {
          console.log("[AutoSync]", data.message)
        }
      } catch (err) {
        console.error("[AutoSync] Failed:", err)
      }
    }, 3000)

    return () => clearTimeout(timer)
  }, [])

  return null // Invisible component — no DOM output
}
