/**
 * Data-access layer (Repository pattern) for the `media_items` Supabase table.
 * This is the only place in the codebase that talks directly to the database.
 * All server actions and service functions must go through this repository
 * instead of importing the Supabase client directly.
 *
 * Architecture:
 *   Pages/Components → mediaService → mediaRepository → Supabase
 *
 * @packageDocumentation
 */
import { createClient } from "@/lib/supabase/server"
import type { MediaItem, MediaType, MediaStatus } from "@/lib/supabase/database.types"

/**
 * Lightweight column projection for list views, search, and modals.
 * Excludes heavy blobs (`season_progress`, `synopsis`, `raw_source_data`, `ingredients`, `instructions`, `reading_sessions`, `user_notes`).
 */
export const LIST_COLUMNS =
  "id, type, title, original_title, tmdb_id, google_books_id, isbn, cover_url, genres, release_year, runtime_minutes, season_count, episode_count, author, director, status, user_rating, date_added, date_completed, ingestion_source, created_at, updated_at, is_favorite, pages_read, total_pages, episodes_seen, reading_time_minutes, last_synced_at, tmdb_status, next_episode_air_date, start_date, tags, sort_order, recipe_yield, prep_time_minutes, cook_time_minutes"

/**
 * Optional filter / sort / pagination parameters accepted by `findAll` and related queries.
 */
export interface MediaFilters {
  /**
   * Narrow results to a specific media type.
   */
  type?: MediaType
  /**
   * Narrow results to a specific status.
   */
  status?: MediaStatus
  /**
   * Full-text substring search across title, original_title, and author.
   */
  search?: string
  /**
   * Filter items that contain this genre string in their `genres` array.
   */
  genre?: string
  /**
   * When true, only return items marked as favourites.
   */
  isFavorite?: boolean
  /**
   * Column to sort by. Defaults to "date_added".
   */
  sortBy?: "date_added" | "release_year" | "user_rating" | "title"
  /**
   * Sort direction. Defaults to "desc".
   */
  sortOrder?: "asc" | "desc"
  /**
   * Maximum number of rows to return.
   */
  limit?: number
  /**
   * Number of rows to skip (for pagination).
   */
  offset?: number
  /**
   * Optional comma-separated column projection (defaults to "*").
   */
  columns?: string
}

/**
 * Typed interface for the media repository.
 * Swap the implementation (e.g. for testing) by providing a mock that satisfies this shape.
 */
export interface MediaRepository {
  findAll(filters?: MediaFilters): Promise<MediaItem[]>
  findById(id: string): Promise<MediaItem | null>
  findByType(type: MediaType, filters?: Omit<MediaFilters, "type">): Promise<MediaItem[]>
  count(filters?: MediaFilters): Promise<number>
  insert(item: Partial<MediaItem>): Promise<MediaItem>
  /**
   * Inserts multiple media items into the database in a single batch operation.
   *
   * @param items - Array of partial media item objects to insert.
   * @returns Array of created MediaItem records with database IDs.
   */
  batchInsert(items: Partial<MediaItem>[]): Promise<MediaItem[]>
  update(id: string, updates: Partial<MediaItem>): Promise<void>
  delete(id: string): Promise<void>
}

/**
 * Data access layer — single source of truth for all media_items queries.
 * All database interactions live here; never import Supabase directly in pages/components.
 */
export async function getMediaRepository(): Promise<MediaRepository> {
  /**
   * The server-side Supabase client instance.
   */
  const supabase = await createClient()

  /**
   * Helper function to construct a query builder based on provided filters.
   */
  function buildQuery(filters?: MediaFilters) {
    /**
     * The initial Supabase query fetching requested columns from the media_items table.
     */
    let query = supabase.from("media_items").select(filters?.columns ?? "*")

    if (filters?.type) query = query.eq("type", filters.type)
    if (filters?.status) query = query.eq("status", filters.status)
    if (filters?.genre) query = query.contains("genres", [filters.genre])
    if (filters?.isFavorite !== undefined) query = query.eq("is_favorite", filters.isFavorite)
    if (filters?.search) {
      query = query.or(
        `title.ilike.%${filters.search}%,original_title.ilike.%${filters.search}%,author.ilike.%${filters.search}%`
      )
    }

    /**
     * The column to sort the results by, defaulting to "date_added".
     */
    const sortBy = filters?.sortBy ?? "date_added"
    /**
     * Boolean flag indicating whether the sort order is ascending.
     */
    const ascending = filters?.sortOrder === "asc"
    query = query.order(sortBy, { ascending, nullsFirst: false })

    if (filters?.limit) query = query.limit(filters.limit)
    if (filters?.offset)
      query = query.range(filters.offset, (filters.offset ?? 0) + (filters?.limit ?? 50) - 1)

    return query
  }

  /**
   * The media repository object implementing the data access layer interfaces.
   */
  const repo: MediaRepository = {
    async findAll(filters) {
      if (filters?.limit !== undefined || filters?.offset !== undefined) {
        const { data, error } = await buildQuery(filters)
        if (error) {
          console.warn(`[MediaRepository] findAll: ${error.message || JSON.stringify(error)}`)
          return []
        }
        return (data as MediaItem[]) ?? []
      }

      // Fetch in 1,000-row pages so Supabase's default row cap never truncates large vaults
      const all: MediaItem[] = []
      const PAGE_SIZE = 1000
      for (let from = 0; ; from += PAGE_SIZE) {
        const { data, error } = await buildQuery(filters).range(from, from + PAGE_SIZE - 1)
        if (error) {
          console.warn(`[MediaRepository] findAll: ${error.message || JSON.stringify(error)}`)
          break
        }
        const rows = (data as MediaItem[]) ?? []
        all.push(...rows)
        if (rows.length < PAGE_SIZE) break
      }
      return all
    },

    async findById(id) {
      const { data, error } = await supabase.from("media_items").select("*").eq("id", id).single()
      if (error && error.code !== "PGRST116") {
        console.warn(`[MediaRepository] findById: ${error.message || JSON.stringify(error)}`)
        return null
      }
      return (data as MediaItem | null) ?? null
    },

    async findByType(type, filters) {
      return repo.findAll({ ...filters, type })
    },

    async count(filters) {
      try {
        let query = supabase.from("media_items").select("*", { count: "exact", head: true })

        if (filters?.type) query = query.eq("type", filters.type)
        if (filters?.status) query = query.eq("status", filters.status)
        if (filters?.genre) query = query.contains("genres", [filters.genre])

        const { count, error } = await query
        if (error) {
          console.warn(`[MediaRepository] count: ${error.message || JSON.stringify(error)}`)
          return 0
        }
        return count ?? 0
      } catch (err) {
        console.warn("[MediaRepository] count error:", err)
        return 0
      }
    },

    async insert(item) {
      const { data, error } = await supabase
        .from("media_items")
        // @ts-expect-error Supabase insert types can be overly strict
        .insert(item)
        .select()
        .single()

      if (error) {
        throw new Error(`[MediaRepository] insert: ${error.message}`)
      }
      return data as MediaItem
    },

    async batchInsert(items) {
      if (!items.length) return []
      const { data, error } = await supabase
        .from("media_items")
        // @ts-expect-error Supabase insert types can be overly strict
        .insert(items)
        .select()

      if (error) {
        throw new Error(`[MediaRepository] batchInsert: ${error.message}`)
      }
      return (data as MediaItem[]) || []
    },

    async update(id, updates) {
      const { error } = await supabase
        .from("media_items")
        // @ts-expect-error Supabase update types can be overly strict with JSONb objects
        .update({ updated_at: new Date().toISOString(), ...updates })
        .eq("id", id)

      if (error) {
        throw new Error(`[MediaRepository] update: ${error.message}`)
      }
    },

    async delete(id) {
      const { error } = await supabase.from("media_items").delete().eq("id", id)

      if (error) {
        throw new Error(`[MediaRepository] delete: ${error.message}`)
      }
    },
  }

  return repo
}
