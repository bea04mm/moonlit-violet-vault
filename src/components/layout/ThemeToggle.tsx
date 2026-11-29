/**
 * Dark / light theme toggle button supporting compact header icon mode and drawer row mode.
 *
 * @packageDocumentation
 */
"use client"

import { useSyncExternalStore } from "react"
import { useTheme } from "@/lib/mui/MuiProvider"
import { VaultTooltip } from "@/components/ui/VaultTooltip"
import LightModeOutlinedIcon from "@mui/icons-material/LightModeOutlined"
import DarkModeOutlinedIcon from "@mui/icons-material/DarkModeOutlined"

const emptySubscribe = () => () => {}

/**
 * Toggles between Moonlit Night and Warm Paper Light theme modes.
 */
export function ThemeToggle({ variant = "icon" }: { variant?: "icon" | "row" }) {
  const { theme, toggleTheme } = useTheme()
  const isMounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  )

  const isRow = variant === "row"

  if (!isMounted) {
    return <div className={isRow ? "h-9 w-full rounded-lg" : "h-8 w-8 rounded-lg"} aria-hidden="true" />
  }

  const isDark = theme === "dark"
  const label = isDark ? "Light mode" : "Dark mode"
  const actionLabel = isDark ? "Switch to light mode" : "Switch to dark mode"
  const Icon = isDark ? LightModeOutlinedIcon : DarkModeOutlinedIcon

  if (isRow) {
    return (
      <button
        onClick={toggleTheme}
        type="button"
        aria-label={actionLabel}
        className="text-muted hover:text-foreground hover:bg-surface-elevated/70 group flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-lg border border-transparent px-2.5 text-[13px] font-medium transition-colors"
      >
        <Icon
          sx={{ fontSize: 18 }}
          className="text-muted group-hover:text-foreground shrink-0 transition-colors"
        />
        <span>{label}</span>
      </button>
    )
  }

  return (
    <VaultTooltip label={actionLabel} placement="bottom">
      <button
        onClick={toggleTheme}
        type="button"
        className="bg-surface/70 hover:bg-surface border-border hover:border-primary/40 text-muted hover:text-foreground flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border shadow-2xs transition-colors"
        aria-label={actionLabel}
      >
        <Icon sx={{ fontSize: 17 }} />
      </button>
    </VaultTooltip>
  )
}
