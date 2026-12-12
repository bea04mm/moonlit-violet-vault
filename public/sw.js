/**
 * Progressive Web App Service Worker for Moonlit Violet Vault.
 * - Enables Navigation Preload so cold PWA launches fetch HTML in parallel with SW boot.
 * - Serves immutable Next.js static assets & icons Cache-First for instant mobile startup.
 * - Caches external poster artwork (TMDB, Google Books, OpenLibrary, TheMealDB) in a
 *   bounded Cache-First store (max 200 entries) so repeat mobile visits paint posters instantly.
 * - Uses Network-First (with preloadResponse) for navigations with offline cache fallback.
 *
 * @packageDocumentation
 */

const CACHE_NAME = "vault-cache-v9"
const POSTER_CACHE = "vault-posters-v1"
const MAX_POSTER_ENTRIES = 200
const STATIC_ASSETS = ["/moon-icon.svg"]
const POSTER_HOSTS = new Set([
  "image.tmdb.org",
  "covers.openlibrary.org",
  "books.google.com",
  "www.themealdb.com",
])

async function trimPosterCache(cache) {
  const keys = await cache.keys()
  if (keys.length <= MAX_POSTER_ENTRIES) return
  const excess = keys.length - MAX_POSTER_ENTRIES
  await Promise.all(keys.slice(0, excess).map((key) => cache.delete(key)))
}

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)))
  self.skipWaiting()
})

self.addEventListener("activate", (e) => {
  e.waitUntil(
    Promise.all([
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter((key) => key !== CACHE_NAME && key !== POSTER_CACHE)
              .map((key) => caches.delete(key))
          )
        ),
      self.registration.navigationPreload
        ? self.registration.navigationPreload.enable()
        : Promise.resolve(),
      clients.claim(),
    ])
  )
})

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return

  const url = new URL(e.request.url)

  // Bounded Cache-First for external poster/cover artwork
  if (url.origin !== self.location.origin) {
    if (POSTER_HOSTS.has(url.hostname)) {
      e.respondWith(
        caches.open(POSTER_CACHE).then((cache) =>
          cache.match(e.request).then(
            (cached) =>
              cached ||
              fetch(e.request).then((response) => {
                if (response.status === 200 || response.type === "opaque") {
                  const clone = response.clone()
                  cache.put(e.request, clone).then(() => trimPosterCache(cache))
                }
                return response
              })
          )
        )
      )
    }
    return
  }

  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) {
    return
  }

  // Cache-First for immutable Next.js hashed assets and app icon
  if (url.pathname.startsWith("/_next/static/") || url.pathname === "/moon-icon.svg") {
    e.respondWith(
      caches.match(e.request).then(
        (cached) =>
          cached ||
          fetch(e.request).then((response) => {
            if (response.status === 200) {
              const clone = response.clone()
              caches.open(CACHE_NAME).then((cache) => cache.put(e.request, clone))
            }
            return response
          })
      )
    )
    return
  }

  // Network-First for navigations (reusing Navigation Preload when available)
  if (e.request.mode === "navigate") {
    e.respondWith(
      (async () => {
        try {
          const preload = await e.preloadResponse
          const response = preload || (await fetch(e.request))
          if (response.status === 200) {
            const clone = response.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put(e.request, clone))
          }
          return response
        } catch {
          return (await caches.match(e.request)) || Response.error()
        }
      })()
    )
  }
})
