/**
 * Shared layout for all authenticated vault pages (the `(vault)` route group).
 * Renders: AutoSyncTrigger (background series sync), TopNav bar, main content area,
 * BackToTopButton, and the Sonner Toaster for notifications.
 *
 * @packageDocumentation
 */
import { TopNav } from "@/components/layout/TopNav"
import { AutoSyncTrigger } from "@/components/layout/AutoSyncTrigger"
import { BackToTopButton } from "@/components/layout/BackToTopButton"
import { PullToRefresh } from "@/components/layout/PullToRefresh"
import { Toaster } from "sonner"

export default function VaultLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-background min-h-screen">
      <AutoSyncTrigger />
      <PullToRefresh />
      <TopNav />
      <main className="mx-auto w-full max-w-7xl px-4 pt-6 pb-24 sm:px-6 sm:pt-8 md:pb-28 lg:px-8 lg:pb-16">
        {children}
      </main>
      <BackToTopButton />
      <Toaster
        position="bottom-right"
        mobileOffset={{ bottom: 80 }}
        toastOptions={{
          style: {
            background: "var(--color-surface)",
            border: "1px solid var(--color-border)",
            color: "var(--color-foreground)",
            borderRadius: "0.75rem",
          },
        }}
      />
    </div>
  )
}
