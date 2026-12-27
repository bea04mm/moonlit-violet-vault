import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        // TMDB poster images
        protocol: "https",
        hostname: "image.tmdb.org",
        pathname: "/t/p/**",
      },
      {
        // Google Books cover images
        protocol: "https",
        hostname: "books.google.com",
      },
      {
        // Google Books (alternate CDN)
        protocol: "https",
        hostname: "*.googleapis.com",
      },
      {
        // Placeholder images (development)
        protocol: "https",
        hostname: "placehold.co",
      },
      {
        // OpenLibrary covers
        protocol: "https",
        hostname: "covers.openlibrary.org",
      },
      {
        // TheMealDB recipe images
        protocol: "https",
        hostname: "www.themealdb.com",
        pathname: "/images/**",
      },
    ],
    dangerouslyAllowSVG: true,
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
  },
  experimental: {
    viewTransition: true,
    staleTimes: {
      dynamic: 30,
      static: 180,
    },
    serverActions: {
      bodySizeLimit: "20mb",
    },
  },
}

export default nextConfig
