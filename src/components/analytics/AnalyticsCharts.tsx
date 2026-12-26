/**
 * Renders the dashboard charts (Recharts) for library breakdown and time invested,
 * styled with the Moonlit Violet Vault design system.
 *
 * @packageDocumentation
 */
"use client"

import { useMemo } from "react"
import Link from "next/link"
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts"
import type { AnalyticsData } from "@/lib/services/mediaService"
import MovieIcon from "@mui/icons-material/Movie"
import TvIcon from "@mui/icons-material/Tv"
import MenuBookIcon from "@mui/icons-material/MenuBook"
import AccessTimeIcon from "@mui/icons-material/AccessTime"
import ArrowForwardIcon from "@mui/icons-material/ArrowForward"
import StarIcon from "@mui/icons-material/Star"
import AutoStoriesIcon from "@mui/icons-material/AutoStories"
import CalendarTodayIcon from "@mui/icons-material/CalendarToday"
import EmojiEventsIcon from "@mui/icons-material/EmojiEvents"
import { useTheme } from "@/lib/mui/MuiProvider"

/**
 * Props for the AnalyticsCharts component.
 */
export interface Props {
  /**
   * Aggregated analytics data prepared by the server.
   */
  data: AnalyticsData
}

interface TooltipPayloadItem {
  name: string
  value: number
  payload?: { fill?: string }
  color?: string
}

interface CustomTooltipProps {
  active?: boolean
  payload?: TooltipPayloadItem[]
}

/**
 * Custom tooltip component for rendering Recharts data.
 * Displays the name and value of the hovered chart segment in a styled glass-morphism container.
 *
 * @param props - Tooltip props provided by Recharts.
 * @returns The formatted tooltip element, or null if inactive.
 */
function CustomTooltip({ active, payload }: CustomTooltipProps) {
  if (active && payload && payload.length) {
    const item = payload[0]
    const fill = item.payload?.fill || item.color || "var(--chart-violet-primary, #8b5cf6)"
    return (
      <div className="border-border bg-surface/95 text-foreground flex items-center gap-2 rounded-xl border px-3 py-2 font-mono text-xs shadow-xl backdrop-blur-md">
        <div className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: fill }} />
        <span className="text-muted">{item.name}:</span>
        <span className="text-foreground font-semibold">{item.value}</span>
      </div>
    )
  }
  return null
}

/**
 * Renders interactive Recharts pie/bar charts and the entry point
 * button for the Vault Wrapped slideshow.
 */
export function AnalyticsCharts({ data }: Props) {
  /**
   * The current year used to pre-fill the vault wrapped link.
   */
  const currentYear = new Date().getFullYear()
  const { getCategoryColor } = useTheme()

  const libraryDistribution = useMemo(() => {
    return data.libraryDistribution.map((entry) => ({
      ...entry,
      fill: getCategoryColor(entry.name) || entry.fill,
    }))
  }, [data.libraryDistribution, getCategoryColor])

  const statusDistribution = useMemo(() => {
    return data.statusDistribution.map((entry) => ({
      ...entry,
      fill: getCategoryColor(entry.name) || entry.fill,
    }))
  }, [data.statusDistribution, getCategoryColor])

  const totalLibraryItems = useMemo(
    () => libraryDistribution.reduce((acc, curr) => acc + curr.value, 0),
    [libraryDistribution]
  )

  return (
    <div className="space-y-6">
      {/* Vault Wrapped Launcher */}
      <Link href={`/wrapped?year=${currentYear}`} className="group block">
        <div className="bg-surface hover:bg-surface-hover border-border hover:border-primary shadow-card flex items-center justify-between rounded-xl border p-5 transition-colors duration-200 sm:p-6">
          <div className="flex flex-col">
            <div className="mb-1 flex items-baseline gap-2">
              <h2 className="font-display text-heading group-hover:text-primary text-xl font-semibold tracking-tight transition-colors sm:text-2xl">
                {currentYear} Vault Wrapped
              </h2>
              <span className="font-handwriting text-accent text-base select-none">
                annual review
              </span>
            </div>
            <p className="text-muted max-w-sm text-xs">
              Top picks, genres, and time logged this year.
            </p>
          </div>
          <div className="bg-primary hidden h-9 w-9 items-center justify-center rounded-full text-sm font-semibold text-white transition-transform group-hover:scale-105 sm:flex">
            <ArrowForwardIcon sx={{ fontSize: 18 }} />
          </div>
        </div>
      </Link>

      {/* Time Invested Summary Strip */}
      <section className="pt-2">
        <div className="mb-3 flex items-baseline gap-2.5">
          <h2 className="text-heading text-sm font-semibold">Time invested</h2>
          <span className="font-handwriting text-accent text-lg leading-none select-none">
            across everything
          </span>
        </div>
        <div className="bg-surface border-border shadow-card divide-border grid grid-cols-2 divide-x divide-y rounded-xl border sm:grid-cols-4 sm:divide-y-0">
          <StatSegment
            label="Movies"
            value={`${data.timeInvested.moviesHours}h`}
            icon={<MovieIcon fontSize="small" />}
          />
          <StatSegment
            label="Series"
            value={`${data.timeInvested.seriesHours}h`}
            icon={<TvIcon fontSize="small" />}
          />
          <StatSegment
            label="Books (time)"
            value={`${data.timeInvested.booksHours}h`}
            icon={<AccessTimeIcon fontSize="small" />}
          />
          <StatSegment
            label="Books (pages)"
            value={data.timeInvested.booksPages.toString()}
            icon={<MenuBookIcon fontSize="small" />}
          />
        </div>
      </section>

      {/* Charts Row */}
      <section>
        <div className="mt-6 mb-3 flex items-baseline gap-2.5">
          <h2 className="text-heading text-sm font-semibold">Distributions</h2>
          <span className="font-handwriting text-accent text-lg leading-none select-none">
            shelf mix
          </span>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* Library Distribution (Donut Chart) */}
          <div className="bg-surface border-border shadow-card flex flex-col justify-between rounded-xl border p-5">
            <div>
              <h3 className="text-foreground mb-4 text-xs font-semibold">Vault breakdown</h3>
              <div className="relative h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={libraryDistribution}
                      cx="50%"
                      cy="50%"
                      innerRadius={58}
                      outerRadius={78}
                      paddingAngle={4}
                      dataKey="value"
                      stroke="transparent"
                      isAnimationActive={false}
                    >
                      {libraryDistribution.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.fill} />
                      ))}
                    </Pie>
                    <Tooltip content={<CustomTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-1">
                  <span className="font-display text-heading text-2xl font-semibold tracking-tight">
                    {totalLibraryItems}
                  </span>
                  <span className="text-muted text-[11px]">vault items</span>
                </div>
              </div>
            </div>

            <div className="border-border-subtle mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1.5 border-t pt-3">
              {libraryDistribution.map((entry) => (
                <div key={entry.name} className="flex items-center gap-1.5 text-xs">
                  <div
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: entry.fill }}
                  />
                  <span className="text-muted">{entry.name}</span>
                  <span className="text-foreground font-mono text-[11px] font-semibold">
                    {entry.value}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Status Distribution (Bar Chart) */}
          <div className="bg-surface border-border shadow-card flex flex-col justify-between rounded-xl border p-5">
            <div>
              <h3 className="text-foreground mb-4 text-xs font-semibold">Status overview</h3>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={statusDistribution}
                    margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="var(--color-border-subtle)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="name"
                      stroke="var(--color-muted)"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      stroke="var(--color-muted)"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                      allowDecimals={false}
                    />
                    <Tooltip
                      content={<CustomTooltip />}
                      cursor={{ fill: "rgba(180, 112, 255, 0.08)", radius: 6 }}
                    />
                    <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={48} isAnimationActive={false}>
                      {statusDistribution.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="border-border-subtle mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1.5 border-t pt-3">
              {statusDistribution.map((entry) => (
                <div key={entry.name} className="flex items-center gap-1.5 text-xs">
                  <div
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: entry.fill }}
                  />
                  <span className="text-muted">{entry.name}</span>
                  <span className="text-foreground font-mono text-[11px] font-semibold">
                    {entry.value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Pace & Milestones Strip */}
      <section>
        <div className="mt-6 mb-3 flex items-baseline gap-2.5">
          <h2 className="text-heading text-sm font-semibold">Pace &amp; ratings</h2>
          <span className="font-handwriting text-accent text-lg leading-none select-none">
            momentum
          </span>
        </div>
        <div className="bg-surface border-border shadow-card divide-border grid grid-cols-2 divide-x divide-y rounded-xl border sm:grid-cols-4 sm:divide-y-0">
          <StatSegment
            label="Finished this month"
            value={String(data.paceSummary.completedThisMonth)}
            icon={<CalendarTodayIcon fontSize="small" />}
          />
          <StatSegment
            label={`Finished in ${currentYear}`}
            value={String(data.paceSummary.completedThisYear)}
            icon={<EmojiEventsIcon fontSize="small" />}
          />
          <StatSegment
            label="Average rating"
            value={data.paceSummary.avgRating ? `${data.paceSummary.avgRating} ★` : "—"}
            icon={<StarIcon fontSize="small" />}
          />
          <StatSegment
            label="Reading pace"
            value={
              data.paceSummary.readingPacePagesPerHour
                ? `${data.paceSummary.readingPacePagesPerHour} pg/h`
                : `${data.paceSummary.readingSessionsCount} logs`
            }
            icon={<AutoStoriesIcon fontSize="small" />}
          />
        </div>
      </section>

      {/* Monthly Completions + Top Genres & Top Creators */}
      <section>
        <div className="mt-6 mb-3 flex items-baseline gap-2.5">
          <h2 className="text-heading text-sm font-semibold">Taste &amp; activity</h2>
          <span className="font-handwriting text-accent text-lg leading-none select-none">
            patterns
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* Monthly Completions (Last 6 Months) */}
          <div className="bg-surface border-border shadow-card flex flex-col rounded-xl border p-5">
            <h3 className="text-foreground mb-4 text-xs font-semibold">
              Monthly completions (last 6m)
            </h3>
            <div className="min-h-52 w-full flex-1">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.monthlyCompletions}
                  margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="var(--color-border-subtle)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="month"
                    stroke="var(--color-muted)"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    stroke="var(--color-muted)"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip
                    content={<CustomTooltip />}
                    cursor={{ fill: "rgba(180, 112, 255, 0.08)", radius: 6 }}
                  />
                  <Bar
                    dataKey="completed"
                    name="Completed"
                    fill="var(--color-primary)"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={36}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Top Genres & Tags */}
          <div className="bg-surface border-border shadow-card flex flex-col rounded-xl border p-5">
            <h3 className="text-foreground mb-4 text-xs font-semibold">Top collections &amp; genres</h3>
            {data.topGenres.length > 0 ? (
              <div className="flex flex-1 flex-col justify-between gap-2.5">
                {data.topGenres.map((g) => {
                  const maxCount = data.topGenres[0]?.count || 1
                  const pct = Math.max(8, Math.round((g.count / maxCount) * 100))
                  return (
                    <div key={g.name} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-foreground truncate font-medium">{g.name}</span>
                        <span className="text-muted font-mono text-[11px]">{g.count}</span>
                      </div>
                      <div className="bg-surface-elevated h-1.5 w-full overflow-hidden rounded-full">
                        <div
                          className="bg-primary h-full rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              <p className="text-muted text-xs">No genres or tags recorded yet.</p>
            )}
          </div>

          {/* Top Creators */}
          <div className="bg-surface border-border shadow-card flex flex-col rounded-xl border p-5">
            <h3 className="text-foreground mb-4 text-xs font-semibold">Most collected creators</h3>
            {data.topCreators.length > 0 ? (
              <div className="divide-border-subtle flex flex-1 flex-col justify-between divide-y">
                {data.topCreators.map((c) => (
                  <div
                    key={`${c.role}-${c.name}`}
                    className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                  >
                    <div className="flex min-w-0 items-baseline gap-1.5">
                      <p className="text-foreground truncate text-xs font-medium">{c.name}</p>
                      <span className="text-muted shrink-0 text-[10px]">{c.role}</span>
                    </div>
                    <span className="bg-primary/12 text-primary border-primary/25 shrink-0 rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold">
                      {c.count}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-muted text-xs">No authors or directors recorded yet.</p>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}

/**
 * Compact stat segment rendered inside the unified Time Invested bar.
 */
function StatSegment({
  label,
  value,
  icon,
}: {
  label: string
  value: string
  icon: React.ReactNode
}) {
  return (
    <div className="flex flex-col justify-between p-4">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-muted text-xs font-medium">{label}</span>
        <span className="text-primary/80">{icon}</span>
      </div>
      <p className="font-display text-heading font-mono text-2xl font-semibold tracking-tight">
        {value}
      </p>
    </div>
  )
}
