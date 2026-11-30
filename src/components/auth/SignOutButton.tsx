/**
 * Interactive sign-out control that clears the Supabase session.
 *
 * @packageDocumentation
 */
"use client"

import { useRouter } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { VaultTooltip } from "@/components/ui/VaultTooltip"
import LogoutIcon from "@mui/icons-material/Logout"

/**
 * Renders either a compact header icon button or a full-width drawer row for signing out.
 */
export function SignOutButton({ variant = "icon" }: { variant?: "icon" | "row" }) {
  const router = useRouter()

  async function handleSignOut() {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push("/login")
  }

  if (variant === "row") {
    return (
      <button
        id="sign-out-btn"
        type="button"
        onClick={handleSignOut}
        className="text-muted group flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-lg border border-transparent px-2.5 text-[13px] font-medium transition-colors hover:border-rose-500/25 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400"
        aria-label="Sign out"
      >
        <LogoutIcon
          sx={{ fontSize: 18 }}
          className="text-muted shrink-0 transition-colors group-hover:text-rose-500 dark:group-hover:text-rose-400"
        />
        <span>Sign out</span>
      </button>
    )
  }

  return (
    <VaultTooltip label="Sign out" placement="bottom">
      <button
        id="sign-out-btn"
        type="button"
        onClick={handleSignOut}
        className="bg-surface/70 hover:bg-surface border-border text-muted flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border shadow-2xs transition-colors hover:border-rose-500/30 hover:text-rose-600 dark:hover:text-rose-400"
        aria-label="Sign out"
      >
        <LogoutIcon sx={{ fontSize: 16 }} />
      </button>
    </VaultTooltip>
  )
}
