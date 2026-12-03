/**
 * @module
 *
 * Delete button with a confirmation dialog for removing media items from the vault.
 * Uses a React Portal for the confirmation overlay so it always renders above everything else.
 * After a successful deletion the user is redirected to the dashboard ("/").
 */
"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { deleteMediaFromVault } from "@/lib/actions/mediaActions"
import type { MediaType } from "@/lib/supabase/database.types"
import { toast } from "sonner"
import { VaultTooltip } from "@/components/ui/VaultTooltip"
import { ConfirmDialog } from "@/components/ui/ConfirmDialog"
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlined"

/**
 * Props accepted by the DeleteButton component.
 */
export interface DeleteButtonProps {
  /**
   * UUID of the media item to delete.
   */
  id: string
  /**
   * Type of the item (used for contextual messaging).
   */
  type: MediaType
}

/**
 * Renders a "Delete Item" button that opens a confirmation dialog.
 */
export function DeleteButton({ id, type }: DeleteButtonProps) {
  /**
   * Next.js router instance for handling client-side navigation.
   */
  const router = useRouter()
  const [isDeleting, setIsDeleting] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)

  /**
   * Prompts for confirmation and deletes the selected media item from the vault.
   */
  async function handleDelete() {
    setIsDeleting(true)
    try {
      await deleteMediaFromVault(id)
      toast.success("Item deleted from vault.")
      if (window.history.length > 1) {
        router.back()
      } else {
        router.push("/")
      }
    } catch (error) {
      console.error(error)
      toast.error("Failed to delete item.")
    } finally {
      setIsDeleting(false)
      setShowConfirm(false)
    }
  }

  return (
    <>
      <VaultTooltip label="Delete Item" enabled={!isDeleting} placement="top">
        <button
          type="button"
          onClick={() => setShowConfirm(true)}
          disabled={isDeleting}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-500 shadow-xs transition-all hover:bg-red-500/20 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
          aria-label="Delete Item"
        >
          <DeleteOutlineIcon sx={{ fontSize: 14 }} />
          <span>{isDeleting ? "Deleting..." : "Delete"}</span>
        </button>
      </VaultTooltip>

      <ConfirmDialog
        isOpen={showConfirm}
        title={`Delete ${type}?`}
        description={`Delete this ${type} from my vault? This action cannot be undone.`}
        confirmLabel={isDeleting ? "Deleting..." : "Yes, Delete"}
        isLoading={isDeleting}
        onCancel={() => setShowConfirm(false)}
        onConfirm={handleDelete}
      />
    </>
  )
}
