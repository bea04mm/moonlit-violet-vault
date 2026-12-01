import type { MediaType } from "@/lib/supabase/database.types"

export function splitFranchiseTitle(name: string, shortName: string) {
  if (!name.toLowerCase().startsWith(shortName.toLowerCase())) return [name, ""] as const

  return [
    shortName,
    name.slice(shortName.length).replace(/^[\s:&—–-]+/, "").trim().toLowerCase(),
  ] as const
}

/**
 * Resolves a franchise checklist item's type label (e.g. "Film", "Season 1", "Novel")
 * into a Vault {@link MediaType}.
 */
export function resolveFranchiseMediaType(typeString: string): MediaType {
  const lower = typeString.toLowerCase()
  if (
    lower.includes("series") ||
    lower.includes("season") ||
    lower.includes("serial") ||
    lower.includes("show")
  ) {
    return "series"
  }
  if (
    lower.includes("book") ||
    lower.includes("novel") ||
    lower.includes("comic") ||
    lower.includes("manga") ||
    lower.includes("anthology")
  ) {
    return "book"
  }
  return "movie"
}
