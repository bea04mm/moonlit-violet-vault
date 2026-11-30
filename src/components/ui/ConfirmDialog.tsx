/**
 * Reusable portal confirmation dialog replacing native browser confirm alerts.
 *
 * @packageDocumentation
 */
"use client"

import { useEffect, useSyncExternalStore } from "react"
import { createPortal } from "react-dom"

export interface ConfirmDialogProps {
  isOpen: boolean
  title: string
  description: string
  confirmLabel?: string
  cancelLabel?: string
  tone?: "danger" | "default"
  isLoading?: boolean
  onConfirm: () => void
  onCancel: () => void
}

const emptySubscribe = () => () => {}

/**
 * Accessible confirmation modal rendered in `document.body` via React Portal.
 */
export function ConfirmDialog({
  isOpen,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "danger",
  isLoading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const isMounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  )

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isLoading) onCancel()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [isOpen, isLoading, onCancel])

  if (!isOpen || !isMounted) return null

  return createPortal(
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && !isLoading) onCancel()
      }}
      className="animate-fade-in fixed inset-0 z-150 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm dark:bg-black/75"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        className="bg-surface-elevated border-border flex w-full max-w-sm flex-col gap-4 rounded-xl border p-6 shadow-2xl"
      >
        <h2 id="confirm-dialog-title" className="text-heading text-base font-semibold tracking-tight">
          {title}
        </h2>
        <p className="text-muted text-xs leading-relaxed">{description}</p>
        <div className="mt-2 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={isLoading}
            className="border-border bg-surface text-muted hover:text-foreground cursor-pointer rounded-lg border px-3.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isLoading}
            className={`cursor-pointer rounded-lg border px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
              tone === "danger"
                ? "border-rose-500/30 bg-rose-600 hover:bg-rose-500"
                : "border-primary/30 bg-primary hover:bg-primary-hover"
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
