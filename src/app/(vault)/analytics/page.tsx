/**
 * Analytics dashboard — fetches vault-wide data on the server and passes it
 * to AnalyticsCharts for rendering charts (library breakdown, status distribution,
 * time invested) and the Vault Wrapped launcher.
 *
 * @packageDocumentation
 */
import { Suspense, ViewTransition } from "react"
import type { Metadata } from "next"
import { getAnalyticsData } from "@/lib/services/mediaService"
import { AnalyticsCharts } from "@/components/analytics/AnalyticsCharts"
import { PageHeader } from "@/components/layout/PageHeader"
import { AnalyticsSkeleton } from "@/components/ui/Skeleton"

/**
 * Metadata configuration for the analytics dashboard page.
 */
export const metadata: Metadata = {
  title: "Analytics",
  description: "Visualize media consumption.",
}

/**
 * Server component that fetches vault-wide analytics data and renders the analytics charts.
 */
async function AnalyticsContent() {
  /**
   * Vault-wide analytics data fetched from the media service.
   */
  const data = await getAnalyticsData()
  return (
    <ViewTransition enter="vault-content" default="none">
      <AnalyticsCharts data={data} />
    </ViewTransition>
  )
}

/**
 * Renders the Analytics dashboard page, displaying a header and wrapping the chart content in a Suspense boundary.
 */
export default function AnalyticsPage() {
  return (
    <div className="space-y-8">
      <PageHeader
        title="Analytics"
        accent="stats & time"
        description="Vault breakdown and time logged across my collection."
      />

      <Suspense fallback={<AnalyticsSkeleton />}>
        <AnalyticsContent />
      </Suspense>
    </div>
  )
}
