/**
 * Floating button that returns the viewport to the top after scrolling.
 *
 * @packageDocumentation
 */
"use client"

import { useEffect, useState } from "react"
import { VaultTooltip } from "@/components/ui/VaultTooltip"
import KeyboardArrowUpIcon from "@mui/icons-material/KeyboardArrowUp"

/**
 * Shows a subtle back-to-top button after scrolling down the page.
 */
export function BackToTopButton() {
  const [isVisible, setIsVisible] = useState(false)

  useEffect(() => {
    const updateVisibility = () => {
      setIsVisible(window.scrollY > 500)
    }

    updateVisibility()
    window.addEventListener("scroll", updateVisibility, { passive: true })
    return () => window.removeEventListener("scroll", updateVisibility)
  }, [])

  return (
    <VaultTooltip label="Back to top" enabled={isVisible} placement="left">
      <button
        type="button"
        onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        className={`border-border bg-surface/95 text-muted hover:text-foreground hover:border-primary/40 fixed right-4 bottom-20 z-40 flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border shadow-md backdrop-blur-md transition-all active:scale-95 md:bottom-24 lg:right-5 lg:bottom-5 ${
          isVisible
            ? "pointer-events-auto translate-y-0 opacity-100"
            : "pointer-events-none translate-y-2 opacity-0"
        }`}
        aria-label="Back to top"
        tabIndex={isVisible ? 0 : -1}
      >
        <KeyboardArrowUpIcon fontSize="small" />
      </button>
    </VaultTooltip>
  )
}
