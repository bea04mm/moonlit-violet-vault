/**
 * Lazy-loaded modals for AI slate syncing, Markdown checklist import,
 * and Markdown checklist export inside the Franchise dashboard.
 *
 * @packageDocumentation
 */
"use client"

import { useState, useMemo } from "react"
import type { FranchiseVaultItem } from "@/lib/actions/franchiseQueries"
import type { AiFranchiseSyncResult } from "@/lib/actions/franchiseAiActions"
import { toast } from "sonner"
import CalendarMonthIcon from "@mui/icons-material/CalendarMonth"
import SyncIcon from "@mui/icons-material/Sync"
import ContentCopyIcon from "@mui/icons-material/ContentCopy"
import CloseIcon from "@mui/icons-material/Close"

interface SlateSyncModalProps {
  universe: string
  isPending: boolean
  aiResult: AiFranchiseSyncResult | null
  onClose: () => void
  onApplyAiAdditions: () => void
  onApplyAiDateUpdates: () => void
  onApplyCustomMarkdown: (markdown: string) => void
}

export function SlateSyncModal({
  universe,
  isPending,
  aiResult,
  onClose,
  onApplyAiAdditions,
  onApplyAiDateUpdates,
  onApplyCustomMarkdown,
}: SlateSyncModalProps) {
  const [aiTab, setAiTab] = useState<"ai" | "markdown">("ai")
  const [customMarkdown, setCustomMarkdown] = useState("")

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="border-border bg-surface w-full max-w-2xl space-y-4 rounded-2xl border p-5 shadow-2xl sm:p-6">
        <div className="border-border flex items-center justify-between border-b pb-3">
          <div className="flex items-center gap-2">
            <CalendarMonthIcon sx={{ fontSize: 20 }} className="text-primary" />
            <h3 className="font-display text-foreground text-base font-bold sm:text-lg">
              Release Slate &amp; Vault Sync
            </h3>
          </div>
          <button onClick={onClose} className="text-muted hover:text-foreground text-lg">
            <CloseIcon sx={{ fontSize: 18 }} />
          </button>
        </div>

        {/* Modal Tabs */}
        <div className="border-border flex gap-2 border-b pb-2 text-xs font-semibold">
          <button
            onClick={() => setAiTab("ai")}
            className={`rounded-lg px-3 py-1.5 transition-colors ${
              aiTab === "ai" ? "bg-primary/20 text-primary" : "text-muted hover:text-foreground"
            }`}
          >
            Slate Updates
          </button>
          <button
            onClick={() => setAiTab("markdown")}
            className={`rounded-lg px-3 py-1.5 transition-colors ${
              aiTab === "markdown"
                ? "bg-primary/20 text-primary"
                : "text-muted hover:text-foreground"
            }`}
          >
            Import / Paste Markdown
          </button>
        </div>

        {aiTab === "ai" ? (
          <div className="space-y-4 text-xs">
            {isPending ? (
              <div className="flex flex-col items-center justify-center space-y-3 py-10">
                <SyncIcon sx={{ fontSize: 28 }} className="text-primary animate-spin" />
                <p className="text-muted text-xs">
                  Checking latest {universe.toUpperCase()} release dates...
                </p>
              </div>
            ) : aiResult ? (
              <div className="space-y-4">
                <div className="border-primary/20 bg-primary/10 text-foreground/90 rounded-xl border p-3.5 leading-relaxed">
                  <span className="text-primary font-semibold">Summary: </span>
                  {aiResult.summary}
                </div>

                {/* Discovered New Items */}
                {aiResult.newItems.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-muted text-xs font-semibold">Newly announced titles</div>
                    <div className="space-y-2">
                      {aiResult.newItems.map((n, i) => (
                        <div
                          key={i}
                          className="border-border bg-background flex items-center justify-between rounded-xl border p-2.5"
                        >
                          <div>
                            <span className="text-foreground font-semibold">{n.title}</span>
                            <span className="text-muted ml-2 font-mono">({n.releaseDate})</span>
                            <span className="text-primary ml-2 font-mono">[{n.type}]</span>
                            <p className="text-muted mt-0.5 text-[11px]">{n.reason}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                    <button
                      onClick={onApplyAiAdditions}
                      disabled={isPending}
                      className="bg-primary hover:bg-primary/90 text-primary-fg rounded-xl px-3.5 py-1.5 text-xs font-semibold shadow-xs transition-all disabled:opacity-50"
                    >
                      Add {aiResult.newItems.length} Titles to Vault (Movies & Series)
                    </button>
                  </div>
                )}

                {/* Discovered Date Adjustments */}
                {aiResult.dateUpdates.length > 0 && (
                  <div className="border-border space-y-2 border-t pt-2">
                    <div className="text-muted text-xs font-semibold">Calendar date updates</div>
                    <div className="space-y-2">
                      {aiResult.dateUpdates.map((d, i) => (
                        <div
                          key={i}
                          className="border-border bg-background flex items-center justify-between rounded-xl border p-2.5"
                        >
                          <div>
                            <span className="text-foreground font-semibold">{d.title}</span>
                            <span className="text-primary ml-2 font-mono">
                              → {d.newReleaseDate}
                            </span>
                            <p className="text-muted mt-0.5 text-[11px]">{d.reason}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                    <button
                      onClick={onApplyAiDateUpdates}
                      className="border-border bg-surface-elevated text-foreground hover:border-primary/50 rounded-xl border px-3.5 py-1.5 text-xs font-semibold shadow-xs transition-all"
                    >
                      Apply {aiResult.dateUpdates.length} Date Adjustments
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-muted py-6 text-center">
                Click below to query Gemini AI for latest release shifts.
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-muted text-xs">
              Paste updated Markdown checklist text formatted with headers and bullet items (e.g.{" "}
              <code>- [ ] **Title** *(Type | Date)*</code>).
            </p>
            <textarea
              rows={8}
              value={customMarkdown}
              onChange={(e) => setCustomMarkdown(e.target.value)}
              placeholder="Paste Markdown checklist here..."
              className="bg-background border-border text-foreground placeholder:text-muted focus:border-primary w-full resize-none rounded-xl border p-3 font-mono text-xs focus:outline-none"
            />
            <button
              onClick={() => onApplyCustomMarkdown(customMarkdown)}
              className="bg-primary text-primary-fg rounded-xl px-4 py-2 text-xs font-semibold shadow-xs"
            >
              Parse & Replace Active Checklist
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

interface MarkdownExportModalProps {
  franchiseName: string
  universe: string
  items: FranchiseVaultItem[]
  stats: { watchedCount: number; total: number; percent: number }
  onClose: () => void
}

export function MarkdownExportModal({
  franchiseName,
  universe,
  items,
  stats,
  onClose,
}: MarkdownExportModalProps) {
  const exportMarkdownText = useMemo(() => {
    let md = `# Comprehensive ${franchiseName || universe} Viewing Checklist\n`
    md += `*Exported from Moonlit Violet Vault on ${new Date().toISOString().split("T")[0]}*\n\n`
    md += `**Progress:** ${stats.watchedCount} / ${stats.total} titles completed (${stats.percent}%)\n\n`

    let currentEra = ""
    items.forEach((item) => {
      if (item.era !== currentEra) {
        currentEra = item.era
        md += `\n---\n\n## ${currentEra}\n\n`
      }
      const check = item.watched ? "[x]" : "[ ]"
      md += `- ${check} **${item.title}** *(${item.type} | ${item.releaseDate})*\n`
    })

    return md
  }, [universe, items, stats, franchiseName])

  const copyMarkdown = () => {
    navigator.clipboard.writeText(exportMarkdownText)
    toast.success("Checklist copied to clipboard as Markdown!")
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="border-border bg-surface w-full max-w-2xl space-y-4 rounded-2xl border p-5 shadow-2xl sm:p-6">
        <div className="border-border flex items-center justify-between border-b pb-3">
          <h3 className="font-display text-foreground text-base font-bold sm:text-lg">
            Export to VS Code / Obsidian Markdown
          </h3>
          <button onClick={onClose} className="text-muted hover:text-foreground text-lg">
            <CloseIcon sx={{ fontSize: 18 }} />
          </button>
        </div>

        <p className="text-muted text-xs">
          This formatted checklist includes your completed progress marks (<code>[x]</code> and{" "}
          <code>[ ]</code>). Copy and paste directly into your notes.
        </p>

        <textarea
          readOnly
          rows={10}
          value={exportMarkdownText}
          className="bg-background border-border text-foreground w-full resize-none rounded-xl border p-3 font-mono text-xs focus:outline-none"
        />

        <div className="flex justify-end gap-2 pt-2">
          <button
            onClick={onClose}
            className="text-muted hover:bg-surface-elevated rounded-xl px-4 py-2 text-xs font-medium"
          >
            Close
          </button>
          <button
            onClick={copyMarkdown}
            className="bg-primary hover:bg-primary/90 text-primary-fg flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold shadow-xs transition-all"
          >
            <ContentCopyIcon sx={{ fontSize: 14 }} />
            <span>Copy Markdown</span>
          </button>
        </div>
      </div>
    </div>
  )
}
