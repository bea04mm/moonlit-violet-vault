/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Server Actions for creating, updating, and deleting franchises and their checklist items.
 *
 * @packageDocumentation
 */
"use server"

import { revalidatePath } from "next/cache"
import { createClient } from "@/lib/supabase/server"
import { FranchiseItem, parseChecklistMarkdown } from "@/data/franchises/franchiseData"
import { resolveFranchiseMediaType } from "@/lib/utils/franchiseTitle"
import {
  normalizeTitle,
  loadFranchiseRow,
  persistFranchiseItems,
  mapRowToFranchiseSummary,
  type FranchiseSummary,
  type DiscoveredFranchiseTitle,
} from "./franchiseHelpers"

export type { FranchiseSummary, DiscoveredFranchiseTitle } from "./franchiseHelpers"

/**
 * Creates a franchise from user-provided Markdown or details and saves it to Supabase.
 */
export async function createFranchiseAction(params: {
  name: string
  shortName: string
  tagline?: string
  accentColor?: string
  markdown?: string
}): Promise<{
  success: boolean
  franchise?: FranchiseSummary
  itemCount?: number
  message: string
}> {
  try {
    const rawSlug = params.shortName
      .toLowerCase()
      .replace(/[^\w\s-]/g, "")
      .replace(/\s+/g, "-")
      .trim()
    const slug = rawSlug || `franchise-${Date.now()}`

    let items: FranchiseItem[] = []
    if (params.markdown?.trim()) {
      items = parseChecklistMarkdown(params.markdown, slug)
    }

    const supabase = await createClient()
    const { error } = await (supabase as any).from("franchises").upsert({
      id: slug,
      name: params.name,
      short_name: params.shortName,
      tagline: params.tagline?.trim() || null,
      accent_color: params.accentColor || "#8B6CE8",
      items,
      updated_at: new Date().toISOString(),
    })

    if (error) {
      throw new Error(error.message)
    }

    revalidatePath("/franchises")
    revalidatePath(`/franchises/${slug}`)

    return {
      success: true,
      franchise: {
        id: slug,
        name: params.name,
        shortName: params.shortName,
        tagline: params.tagline?.trim() || "",
        accentColor: params.accentColor || "#8B6CE8",
      },
      itemCount: items.length,
      message: `Created "${params.shortName}" franchise with ${items.length} titles.`,
    }
  } catch (err: any) {
    return {
      success: false,
      message: err.message || "Failed to create franchise.",
    }
  }
}

/**
 * Updates a franchise's metadata (name, shortName, tagline, accentColor) in Supabase.
 */
export async function updateFranchiseAction(params: {
  id: string
  name: string
  shortName: string
  tagline?: string
  accentColor?: string
}): Promise<{
  success: boolean
  franchise?: FranchiseSummary
  message: string
}> {
  const name = params.name.trim()
  const shortName = params.shortName.trim()
  const tagline = params.tagline?.trim() || ""
  const accentColor = params.accentColor || "#8B6CE8"

  if (!name || !shortName) {
    return { success: false, message: "Franchise name and short label are required." }
  }

  try {
    const supabase = await createClient()
    const { data, error } = await (supabase as any)
      .from("franchises")
      .update({
        name,
        short_name: shortName,
        tagline: tagline || null,
        accent_color: accentColor,
        updated_at: new Date().toISOString(),
      })
      .eq("id", params.id)
      .select("id, name, short_name, tagline, accent_color, items, created_at, updated_at")
      .single()

    if (error || !data) {
      throw new Error(error?.message || "Franchise not found.")
    }

    revalidatePath("/franchises")
    revalidatePath(`/franchises/${params.id}`)

    return {
      success: true,
      franchise: mapRowToFranchiseSummary(data),
      message: `Updated "${data.short_name}" franchise.`,
    }
  } catch (err: any) {
    return {
      success: false,
      message: err.message || "Failed to update franchise.",
    }
  }
}

/**
 * Deletes a franchise from Supabase.
 */
export async function deleteFranchiseAction(franchiseId: string): Promise<{
  success: boolean
  message: string
}> {
  try {
    const supabase = await createClient()
    const { error } = await (supabase as any).from("franchises").delete().eq("id", franchiseId)
    if (error) throw new Error(error.message)

    revalidatePath("/franchises")
    revalidatePath(`/franchises/${franchiseId}`)
    return { success: true, message: "Franchise deleted." }
  } catch (err: any) {
    return { success: false, message: err.message || "Failed to delete franchise." }
  }
}

/**
 * Saves (adds or edits) an individual title in a franchise's viewing checklist.
 * Persists the updated items list to Supabase.
 */
export async function saveFranchiseItemAction(params: {
  universe: string
  item: {
    id?: string
    title: string
    releaseDate: string
    year: number
    type: string
    era: string
    runtime: number
    watched?: boolean
  }
}): Promise<{
  success: boolean
  savedItem?: FranchiseItem
  message: string
}> {
  try {
    const supabase = await createClient()
    const existingRow = await loadFranchiseRow(supabase as any, params.universe)
    if (!existingRow) {
      return { success: false, message: "Franchise not found." }
    }

    const items: FranchiseItem[] = Array.isArray(existingRow.items)
      ? [...(existingRow.items as FranchiseItem[])]
      : []
    const shortName = existingRow.short_name || existingRow.name || params.universe

    // Either update existing item or append new item
    let savedItem: FranchiseItem

    if (params.item.id) {
      const existingIdx = items.findIndex((it) => it.id === params.item.id)
      if (existingIdx >= 0) {
        savedItem = {
          ...items[existingIdx],
          ...params.item,
          id: params.item.id,
          watched: params.item.watched ?? items[existingIdx].watched ?? false,
          isUpcoming: params.item.year >= 2026,
        }
        items[existingIdx] = savedItem
      } else {
        savedItem = {
          id: params.item.id,
          title: params.item.title,
          releaseDate: params.item.releaseDate,
          year: params.item.year,
          type: params.item.type,
          era: params.item.era,
          runtime: params.item.runtime,
          watched: params.item.watched ?? false,
          isUpcoming: params.item.year >= 2026,
        }
        items.push(savedItem)
      }
    } else {
      const newId = `${params.universe}-${Date.now().toString(36)}`
      savedItem = {
        id: newId,
        title: params.item.title,
        releaseDate: params.item.releaseDate,
        year: params.item.year,
        type: params.item.type,
        era: params.item.era,
        runtime: params.item.runtime,
        watched: params.item.watched ?? false,
        isUpcoming: params.item.year >= 2026,
      }
      items.push(savedItem)
    }

    await persistFranchiseItems(supabase as any, params.universe, items)

    return {
      success: true,
      savedItem,
      message: `Saved "${savedItem.title}" to ${shortName} checklist.`,
    }
  } catch (err: any) {
    console.error("[saveFranchiseItemAction] Error:", err)
    return {
      success: false,
      message: err.message || "Failed to save title.",
    }
  }
}

/**
 * Removes an individual title from a franchise's viewing checklist.
 * Persists the updated items list to Supabase.
 */
export async function deleteFranchiseItemAction(params: {
  universe: string
  itemId: string
}): Promise<{
  success: boolean
  message: string
}> {
  try {
    const supabase = await createClient()
    const existingRow = await loadFranchiseRow(supabase as any, params.universe)
    if (!existingRow) {
      return { success: false, message: "Franchise not found." }
    }

    const currentItems: FranchiseItem[] = Array.isArray(existingRow.items)
      ? (existingRow.items as FranchiseItem[])
      : []
    const items = currentItems.filter((it) => it.id !== params.itemId)

    if (items.length === currentItems.length) {
      return { success: false, message: "Title not found in checklist." }
    }

    await persistFranchiseItems(supabase as any, params.universe, items)

    return {
      success: true,
      message: "Removed title from checklist.",
    }
  } catch (err: any) {
    console.error("[deleteFranchiseItemAction] Error:", err)
    return {
      success: false,
      message: err.message || "Failed to remove title.",
    }
  }
}

/**
 * Appends multiple user-selected titles to an existing franchise checklist in one write.
 */
export async function addFranchiseItemsBatchAction(params: {
  universe: string
  items: DiscoveredFranchiseTitle[]
}): Promise<{
  success: boolean
  addedCount: number
  message: string
}> {
  try {
    const supabase = await createClient()
    const existingRow = await loadFranchiseRow(supabase as any, params.universe)
    if (!existingRow) {
      return { success: false, addedCount: 0, message: "Franchise not found." }
    }

    const currentItems: FranchiseItem[] = Array.isArray(existingRow.items)
      ? [...(existingRow.items as FranchiseItem[])]
      : []

    const existingKeys = new Set(
      currentItems.map((it) => `${resolveFranchiseMediaType(it.type)}:${normalizeTitle(it.title)}`)
    )

    const stamp = Date.now().toString(36)
    let addedCount = 0

    params.items.forEach((it, idx) => {
      const key = `${resolveFranchiseMediaType(it.type)}:${normalizeTitle(it.title)}`
      if (existingKeys.has(key)) return
      existingKeys.add(key)
      addedCount++
      currentItems.push({
        id: `${params.universe}-${stamp}-${idx}`,
        title: it.title,
        releaseDate: it.releaseDate,
        year: it.year,
        type: it.type,
        era: it.era,
        runtime: it.runtime,
        watched: false,
        isUpcoming: it.year >= 2026,
      })
    })

    if (addedCount > 0) {
      await persistFranchiseItems(supabase as any, params.universe, currentItems)
    }

    return {
      success: true,
      addedCount,
      message:
        addedCount > 0
          ? `Added ${addedCount} ${addedCount === 1 ? "title" : "titles"} to checklist.`
          : "All selected titles were already in the checklist.",
    }
  } catch (err: any) {
    console.error("[addFranchiseItemsBatchAction] Error:", err)
    return {
      success: false,
      addedCount: 0,
      message: err?.message || "Failed to add selected titles.",
    }
  }
}
