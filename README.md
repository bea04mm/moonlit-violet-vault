# Moonlit Violet Vault

<div align="center">

![Next.js](https://img.shields.io/badge/Next.js_16-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React_19-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3ECF8E?style=for-the-badge&logo=supabase&logoColor=black)

**A personal media management sanctuary for movies, TV series, franchises, books, and recipes.**  
_Built with clean architecture, cute violet aesthetics, and smart AI data pipelines — all entirely within Next.js._

[Features](#features) · [Tech Stack](#tech-stack) · [Architecture](#architecture) · [Setup](#setup) · [Project Structure](#project-structure) · [Database Backup](#database-backup) · [Database Migrations](#database-migrations)

</div>

---

## Features

| Feature                                                               | Description                                                                                                                                                                                          |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [**Franchises**](src/app/%28vault%29/franchises/page.tsx)             | Chronological checklists for Marvel, DC, and custom franchises across films, series seasons, and books, with AI title discovery, title + TMDB ID vault linking, persisted checklist toggles & selective series-progress hydration |
| [**Fresh Picks**](src/components/media/DailySuggestions.tsx)          | 8 daily AI-curated suggestions (2 movies, 2 series, 2 books, and 2 recipes) with cover art, TMDB/Open Library/TheMealDB fallbacks, and one-click Vault add                                           |
| [**Random Backlog Picker**](src/components/media/RandomPicker.tsx)    | Auto-pick a random Movie, Series, or Book from To Watch / To Read lists by length (Short/Medium/Long) via tap or phone shake                                                                         |
| [**Movie Tracker**](src/app/%28vault%29/movies/page.tsx)              | Browse, rate, and filter movies with inline shelf search, favorites toggle, one-tap watched actions, collapsible tag/genre trays, director tracking & TMDB refresh                                     |
| [**Series Tracker**](src/app/%28vault%29/series/page.tsx)             | 2-zone `Series Progress` & `Up Next` card ([`SeriesEpisodeTracker`](src/components/media/SeriesEpisodeTracker.tsx)), upcoming episode air-date countdowns, `Next Airing (Soonest)` sorting, dedicated `Episodes` tab with season progress bars & `Hide Watched`, creator filtering & on-demand TMDB refresh |
| [**Book Vault**](src/app/%28vault%29/books/page.tsx)                  | 2-zone Reading Hub with draggable scrubber, quick page stepper, live reading pace & finish ETA, pause/resume stopwatch ([`ReadingTimer`](src/components/media/ReadingTimer.tsx)), editable `Journal` tab ([`BookProgressPanel`](src/components/media/BookProgressPanel.tsx)), ISBN search/display/edit, manual book entry, `Dropped` tab, bulk metadata sync & Goodreads CSV import |
| [**Recipe Vault**](src/app/%28vault%29/recipes/page.tsx)              | AI recipe extraction from URLs, copied captions, screenshots & cooking videos, direct dish photo upload, clickable full-URL sources, prep/cook/yield tracking, persistent tap-to-check cooking lists & Screen Wake Lock Kitchen Mode |
| [**Vault Wrapped & Analytics**](src/app/%28vault%29/analytics/page.tsx) | Interactive Recharts analytics (monthly completions, time invested, pace & average rating, top genres/collections, top creators) plus the animated [Vault Wrapped](src/app/%28vault%29/wrapped/page.tsx) slideshow ([`AnalyticsCharts`](src/components/analytics/AnalyticsCharts.tsx)) |
| [**In-App Import & Dedupe**](src/app/%28vault%29/import/page.tsx)     | Import Goodreads CSVs and JustWatch/CSV/JSON watchlists with TMDB preview, `S#E#` episode progress detection & duplicate cleanup                                                                     |
| [**Smart Match Fixer**](src/components/media/TmdbMatchFixer.tsx)      | Re-match movies, series, and books via TMDB (including direct TMDB URLs, Movie↔Series switching & "keep both" mode) or Google Books + OpenLibrary + inline metadata & ISBN editing ([`BookMatchFixer`](src/components/media/BookMatchFixer.tsx)) |
| [**Magic AI Scanner**](src/lib/actions/ocrActions.ts)                 | Upload media covers, spine photos, or recipe URLs → multi-model Gemini extraction ingests titles and structured recipes                                                                              |
| [**Favorites Carousel**](src/components/media/FavoritesCarousel.tsx)  | Highlight favorite items in a centered horizontal swipeable carousel plus one-tap `♥` shelf filtering across every gallery                                                                           |
| [**Progressive Web App**](public/manifest.json)                       | Install natively on iOS, Android, and Desktop with Navigation Preload, Cache-First immutable static assets & offline fallback ([`sw.js`](public/sw.js))                                             |
| [**Responsive Navigation**](src/components/layout/TopNav.tsx)         | Sticky desktop header and slim floating glass bottom dock with all 8 routes (`Vault`, `Movies`, `Series`, `Books`, `Recipes` \| `Franchises`, `Analytics`, `Import`) and a spring-animated active pill, plus lazy-loaded Command Palette, Random Picker & Add Media modal |
| [**Command Palette**](src/components/layout/CommandPalette.tsx)       | Press `Ctrl+K` for typo-tolerant, accent-aware global search (relevance ranked), instant quick navigation, and desktop-only keyboard shortcut hints                                                  |
| [**Clean Tag & Genre Filtering**](src/components/media/TabbedDashboard.tsx) | Collapsible tag bar aggregating both custom tags and official genres without clutter                                                                                                           |
| [**Grid & List Views**](src/components/media/MediaGrid.tsx)           | Cookie + localStorage-persisted shelf/list layouts with instant optimistic updates, `content-visibility: auto`, mobile-sized posters & type-aware Suspense skeletons ([`Skeleton`](src/components/ui/Skeleton.tsx)) |
| [**Dual Theme Aesthetic**](src/components/layout/ThemeToggle.tsx)     | Moonlit Violet Dark Craft mode & Warm Paper Craft Light mode with seamless theme toggling                                                                                                            |
| [**Private Vault**](src/proxy.ts)                                     | Google OAuth + local JWT verification (`getClaims()`) & email whitelist — only you can enter                                                                                                         |

---

## Tech Stack

### Frontend & Backend (Next.js App Router)

- **[Next.js 16](https://nextjs.org/)** (React Server Components, Server Actions, Route Handlers, Turbopack)
- **[React 19](https://react.dev/)**
- **[Tailwind CSS v4](https://tailwindcss.com/)** — CSS-first theme with `@theme` block
- **[Material UI v9](https://mui.com/)** — `@mui/material`, `@mui/x-date-pickers`, `@mui/icons-material` with [unified theme bindings](src/lib/mui/theme.ts)
- **[Recharts](https://recharts.org/)** — interactive distribution and status overview charts
- **[Framer Motion](https://www.framer.com/motion/)** — swipe gestures, animations, and transitions
- **[TypeScript 5](https://www.typescriptlang.org/)** with strict mode ([`tsconfig.json`](tsconfig.json))
- **Bricolage Grotesque** + **Geist** display & body fonts ([`layout.tsx`](src/app/layout.tsx))

### External APIs & Integrations

- **[TMDB API](https://developer.themoviedb.org/)** — movie & TV series metadata, director/creator credits, high-res posters, and episode airing status
- **[Google Books API](https://developers.google.com/books)** & **[OpenLibrary](https://openlibrary.org/)** — book metadata, ISBN resolution, and covers (Google Books first, OpenLibrary fallback)
- **[TheMealDB](https://www.themealdb.com/)** — recipe search, dish photos, ingredients, and instructions
- **[Google Gemini Vision & Generative Models](https://ai.google.dev/)** (`gemini-3.8-flash` / `gemini-3.5-flash-lite` / `gemini-flash-latest` fallback chain) — AI OCR title extraction, recipe URL/caption/photo/video parsing, daily Fresh Picks (with TMDB/OpenLibrary/TheMealDB fallback), and franchise slate discovery
- **[Supabase](https://supabase.com/)** — PostgreSQL Database, Authentication, Row Level Security, and `@supabase/ssr`

---

## Architecture

This project follows **Clean Architecture** principles, strictly separating concerns across layers entirely within Next.js:

```text
┌────────────────────────────────────────────────────────┐
│                    UI Layer (app/)                     │
│   Pages (RSC) → use Server Components by default       │
│   'use client' only for interactive leaf components    │
└──────────────────────┬─────────────────────────────────┘
                       │ mutations call
┌──────────────────────▼─────────────────────────────────┐
│             Server Actions (lib/actions/)              │
│   Form handling, OCR processing, franchise syncing     │
└──────────────────────┬─────────────────────────────────┘
                       │ logic calls
┌──────────────────────▼─────────────────────────────────┐
│              Services Layer (lib/services/)            │
│   Business logic: filtering, stats, aggregation        │
│   Zero direct database imports                         │
└──────────────────────┬─────────────────────────────────┘
                       │ data calls
┌──────────────────────▼─────────────────────────────────┐
│           Repository Layer (lib/repositories/)         │
│   Single source of truth for all DB queries            │
│   Returns typed MediaItem objects                      │
└──────────────────────┬─────────────────────────────────┘
                       │ db calls
┌──────────────────────▼─────────────────────────────────┐
│          Supabase Client Layer (lib/supabase/)         │
│   server.ts  — RSC & Route Handlers (cookie-aware)     │
│   client.ts  — Client Components (browser singleton)   │
└────────────────────────────────────────────────────────┘
```

**Rules:**

- Pages are thin — they call services and pass data to components
- Components never import Supabase directly
- `'use client'` is used only when browser APIs or state are genuinely needed
- Auth is enforced at two levels: [`proxy.ts`](src/proxy.ts) middleware (all routes) + Supabase RLS (database)

---

## Design System

The **Moonlit Violet Vault** aesthetic is defined entirely in [`globals.css`](src/app/globals.css) using Tailwind v4's CSS-first `@theme` block.

- **Glassmorphism** — `.glass-card` utility: `backdrop-filter: blur(12px)` with semi-transparent backgrounds
- **Violet radial glow** — ambient background glow via `radial-gradient` on `body`
- **Soft shadows** — `--shadow-card`, `--shadow-glow-*` custom shadow tokens
- **Unified Headers** — Consistent [`PageHeader`](src/components/layout/PageHeader.tsx) with violet gradient typography and signature handwriting accents across all vaults

---

## Setup

### Prerequisites

- Node.js 20+
- A [Supabase](https://supabase.com/) project
- API keys for [TMDB](https://developer.themoviedb.org/), [Google Books](https://developers.google.com/books/docs/v1/using#APIKey), and [Google AI Studio (Gemini)](https://aistudio.google.com/)

### 1. Install

```bash
npm install
```

### 2. Configure environment

Copy [`.env.example`](.env.example) and fill in your keys:

```bash
cp .env.example .env
```

Key environment variables:

- `NEXT_PUBLIC_SUPABASE_URL` & `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Supabase project access
- `ALLOWED_EMAIL` — Whitelisted email for Google OAuth vault lock
- `TMDB_API_KEY` — Movie, TV series, director credits, and artwork sync
- `GEMINI_API_KEY` — Image OCR book spine parsing & AI franchise slate generation
- `CRON_SECRET` — Authorization token for background sync endpoints

### 3. Set up Supabase

1. Create a new project at [supabase.com](https://supabase.com/)
2. In **SQL Editor**, run the migration scripts located sequentially in [`supabase/migrations/`](supabase/migrations/)
3. In **Authentication → Providers**, enable **Google** OAuth
4. Add your Supabase URL and keys to `.env`

### 4. Configure Google OAuth & Whitelist

In [Supabase Auth Settings](https://supabase.com/dashboard/project/_/auth/providers):

- Add your Google OAuth client ID and secret
- Set redirect URL to your project domain or `http://localhost:3000/auth/callback`

In `.env`, set `ALLOWED_EMAIL=your.email@gmail.com` to lock the vault to yourself.

### 5. Run locally

```bash
npm run dev
# → http://localhost:3000
```

---

## Project Structure

<pre>
moonlit-violet-vault/
├── <a href="src/">src/</a>
│   ├── <a href="src/app/">app/</a>
│   │   ├── <a href="src/app/(vault)/">(vault)/</a>             # Protected route group
│   │   │   ├── <a href="src/app/(vault)/franchises/page.tsx">franchises/</a>      # Franchise hub &amp; chronological viewing checklists
│   │   │   ├── <a href="src/app/(vault)/movies/page.tsx">movies/</a>          # Movie gallery, director credits, and refresh
│   │   │   ├── <a href="src/app/(vault)/series/page.tsx">series/</a>          # TV series gallery and season progress trackers
│   │   │   ├── <a href="src/app/(vault)/books/page.tsx">books/</a>           # Bookshelf, reading progress tracker &amp; session journal
│   │   │   ├── <a href="src/app/(vault)/recipes/page.tsx">recipes/</a>         # Recipe vault and cooking guides
│   │   │   ├── <a href="src/app/(vault)/import/page.tsx">import/</a>          # Goodreads CSV, JustWatch/watchlist importer, OCR &amp; duplicate cleanup
│   │   │   ├── <a href="src/app/(vault)/analytics/page.tsx">analytics/</a>       # Distribution charts and status insights
│   │   │   └── <a href="src/app/(vault)/wrapped/page.tsx">wrapped/</a>         # Vault Wrapped animated presentation
│   │   ├── <a href="src/app/api/cron/sync-series/route.ts">api/cron/sync-series</a> # Automated background sync for series &amp; movies
│   │   ├── <a href="src/app/auth/callback/route.ts">auth/callback/</a>       # OAuth callback Route Handler
│   │   └── <a href="src/app/login/page.tsx">login/</a>               # Public login page
│   ├── <a href="src/components/">components/</a>              # UI, Media, Franchises, Import, Layout, and Auth components
│   │   ├── <a href="src/components/franchises/">franchises/</a>          # Checklists, filter bar, memoized rows, lazy AI/TMDB/export modals, and index views
│   │   ├── <a href="src/components/import/">import/</a>              # Lazy-loaded <a href="src/components/import/WatchlistTab.tsx">WatchlistTab</a>, <a href="src/components/import/GoodreadsTab.tsx">GoodreadsTab</a>, <a href="src/components/import/OcrScannerTab.tsx">OcrScannerTab</a>, <a href="src/components/import/DuplicatesTab.tsx">DuplicatesTab</a> &amp; <a href="src/components/import/watchlistParser.ts">watchlistParser</a>
│   │   ├── <a href="src/components/media/">media/</a>               # <a href="src/components/media/MediaDetail.tsx">MediaDetail</a>, <a href="src/components/media/TabbedDashboard.tsx">TabbedDashboard</a>, <a href="src/components/media/GalleryFilterBar.tsx">GalleryFilterBar</a>, <a href="src/components/media/MediaCard.tsx">MediaCard</a>, <a href="src/components/media/ProgressLogger.tsx">ProgressLogger</a>, <a href="src/components/media/BookProgressPanel.tsx">BookProgressPanel</a>, <a href="src/components/media/DailySuggestions.tsx">DailySuggestions</a>, <a href="src/components/media/RandomPicker.tsx">RandomPicker</a>
│   │   ├── <a href="src/components/layout/">layout/</a>              # <a href="src/components/layout/TopNav.tsx">TopNav</a>, <a href="src/components/layout/AutoSyncTrigger.tsx">AutoSyncTrigger</a>, <a href="src/components/layout/CommandPalette.tsx">CommandPalette</a>, <a href="src/components/layout/PageHeader.tsx">PageHeader</a>, <a href="src/components/layout/ThemeToggle.tsx">ThemeToggle</a>, <a href="src/components/layout/BackToTopButton.tsx">BackToTopButton</a>
│   │   └── <a href="src/components/ui/">ui/</a>                  # <a href="src/components/ui/Badge.tsx">Badge</a>, <a href="src/components/ui/Skeleton.tsx">Skeleton</a>, <a href="src/components/ui/VaultTooltip.tsx">VaultTooltip</a>, <a href="src/components/ui/ConfirmDialog.tsx">ConfirmDialog</a>
│   ├── <a href="src/data/franchises/franchiseData.ts">data/franchises/</a>         # Master viewing checklists (MCU, DC) &amp; markdown parsers
│   ├── <a href="src/lib/">lib/</a>
│   │   ├── <a href="src/lib/actions/">actions/</a>             # <a href="src/lib/actions/mediaActions.ts">mediaActions</a>, <a href="src/lib/actions/mediaSyncActions.ts">mediaSyncActions</a>, <a href="src/lib/actions/bookActions.ts">bookActions</a>, <a href="src/lib/actions/franchiseHelpers.ts">franchiseHelpers</a>, <a href="src/lib/actions/franchiseQueries.ts">franchiseQueries</a>, <a href="src/lib/actions/franchiseCrudActions.ts">franchiseCrudActions</a>, <a href="src/lib/actions/franchiseSyncActions.ts">franchiseSyncActions</a>, <a href="src/lib/actions/franchiseAiActions.ts">franchiseAiActions</a>, <a href="src/lib/actions/importActions.ts">importActions</a>, <a href="src/lib/actions/suggestionActions.ts">suggestionActions</a>, <a href="src/lib/actions/ocrActions.ts">ocrActions</a>
│   │   ├── <a href="src/lib/repositories/mediaRepository.ts">repositories/</a>        # Database access (<a href="src/lib/repositories/mediaRepository.ts">mediaRepository.ts</a>)
│   │   ├── <a href="src/lib/services/mediaService.ts">services/</a>            # Business logic (<a href="src/lib/services/mediaService.ts">mediaService.ts</a>)
│   │   ├── <a href="src/lib/supabase/">supabase/</a>            # Supabase clients (<a href="src/lib/supabase/server.ts">server.ts</a>, <a href="src/lib/supabase/client.ts">client.ts</a>) &amp; <a href="src/lib/supabase/database.types.ts">database.types.ts</a>
│   │   └── <a href="src/lib/utils/">utils/</a>               # <a href="src/lib/utils/formatters.ts">formatters.ts</a>, <a href="src/lib/utils/vaultSearch.ts">vaultSearch.ts</a>, <a href="src/lib/utils/randomPickerUtils.ts">randomPickerUtils.ts</a>, <a href="src/lib/utils/franchiseTitle.ts">franchiseTitle.ts</a>, <a href="src/lib/utils/imageUpload.ts">imageUpload.ts</a>
│   └── <a href="src/proxy.ts">proxy.ts</a>                 # Auth + email whitelist enforcement
├── <a href="scripts/backup-supabase.ps1">scripts/backup-supabase.ps1</a>  # Local JSON database backup utility (writes to git-ignored backups/)
├── <a href="supabase/migrations/">supabase/migrations/</a>         # SQL schemas (<a href="supabase/migrations/001_initial_schema.sql">001_initial_schema</a> through <a href="supabase/migrations/013_fix_updated_at_trigger_for_franchises.sql">013_fix_updated_at_trigger_for_franchises</a>)
└── docs/                        # Generated TypeDoc site (<a href="typedoc.json">typedoc.json</a>)
</pre>

---

## Background Sync & Automation

The Vault automatically keeps media metadata fresh:

- **Automated Series & Movie Sync**: [`/api/cron/sync-series`](src/app/api/cron/sync-series/route.ts) periodically refreshes TV air dates, next episodes, season progress, and movie director credits via TMDB while preserving `updated_at` so user watch/read order stays intact.
- **Client Heartbeat Trigger**: [`AutoSyncTrigger`](src/components/layout/AutoSyncTrigger.tsx) fires a low-overhead background ping a few seconds after initial vault load (throttled to once every 12 hours via `localStorage`).
- **On-Demand Single & Bulk Refresh**: Refresh individual movies, series, or books from their detail pages (sticky properties sidebar), or bulk-refresh entire shelves via `Update Movies`, `Sync Series`, and `Update Books`.

---

## Database Backup

Export a full, lossless JSON snapshot of your entire Vault (`media_items` — movies, series, books, and recipes — plus `franchises`) locally at any time using [`scripts/backup-supabase.ps1`](scripts/backup-supabase.ps1):

```powershell
npm run backup
# or run the PowerShell script directly:
.\scripts\backup-supabase.ps1
```

- **Requirements:** `SUPABASE_URL` (or `NEXT_PUBLIC_SUPABASE_URL`) and `SUPABASE_SERVICE_KEY` set in `.env`.
- **Output:** Writes a date-stamped UTF-8 JSON file to `backups/moonlit-violet-vault-backup-YYYY-MM-DD.json`.
- **Git safety:** The `/backups/` folder is ignored in [`.gitignore`](.gitignore) so personal data is never committed.
- **Built-in help:** Run `Get-Help .\scripts\backup-supabase.ps1 -Full` in PowerShell for script details.

---

## Documentation

The entire codebase is strictly documented using TSDoc / JSDoc standards. You can generate a static HTML site to browse the architecture:

```bash
npm run docs          # Generates docs in the /docs folder
```

_Open `docs/index.html` in your browser to view the interactive codebase documentation._

---

## Code Quality

Configured via [`eslint.config.mjs`](eslint.config.mjs), [`tsconfig.json`](tsconfig.json), [`.prettierrc`](.prettierrc), and [`package.json`](package.json):

```bash
npm run lint          # ESLint
npm run type-check    # TypeScript strict mode
npm run format        # Prettier (auto-fix)
npm run format:check  # Prettier (CI check)
```

---

## Database Migrations

This project uses Supabase migrations for schema versioning. The migrations are executed sequentially:

### [`001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql)

Initial Database Schema. Configures the base `media_items` table, custom enums (`media_type`, `media_status`, `ingestion_source`), UUID generation, Row Level Security (RLS) policies, and timestamp update triggers.

### [`002_add_progress_tracking.sql`](supabase/migrations/002_add_progress_tracking.sql)

Adds progress tracking columns to `media_items`: `is_favorite`, `pages_read`, `total_pages`, `episodes_seen`, and `reading_time_minutes`.

### [`003_add_season_progress.sql`](supabase/migrations/003_add_season_progress.sql)

Adds season-level tracking for TV series (`seasons_seen` integer column).

### [`004_add_last_synced_at.sql`](supabase/migrations/004_add_last_synced_at.sql)

Adds the `last_synced_at` timestamp column to track external API synchronization status.

### [`005_add_series_status.sql`](supabase/migrations/005_add_series_status.sql)

Adds the `series_status` string column to track whether a TV show is Returning, Ended, or Canceled.

### [`006_add_reading_journal.sql`](supabase/migrations/006_add_reading_journal.sql)

Adds the `reading_journal` JSONB column for logging daily thoughts while reading.

### [`007_add_tags_and_sort_order.sql`](supabase/migrations/007_add_tags_and_sort_order.sql)

Adds custom categorization and ordering: `tags` text array and `sort_order` integer.

### [`008_add_recipes.sql`](supabase/migrations/008_add_recipes.sql)

Expands the vault to support Recipes: adds `recipe` to `media_type`, adds cooking statuses, ingredients, and instructions.

### [`009_add_performance_indexes.sql`](supabase/migrations/009_add_performance_indexes.sql)

Database Optimization: creates B-Tree and GIN indexes on frequently queried columns (`user_id`, `type`, `status`, `date_added`, `is_favorite`).

### [`010_create_franchises_table.sql`](supabase/migrations/010_create_franchises_table.sql)

Custom Franchises & Sagas Schema: creates the `franchises` table for storing user-created cinematic universes and dynamic viewing checklists with RLS policies and auto-updated timestamps.

### [`011_seed_default_franchises.sql`](supabase/migrations/011_seed_default_franchises.sql)

Seeds default franchise checklists into the `franchises` table.

### [`012_preserve_updated_at_on_sync.sql`](supabase/migrations/012_preserve_updated_at_on_sync.sql)

Updates `update_updated_at_column()` so background TMDB syncs that update `last_synced_at` and explicitly pass the existing `updated_at` preserve user interaction order on the In Progress shelf.

### [`013_fix_updated_at_trigger_for_franchises.sql`](supabase/migrations/013_fix_updated_at_trigger_for_franchises.sql)

Nests the `TG_TABLE_NAME = 'media_items'` check inside `update_updated_at_column()` so updates to `public.franchises` (which has no `last_synced_at` column) do not fail with PostgreSQL error `42703`.

---

## License

[MIT](LICENSE) — feel free to fork and build your own vault.
