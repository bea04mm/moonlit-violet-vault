/**
 * Pure fuzzy-search and relevance-ranking helpers for the Vault Command Palette.
 * Normalizes accents/punctuation and supports Damerau-Levenshtein typo tolerance.
 *
 * @packageDocumentation
 */
import type { MediaItem } from "@/lib/supabase/database.types"

/**
 * Returns true if `a` and `b` are within `maxDist` Damerau-Levenshtein edits
 * (insertions, deletions, substitutions, or adjacent transpositions).
 */
export function isWithinEdits(a: string, b: string, maxDist: number): boolean {
  if (Math.abs(a.length - b.length) > maxDist) return false
  if (a === b) return true
  const m = a.length
  const n = b.length
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0))
  for (let i = 0; i <= m; i++) dp[i][0] = i
  for (let j = 0; j <= n; j++) dp[0][j] = j

  for (let i = 1; i <= m; i++) {
    let rowMin = maxDist + 1
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1)
      }
      dp[i][j] = val
      if (val < rowMin) rowMin = val
    }
    if (rowMin > maxDist) return false
  }
  return dp[m][n] <= maxDist
}

/**
 * Strips diacritics, lowercases, and normalizes punctuation to spaces for matching.
 */
export function normalizeSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

/**
 * Filters and ranks vault items against a query with exact, compact, and
 * Damerau-Levenshtein fuzzy matching across title, creator, year, genres, and tags.
 */
export function scoreAndFilterVaultItems(items: MediaItem[], query: string): MediaItem[] {
  const normQuery = normalizeSearch(query)
  if (!normQuery) return []
  const terms = normQuery.split(" ")
  const compactQuery = normQuery.replace(/\s+/g, "")

  const scored: { item: MediaItem; score: number }[] = []

  for (const item of items) {
    const normTitle = normalizeSearch(item.title)
    const normOrig = item.original_title ? normalizeSearch(item.original_title) : ""
    const normCreator = [item.author, item.director]
      .filter((x): x is string => Boolean(x))
      .map(normalizeSearch)
      .join(" ")
    const normMeta = [
      item.release_year ? String(item.release_year) : "",
      ...(item.genres ?? []).map(normalizeSearch),
      ...(item.tags ?? []).map(normalizeSearch),
    ]
      .filter(Boolean)
      .join(" ")

    const fullText = `${normTitle} ${normOrig} ${normCreator} ${normMeta}`
    const compactTitle = normTitle.replace(/\s+/g, "")
    const exactMatch =
      terms.every((t) => fullText.includes(t)) ||
      (compactQuery.length >= 3 && compactTitle.includes(compactQuery))

    let fuzzyMatch = false
    if (!exactMatch) {
      const words = `${normTitle} ${normOrig} ${normCreator}`.split(" ").filter(Boolean)
      fuzzyMatch = terms.every((t) => {
        if (fullText.includes(t)) return true
        if (t.length < 4) return false
        const maxDist = t.length >= 7 ? 2 : 1
        return words.some((w) => isWithinEdits(t, w, maxDist))
      })
    }

    if (!exactMatch && !fuzzyMatch) continue

    let score = 0
    if (normTitle === normQuery || compactTitle === compactQuery) score += 1000
    else if (normTitle.startsWith(normQuery)) score += 500
    else if (normTitle.includes(normQuery) || compactTitle.includes(compactQuery)) score += 250
    else if (terms.every((t) => normTitle.includes(t))) score += 150
    else if (fuzzyMatch) score += 60

    if (normOrig && normOrig.includes(normQuery)) score += 100
    if (normCreator && terms.every((t) => normCreator.includes(t))) score += 80
    if (item.is_favorite) score += 15
    if (item.user_rating) score += item.user_rating

    scored.push({ item, score })
  }

  scored.sort((a, b) => b.score - a.score)
  return scored.map((s) => s.item)
}
