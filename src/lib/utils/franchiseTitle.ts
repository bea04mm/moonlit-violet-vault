export function splitFranchiseTitle(name: string, shortName: string) {
  if (!name.toLowerCase().startsWith(shortName.toLowerCase())) return [name, ""] as const

  return [
    shortName,
    name.slice(shortName.length).replace(/^[\s:&—–-]+/, "").trim().toLowerCase(),
  ] as const
}
