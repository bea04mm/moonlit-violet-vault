/**
 * Movies gallery — server-fetched list rendered in a TabbedDashboard
 * with tabs for Want to Watch, Watching, Watched, and Other.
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
 * Metadata configuration for the movies gallery page.
 */
export const metadata: Metadata = {
  title: "Movies",
  description: "Movie collection in the vault.",
}

/**
 * Server component that fetches the list of movies and renders them in a TabbedDashboard.
 */
async function MoviesList() {
  /**
   * The complete list of movies fetched from the media service.
   */
  const movies = await getMediaList({
    type: "movie",
    sortBy: "date_added",
    sortOrder: "desc",
    columns: LIST_COLUMNS,
  })
  return (
    <TabbedDashboard
      type="movie"
      items={movies}
      title="Movies"
      accent="cinema log"
      description="Personal film collection & watchlist."
    />
  )
}

/**
 * Renders the Movies gallery page, wrapping the movie list in a Suspense boundary with a skeleton fallback.
 */
export default async function MoviesPage() {
  const cookieStore = await cookies()
  const savedView = cookieStore.get("vault-view-movie")?.value
  const initialViewMode = savedView === "list" ? "list" : "shelf"

  return (
    <div>
      <Suspense
        fallback={
          <TabbedDashboardLoading
            type="movie"
            title="Movies"
            accent="cinema log"
            description="Personal film collection & watchlist."
            initialViewMode={initialViewMode}
          />
        }
      >
        <MoviesList />
      </Suspense>
    </div>
  )
}
