/**
 * TV Series gallery — server-fetched list with tabs:
 * Watching, To Watch, Waiting (caught-up series awaiting unaired/returning episodes), and Ended.
 *
 * @packageDocumentation
 */
import { Suspense } from "react"
import type { Metadata } from "next"
import { cookies } from "next/headers"
import { getMediaList } from "@/lib/services/mediaService"
import { LIST_COLUMNS } from "@/lib/repositories/mediaRepository"
import { TabbedDashboard, TabbedDashboardLoading } from "@/components/media/TabbedDashboard"

/**
 * Metadata configuration for the TV series gallery page.
 */
export const metadata: Metadata = {
  title: "Series",
  description: "TV series collection in the vault.",
}

/**
 * Server component that fetches the list of TV series and renders them in a TabbedDashboard.
 */
async function SeriesList() {
  /**
   * The complete list of TV series fetched from the media service.
   */
  const series = await getMediaList({
    type: "series",
    sortBy: "date_added",
    sortOrder: "desc",
    columns: `${LIST_COLUMNS}, season_progress`,
  })
  return (
    <TabbedDashboard
      type="series"
      items={series}
      title="Series"
      accent="tv & seasons"
      description="TV shows and seasonal trackers."
    />
  )
}

/**
 * Renders the TV Series gallery page, wrapping the series list in a Suspense boundary with a skeleton fallback.
 */
export default async function SeriesPage() {
  const cookieStore = await cookies()
  const savedView = cookieStore.get("vault-view-series")?.value
  const initialViewMode = savedView === "list" ? "list" : "shelf"

  return (
    <div>
      <Suspense
        fallback={
          <TabbedDashboardLoading
            type="series"
            title="Series"
            accent="tv & seasons"
            description="TV shows and seasonal trackers."
            initialViewMode={initialViewMode}
          />
        }
      >
        <SeriesList />
      </Suspense>
    </div>
  )
}
