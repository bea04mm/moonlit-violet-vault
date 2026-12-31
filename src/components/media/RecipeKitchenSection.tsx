/**
 * Interactive Kitchen Mode & persistent tap-to-check ingredients and instructions
 * checklist for recipe detail pages, lazily loaded by `MediaDetail`.
 *
 * @packageDocumentation
 */
"use client"

import { useState, useEffect, useRef } from "react"
import { toast } from "sonner"
import type { MediaItem } from "@/lib/supabase/database.types"
import CheckIcon from "@mui/icons-material/Check"
import LightModeOutlinedIcon from "@mui/icons-material/LightModeOutlined"
import RestartAltIcon from "@mui/icons-material/RestartAlt"

export interface RecipeKitchenSectionProps {
  item: Pick<
    MediaItem,
    "id" | "prep_time_minutes" | "cook_time_minutes" | "recipe_yield" | "ingredients" | "instructions"
  >
}

const formatDuration = (mins: number) =>
  mins >= 60 ? `${Math.floor(mins / 60)}h${mins % 60 ? ` ${mins % 60}m` : ""}` : `${mins}m`

const toggleIndex = (set: Set<number>, idx: number) => {
  const next = new Set(set)
  if (next.has(idx)) next.delete(idx)
  else next.add(idx)
  return next
}

function readSavedChecks(key: string, field: "ing" | "steps"): Set<number> {
  if (typeof window === "undefined") return new Set()
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "{}")
    return new Set(Array.isArray(saved[field]) ? saved[field] : [])
  } catch {
    return new Set()
  }
}

export function RecipeKitchenSection({ item }: RecipeKitchenSectionProps) {
  const storageKey = `vault-recipe-check:${item.id}`
  const [checkedIngredients, setCheckedIngredients] = useState<Set<number>>(() =>
    readSavedChecks(storageKey, "ing")
  )
  const [checkedSteps, setCheckedSteps] = useState<Set<number>>(() =>
    readSavedChecks(storageKey, "steps")
  )
  const [wakeLockActive, setWakeLockActive] = useState(false)
  const wakeLockRef = useRef<WakeLockSentinel | null>(null)

  useEffect(() => {
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({ ing: [...checkedIngredients], steps: [...checkedSteps] })
      )
    } catch {
      // ignore storage quota errors
    }
  }, [storageKey, checkedIngredients, checkedSteps])

  useEffect(() => {
    return () => {
      wakeLockRef.current?.release().catch(() => {})
    }
  }, [])

  const toggleWakeLock = async () => {
    if (wakeLockRef.current) {
      await wakeLockRef.current.release().catch(() => {})
      wakeLockRef.current = null
      setWakeLockActive(false)
      return
    }
    try {
      if (!("wakeLock" in navigator)) {
        toast.error("Screen Wake Lock is not supported in this browser.")
        return
      }
      const sentinel = await navigator.wakeLock.request("screen")
      wakeLockRef.current = sentinel
      setWakeLockActive(true)
      sentinel.addEventListener("release", () => {
        wakeLockRef.current = null
        setWakeLockActive(false)
      })
      toast.success("Kitchen Mode active — screen will stay awake")
    } catch {
      toast.error("Could not activate Screen Wake Lock.")
    }
  }

  return (
    <div className="space-y-4">
      <div className="border-border bg-surface flex flex-wrap items-center justify-between gap-2.5 rounded-xl border px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-handwriting text-accent text-lg leading-none select-none">
            kitchen mode
          </span>
          {item.prep_time_minutes ? (
            <span className="bg-surface-elevated border-border text-muted rounded-md border px-2 py-0.5 font-mono text-[11px]">
              Prep {formatDuration(item.prep_time_minutes)}
            </span>
          ) : null}
          {item.cook_time_minutes ? (
            <span className="bg-surface-elevated border-border text-muted rounded-md border px-2 py-0.5 font-mono text-[11px]">
              Cook {formatDuration(item.cook_time_minutes)}
            </span>
          ) : null}
          {item.recipe_yield ? (
            <span className="bg-surface-elevated border-border text-muted rounded-md border px-2 py-0.5 font-mono text-[11px]">
              {item.recipe_yield}
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          {(checkedIngredients.size > 0 || checkedSteps.size > 0) && (
            <button
              type="button"
              onClick={() => {
                setCheckedIngredients(new Set())
                setCheckedSteps(new Set())
              }}
              className="border-border bg-surface-elevated text-muted hover:text-foreground inline-flex h-7.5 cursor-pointer items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors"
            >
              <RestartAltIcon sx={{ fontSize: 14 }} />
              <span>Reset</span>
            </button>
          )}
          <button
            type="button"
            onClick={toggleWakeLock}
            aria-pressed={wakeLockActive}
            className={`inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
              wakeLockActive
                ? "border-primary/40 bg-primary/15 text-primary"
                : "border-border bg-surface-elevated text-muted hover:text-foreground"
            }`}
          >
            <LightModeOutlinedIcon sx={{ fontSize: 14 }} />
            <span>{wakeLockActive ? "Screen Awake" : "Keep Awake"}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {item.ingredients && item.ingredients.length > 0 && (
          <div className="border-border bg-surface shadow-card rounded-xl border p-4 lg:col-span-5">
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-2">
                <h3 className="text-heading text-sm font-semibold">Ingredients</h3>
                <span className="font-handwriting text-accent text-lg leading-none select-none">
                  from the kitchen
                </span>
              </div>
              <span className="text-muted font-mono text-[11px]">
                {checkedIngredients.size}/{item.ingredients.length}
              </span>
            </div>
            <div className="space-y-1.5">
              {item.ingredients.map((ing, i) => {
                const done = checkedIngredients.has(i)
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setCheckedIngredients((prev) => toggleIndex(prev, i))}
                    className="hover:bg-surface-elevated/70 flex w-full cursor-pointer items-start gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm transition-colors"
                  >
                    <span
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                        done
                          ? "bg-primary border-primary text-primary-fg"
                          : "border-border bg-surface-elevated"
                      }`}
                    >
                      {done && <CheckIcon sx={{ fontSize: 11 }} />}
                    </span>
                    <span className={done ? "text-muted line-through" : "text-foreground/90"}>
                      {ing}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        )}
        {item.instructions && item.instructions.length > 0 && (
          <div className="border-border bg-surface shadow-card rounded-xl border p-4 lg:col-span-7">
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-2">
                <h3 className="text-heading text-sm font-semibold">Instructions</h3>
                <span className="font-handwriting text-accent text-lg leading-none select-none">
                  step by step
                </span>
              </div>
              <span className="text-muted font-mono text-[11px]">
                {checkedSteps.size}/{item.instructions.length}
              </span>
            </div>
            <div className="space-y-2.5">
              {item.instructions.map((step, i) => {
                const done = checkedSteps.has(i)
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setCheckedSteps((prev) => toggleIndex(prev, i))}
                    className={`hover:bg-surface-elevated/70 flex w-full cursor-pointer items-start gap-3 rounded-xl p-2.5 text-left text-sm leading-relaxed transition-colors ${
                      done ? "opacity-55" : ""
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold transition-colors ${
                        done ? "bg-primary text-primary-fg" : "bg-primary/15 text-primary"
                      }`}
                    >
                      {done ? <CheckIcon sx={{ fontSize: 13 }} /> : i + 1}
                    </span>
                    <p className={done ? "text-muted line-through" : "text-foreground/90"}>
                      {step}
                    </p>
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
