/**
 * Authentication middleware for the Moonlit Violet Vault.
 * Named `proxy.ts` (not `middleware.ts`) per this version of Next.js conventions.
 *
 * On every request it:
 *  1. Validates required Supabase env vars are present.
 *  2. Creates a Supabase server client backed by request cookies.
 *  3. Calls `getClaims()` to refresh the session and verify the JWT locally via cached JWKS.
 *  4. Enforces the ALLOWED_EMAIL whitelist — only one user may access the vault.
 *  5. Redirects unauthenticated / unauthorised users to /login.
 *  6. Redirects already-logged-in users away from /login to the dashboard.
 *
 * @packageDocumentation
 */
import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"

/**
 * Array of route prefixes that bypass authentication and are publicly accessible.
 */
const PUBLIC_PATHS = ["/login", "/auth", "/api/cron/sync-series"]

/**
 * Proxy middleware for handling authentication and authorization.
 * Next.js 16+ uses "proxy.ts" instead of the deprecated "middleware.ts".
 * Protects all vault routes via Supabase session validation + email whitelist.
 */
export default async function proxy(request: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  const { pathname } = request.nextUrl
  const isPublicPath = PUBLIC_PATHS.some((p) => pathname.startsWith(p))

  if (!supabaseUrl || !supabaseKey) {
    if (!isPublicPath) {
      const loginUrl = request.nextUrl.clone()
      loginUrl.pathname = "/login"
      return NextResponse.redirect(loginUrl)
    }
    return NextResponse.next()
  }

  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        supabaseResponse = NextResponse.next({ request })
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        )
      },
    },
  })

  // Refresh session & verify JWT locally via cached JWKS (falls back to getUser if symmetric)
  const { data } = await supabase.auth.getClaims()
  const claims = data?.claims

  if (!claims && !isPublicPath) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }
    const loginUrl = request.nextUrl.clone()
    loginUrl.pathname = "/login"
    return NextResponse.redirect(loginUrl)
  }

  if (claims) {
    const allowedEmail = process.env.ALLOWED_EMAIL
    const userEmail = typeof claims.email === "string" ? claims.email : undefined
    if (allowedEmail && userEmail !== allowedEmail) {
      await supabase.auth.signOut()
      const loginUrl = request.nextUrl.clone()
      loginUrl.pathname = "/login"
      loginUrl.searchParams.set("error", "unauthorized")
      const redirectRes = NextResponse.redirect(loginUrl)
      supabaseResponse.cookies
        .getAll()
        .forEach((cookie) => redirectRes.cookies.set(cookie.name, cookie.value, cookie))
      return redirectRes
    }

    if (pathname === "/login") {
      const homeUrl = request.nextUrl.clone()
      homeUrl.pathname = "/"
      return NextResponse.redirect(homeUrl)
    }
  }

  return supabaseResponse
}

/**
 * Configuration object defining the route matcher rules for the proxy middleware.
 * Ensures the proxy ignores static assets, image requests, and internal Next.js files.
 */
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.json|sw.js|sitemap.xml|robots.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
}
