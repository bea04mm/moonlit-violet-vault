/**
 * Styled tooltip wrapper rendered via MUI Portal so tooltips float above scrollable rails and modals.
 * Suppresses focus/touch activation and hides via `@media (hover: none), (pointer: coarse)` so
 * tooltips never stick on phones or tablets.
 *
 * @packageDocumentation
 */
"use client"

import { useState } from "react"
import Tooltip, { type TooltipProps } from "@mui/material/Tooltip"

/**
 * Moonlit Violet Vault styled tooltip. Uses controlled open state so disabling `enabled`
 * immediately dismisses and resets the tooltip (preventing stuck tooltips around MUI Popovers/Selects).
 */
export function VaultTooltip({
  label,
  enabled = true,
  placement = "top",
  desktopOnly = false,
  children,
}: {
  label: string
  enabled?: boolean
  placement?: TooltipProps["placement"]
  desktopOnly?: boolean
  children: TooltipProps["children"]
}) {
  const [isOpen, setIsOpen] = useState(false)
  if (!enabled && isOpen) setIsOpen(false)

  return (
    <Tooltip
      title={enabled ? label : ""}
      open={enabled && isOpen}
      onOpen={(e) => {
        if (!enabled) return
        if (
          e.target instanceof Element &&
          (e.target.closest(".MuiPopover-root, [role='listbox'], [role='menu']") ||
            !e.target.matches(":hover"))
        ) {
          return
        }
        setIsOpen(true)
      }}
      onClose={() => setIsOpen(false)}
      placement={placement}
      enterDelay={150}
      enterNextDelay={50}
      disableInteractive
      disableTouchListener
      disableFocusListener
      slotProps={{
        popper: {
          sx: {
            ...(desktopOnly ? { display: { xs: "none", lg: "block" } } : {}),
            "@media (hover: none), (pointer: coarse)": { display: "none" },
            zIndex: 200,
          },
          modifiers: [{ name: "offset", options: { offset: [0, 6] } }],
        },
        tooltip: {
          sx: {
            margin: "0 !important",
            backgroundColor: "var(--color-surface-elevated)",
            color: "var(--color-foreground)",
            border: "1px solid var(--color-border)",
            boxShadow: "var(--shadow-card-hover)",
            borderRadius: "0.5rem",
            fontSize: "0.75rem",
            fontWeight: 500,
            lineHeight: 1.2,
            padding: "6px 10px",
          },
        },
      }}
    >
      {children}
    </Tooltip>
  )
}
