/**
 * Progressive Web App Service Worker for Moonlit Violet Vault.
 * - Enables Navigation Preload so cold PWA launches fetch HTML in parallel with SW boot.
 * - Serves immutable Next.js static assets & icons Cache-First for instant mobile startup.
 * - Uses Network-First (with preloadResponse) for navigations with offline cache fallback.
 *
 * @packageDocumentation
 */

const CACHE_NAME = "vault-cache-v8"
const STATIC_ASSETS = ["/moon-icon.svg"]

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
          Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
        ),
      self.registration.navigationPreload ? self.registration.navigationPreload.enable() : Promise.resolve(),
      clients.claim(),
    ])
  )
})

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return

  const url = new URL(e.request.url)
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/auth/")
  ) {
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
