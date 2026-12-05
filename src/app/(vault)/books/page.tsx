/**
 * Books gallery — server-fetched list rendered in a TabbedDashboard
 * with tabs for Reading, Want to Read, Read, and Other.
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
 * Metadata configuration for the books gallery page.
 */
export const metadata: Metadata = {
  title: "Books",
  description: "Book collection in the vault.",
}

/**
 * Server component that fetches the list of books and renders them in a TabbedDashboard.
 */
async function BooksList() {
  /**
   * The complete list of books fetched from the media service.
   */
  const books = await getMediaList({
    type: "book",
    sortBy: "date_added",
    sortOrder: "desc",
    columns: LIST_COLUMNS,
  })
  return (
    <TabbedDashboard
      type="book"
      items={books}
      title="Books"
      accent="reading log"
      description="Reading list & session notes."
    />
  )
}

/**
 * Renders the Books gallery page, wrapping the book list in a Suspense boundary with a skeleton fallback.
 */
export default async function BooksPage() {
  const cookieStore = await cookies()
  const savedView = cookieStore.get("vault-view-book")?.value
  const initialViewMode = savedView === "list" ? "list" : "shelf"

  return (
    <div>
      <Suspense
        fallback={
          <TabbedDashboardLoading
            type="book"
            title="Books"
            accent="reading log"
            description="Reading list & session notes."
            initialViewMode={initialViewMode}
          />
        }
      >
        <BooksList />
      </Suspense>
    </div>
  )
}
