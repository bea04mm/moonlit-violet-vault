/**
 * Pure CSV, JSON, and plain-text watchlist parsers plus status/type normalizers
 * and the JustWatch console extraction snippet used by `WatchlistTab`.
 *
 * @packageDocumentation
 */
import Papa from "papaparse"
import type {
  WatchlistImportItem,
  WatchlistPreviewItem,
} from "@/lib/actions/importActions"

export type WatchlistStatus = "want_to_watch" | "watching" | "watched"
export type WatchlistType = "movie" | "series" | "auto"
export type WatchlistPreviewRow = WatchlistPreviewItem & { checked: boolean }

export interface WatchlistSummary {
  inserted: number
  updated: number
  skipped: number
  skippedDetails: string[]
  failed: string[]
}

export const JUSTWATCH_SNIPPET = `(async()=>{const bad=/^(imdb|rotten tomatoes|tmdb|justwatch|metacritic)$/i,m=new Map(),cards=[...document.querySelectorAll('.title-card,.tv-show-tracking-card')],grab=(c,fb)=>{const t=[...c.querySelectorAll('img[alt]')].map(i=>i.alt.trim()).find(x=>x&&!bad.test(x));const h=c.querySelector('a[href]')?.getAttribute('href')||'';const txt=fb?(c.innerText||'').split(/\\n/).map(s=>s.trim()).find(s=>s&&!/^(\\d+(\\.\\d+)?%?$|TV$|Currently)/i.test(s))||'':'';const title=t||(fb&&h?decodeURIComponent(h.split('?')[0].split('/').filter(Boolean).pop()||'').replace(/-/g,' '):'')||txt;if(!title)return;const ep=(c.innerText||'').match(/\\bS(\\d+)\\s*E(\\d+)\\b/i);const ym=(c.innerText||'').match(/\\(((?:19|20)\\d{2})\\)/)||h.match(/(?:^|-)((?:19|20)\\d{2})(?:-|\\/|$)/);m.set(c,{title,type:h?(/\\/(tv-show|tv-shows|serie|series|serien|serier)\\//i.test(h)?'series':'movie'):(ep?'series':'auto'),...(ym?{year:+ym[1]}:{}),...(ep?{nextSeason:+ep[1],nextEpisode:+ep[2]}:{})})};for(let i=0;i<cards.length;i+=15){cards[i].scrollIntoView({block:'center'});await new Promise(r=>setTimeout(r,250));cards.forEach(c=>grab(c,false))}for(const c of cards.filter(x=>!m.has(x))){c.scrollIntoView({block:'center'});await new Promise(r=>setTimeout(r,300));grab(c,true)}window.__jw=JSON.stringify([...m.values()]);console.log('Collected '+m.size+' of '+cards.length+' titles! Now run: copy(window.__jw)')})()`

export function normalizeRowType(
  raw: unknown,
  fallback: WatchlistType
): WatchlistType {
  const val = String(raw ?? "").toLowerCase()
  if (val.includes("tv") || val.includes("series") || val.includes("show")) return "series"
  if (val.includes("movie") || val.includes("film")) return "movie"
  return fallback
}

export function normalizeRowStatus(
  raw: unknown,
  fallback: WatchlistStatus
): WatchlistStatus {
  const val = String(raw ?? "").toLowerCase()
  if (val.includes("watching") || val.includes("continue") || val.includes("progress")) {
    return "watching"
  }
  if (val.includes("watch") && !val.includes("want")) return "watched"
  if (val === "seen" || val === "true" || val === "completed" || val.includes("caught")) {
    return "watched"
  }
  if (val.includes("want") || val === "watchlist" || val === "false") return "want_to_watch"
  return fallback
}

export function parseWatchlistInput(
  raw: string,
  defaultStatus: WatchlistStatus,
  defaultType: WatchlistType
): WatchlistImportItem[] {
  const trimmed = raw.trim()
  if (!trimmed) return []

  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed)
      const list = Array.isArray(parsed) ? parsed : [parsed]
      return list
        .map((r: Record<string, unknown>) => {
          const title = String(r.title ?? r.Title ?? r.name ?? r.Name ?? "").trim()
          const yearRaw = Number(r.year ?? r.Year ?? r.release_year ?? 0)
          const ratingRaw = Number(r.rating ?? r.Rating ?? r.user_rating ?? 0)
          const nextSeasonRaw = Number(r.nextSeason ?? 0)
          const nextEpisodeRaw = Number(r.nextEpisode ?? 0)
          return {
            title,
            type: normalizeRowType(r.type ?? r.Type ?? r.media_type, defaultType),
            status: normalizeRowStatus(r.status ?? r.Status ?? r.watched, defaultStatus),
            year: yearRaw > 1800 ? yearRaw : undefined,
            rating: ratingRaw > 0 ? ratingRaw : undefined,
            nextSeason: nextSeasonRaw > 0 ? nextSeasonRaw : undefined,
            nextEpisode: nextEpisodeRaw > 0 ? nextEpisodeRaw : undefined,
          }
        })
        .filter((x) => x.title)
    } catch {
      // Fall through to CSV/plain-text parsing
    }
  }

  const firstLine = trimmed.split(/\r?\n/)[0] || ""
  if (firstLine.includes(",") && /title|name/i.test(firstLine)) {
    const csv = Papa.parse<Record<string, string>>(trimmed, {
      header: true,
      skipEmptyLines: true,
    })
    return csv.data
      .map((r) => {
        const title = (r.Title || r.title || r.Name || r.name || "").trim()
        const yearRaw = parseInt(r.Year || r.year || r["Release Year"] || "0", 10)
        const ratingRaw = parseFloat(r.Rating || r.rating || r["Your Rating"] || "0")
        return {
          title,
          type: normalizeRowType(r.Type || r.type || r["Title Type"], defaultType),
          status: normalizeRowStatus(r.Status || r.status || r.Watched, defaultStatus),
          year: yearRaw > 1800 ? yearRaw : undefined,
          rating: ratingRaw > 0 ? ratingRaw : undefined,
        }
      })
      .filter((x) => x.title)
  }

  return trimmed
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*\d.)\s]+/, "").trim())
    .filter(Boolean)
    .map((line) => {
      const yearMatch = line.match(/\((\d{4})\)\s*$/)
      return {
        title: line.replace(/\s*\(\d{4}\)\s*$/, "").trim(),
        type: defaultType,
        status: defaultStatus,
        year: yearMatch ? parseInt(yearMatch[1], 10) : undefined,
      }
    })
    .filter((x) => x.title)
}
