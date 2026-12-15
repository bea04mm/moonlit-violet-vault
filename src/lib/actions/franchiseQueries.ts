/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Read-only Server Actions for loading franchise summaries, hub cards,
 * and checklist catalogs merged with live personal Vault state.
 *
 * @packageDocumentation
 */
"use server"

import { cache } from "react"
import { createClient } from "@/lib/supabase/server"
import { getMediaRepository } from "@/lib/repositories/mediaRepository"
import type { FranchiseItem } from "@/data/franchises/franchiseData"
import {
  FRANCHISE_VAULT_COLUMNS,
  loadFranchiseRow,
  mapRowToFranchiseSummary,
  buildVaultLookupMap,
  hydrateMatchedSeriesProgress,
  mergeCatalogWithVault,
  type FranchiseSummary,
  type FranchiseVaultItem,
} from "./franchiseHelpers"

export type { FranchiseSummary, FranchiseVaultItem } from "./franchiseHelpers"

const fetchAllFranchisesCached = cache(async (): Promise<FranchiseSummary[]> => {
  try {
    const supabase = await createClient()
    const { data, error } = await (supabase as any)
      .from("franchises")
      .select("id, name, short_name, tagline, accent_color, items, created_at, updated_at")
      .order("created_at", { ascending: false })

    if (error || !Array.isArray(data)) return []

    return data.map(mapRowToFranchiseSummary)
  } catch (err) {
    console.warn("[getAllFranchisesAction] Failed to load franchises:", err)
    return []
  }
})

/**
 * Loads all franchises from Supabase (deduplicated per server request).
 */
export async function getAllFranchisesAction(): Promise<FranchiseSummary[]> {
  return fetchAllFranchisesCached()
}

/**
 * Loads all franchises and lightweight Vault items in parallel, then selectively hydrates
 * `season_progress` only for matched franchise series for the Franchises hub.
 */
export async function getFranchisesHubData() {
  try {
    const [supabase, repo] = await Promise.all([createClient(), getMediaRepository()])
    const [{ data, error }, allVaultItems] = await Promise.all([
      (supabase as any)
        .from("franchises")
        .select("id, name, short_name, tagline, accent_color, items, created_at, updated_at")
        .order("created_at", { ascending: false }),
      repo.findAll({ columns: FRANCHISE_VAULT_COLUMNS }),
    ])

    if (error || !Array.isArray(data)) return []

    const vaultMap = buildVaultLookupMap(allVaultItems)
    const seenIds = new Set<string>()
    const seenNames = new Set<string>()

    const uniqueRows = data.filter((row: any) => {
      const nameKey = String(row.name || "")
        .trim()
        .toLowerCase()
      if (seenIds.has(row.id) || seenNames.has(nameKey)) return false
      seenIds.add(row.id)
      seenNames.add(nameKey)
      return true
    })

    const allCatalogItems: FranchiseItem[] = uniqueRows.flatMap((row: any) =>
      Array.isArray(row.items) ? row.items : []
    )
    await hydrateMatchedSeriesProgress(supabase, allCatalogItems, vaultMap)

    return uniqueRows.map((row: any) => {
        const summary = mapRowToFranchiseSummary(row)
        const catalogItems: FranchiseItem[] = Array.isArray(row.items) ? row.items : []
        const { items, inVaultCount } = mergeCatalogWithVault(catalogItems, vaultMap)
        return {
          ...summary,
          totalCount: items.length,
          inVaultCount,
          watchedCount: items.filter((i) => i.watched).length,
          totalMinutes: items.reduce((acc, i) => acc + (i.runtime || 0), 0),
          sampleCovers: items
            .filter((i) => Boolean(i.coverUrl))
            .slice(0, 4)
            .map((i) => i.coverUrl as string),
        }
      })
  } catch (err) {
    console.warn("[getFranchisesHubData] Failed:", err)
    return []
  }
}

/**
 * Loads the franchise catalog for the given universe, merges with lightweight Vault records,
 * and selectively hydrates `season_progress` for matched series.
 */
export async function getFranchiseItemsWithVault(universe: string): Promise<{
  items: FranchiseVaultItem[]
  inVaultCount: number
  totalCount: number
  franchiseInfo?: FranchiseSummary
}> {
  try {
    const [repo, supabase] = await Promise.all([getMediaRepository(), createClient()])
    const [allVaultItems, dbData] = await Promise.all([
      repo.findAll({ columns: FRANCHISE_VAULT_COLUMNS }),
      loadFranchiseRow(supabase, universe),
    ])

    if (!dbData) {
      return { items: [], inVaultCount: 0, totalCount: 0 }
    }

    const catalogItems: FranchiseItem[] = Array.isArray(dbData.items)
      ? (dbData.items as FranchiseItem[])
      : []
    const franchiseInfo: FranchiseSummary = {
      id: dbData.id,
      name: dbData.name,
      shortName: dbData.short_name || dbData.name,
      tagline: dbData.tagline || "",
      accentColor: dbData.accent_color || "#8B6CE8",
    }

    const vaultMap = buildVaultLookupMap(allVaultItems)
    await hydrateMatchedSeriesProgress(supabase, catalogItems, vaultMap)
    const { items, inVaultCount } = mergeCatalogWithVault(catalogItems, vaultMap)

    return {
      items,
      inVaultCount,
      totalCount: catalogItems.length,
      franchiseInfo,
    }
  } catch (error) {
    console.error("[getFranchiseItemsWithVault] Error:", error)
    return {
      items: [],
      inVaultCount: 0,
      totalCount: 0,
    }
  }
}
