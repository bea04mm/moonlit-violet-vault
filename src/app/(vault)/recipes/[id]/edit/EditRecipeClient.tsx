/**
 * Client component for editing an existing recipe.
 * Pre-fills the form from the existing item, splits ingredient/instruction
 * arrays by newlines, and calls updateMediaProgress on submit.
 *
 * @packageDocumentation
 */
"use client"

import { useState, useRef, ViewTransition } from "react"
import Image from "next/image"
import { useRouter } from "next/navigation"
import AddPhotoAlternateOutlinedIcon from "@mui/icons-material/AddPhotoAlternateOutlined"
import { updateMediaProgress } from "@/lib/actions/mediaActions"
import { compressImageToDataUrl } from "@/lib/utils/imageUpload"
import type { MediaItem } from "@/lib/supabase/database.types"
import { PageHeader } from "@/components/layout/PageHeader"
import { toast } from "sonner"

/**
 * Client-side form for editing a recipe.
 */
export function EditRecipeClient({ item }: { item: MediaItem }) {
  /**
   * Next.js router instance for navigating after the recipe is updated.
   */
  const router = useRouter()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [coverUrl, setCoverUrl] = useState(item.cover_url || "")
  const photoInputRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    try {
      const dataUrl = await compressImageToDataUrl(file)
      setCoverUrl(dataUrl)
      toast.success("Photo updated!")
    } catch {
      toast.error("Could not load that image.")
    }
  }

  /**
   * Handles the form submission by parsing inputs, updating the recipe, and redirecting.
   */
  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setIsSubmitting(true)
    setError(null)

    try {
      const formData = new FormData(e.currentTarget)
      const title = formData.get("title") as string
      const author = (formData.get("author") as string | null)?.trim() || null
      const cover_url = formData.get("cover_url") as string
      const recipe_yield = (formData.get("recipe_yield") as string | null)?.trim() || null
      const prepRaw = Number(formData.get("prep_time_minutes"))
      const cookRaw = Number(formData.get("cook_time_minutes"))
      const prep_time_minutes = Number.isFinite(prepRaw) && prepRaw > 0 ? Math.round(prepRaw) : null
      const cook_time_minutes = Number.isFinite(cookRaw) && cookRaw > 0 ? Math.round(cookRaw) : null
      const ingredientsStr = formData.get("ingredients") as string
      const instructionsStr = formData.get("instructions") as string

      const ingredients = ingredientsStr
        ? ingredientsStr
            .split("\n")
            .map((s) => s.trim())
            .filter(Boolean)
        : []
      const instructions = instructionsStr
        ? instructionsStr
            .split("\n")
            .map((s) => s.trim())
            .filter(Boolean)
        : []

      await updateMediaProgress(
        item.id,
        {
          title,
          author,
          cover_url: cover_url || null,
          recipe_yield,
          prep_time_minutes,
          cook_time_minutes,
          ingredients,
          instructions,
        },
        "recipe"
      )

      toast.success("Recipe updated!")
      router.push(`/recipes/${item.id}`)
      router.refresh()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to update recipe")
      setIsSubmitting(false)
    }
  }

  return (
    <ViewTransition enter="vault-content" default="none">
      <div className="mx-auto max-w-2xl space-y-6 py-2">
      <PageHeader
        title="Edit Recipe"
        accent="adjust ingredients"
        description={`Update ingredients, steps, or photo for ${item.title}.`}
      />

      <form
        onSubmit={handleSubmit}
        className="bg-surface border-border space-y-5 rounded-xl border p-6 shadow-sm"
      >
        {error && (
          <div className="rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-xs text-red-600 dark:text-red-400">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="title" className="text-foreground text-xs font-semibold">
              Recipe Title *
            </label>
            <input
              id="title"
              name="title"
              required
              type="text"
              defaultValue={item.title}
              className="bg-surface border-border hover:border-border-hover text-foreground placeholder:text-muted focus:border-primary focus:ring-primary/35 w-full rounded-xl border px-3.5 py-2.5 text-[13px] transition-all focus:ring-2 focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="author" className="text-foreground text-xs font-semibold">
              Source URL or Chef (Optional)
            </label>
            <input
              id="author"
              name="author"
              type="text"
              defaultValue={item.author || ""}
              placeholder="https://instagram.com/reel/... or Grandma"
              className="bg-surface border-border hover:border-border-hover text-foreground placeholder:text-muted focus:border-primary focus:ring-primary/35 w-full rounded-xl border px-3.5 py-2.5 text-[13px] transition-all focus:ring-2 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label htmlFor="recipe_yield" className="text-foreground text-xs font-semibold">
              Yield / Servings
            </label>
            <input
              id="recipe_yield"
              name="recipe_yield"
              type="text"
              defaultValue={item.recipe_yield || ""}
              placeholder="e.g., 4 servings"
              className="bg-surface border-border hover:border-border-hover text-foreground placeholder:text-muted focus:border-primary focus:ring-primary/35 w-full rounded-xl border px-3.5 py-2.5 text-[13px] transition-all focus:ring-2 focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="prep_time_minutes" className="text-foreground text-xs font-semibold">
              Prep Time (min)
            </label>
            <input
              id="prep_time_minutes"
              name="prep_time_minutes"
              type="number"
              min="0"
              defaultValue={item.prep_time_minutes ?? ""}
              placeholder="15"
              className="bg-surface border-border hover:border-border-hover text-foreground placeholder:text-muted focus:border-primary focus:ring-primary/35 w-full rounded-xl border px-3.5 py-2.5 text-[13px] transition-all focus:ring-2 focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="cook_time_minutes" className="text-foreground text-xs font-semibold">
              Cook Time (min)
            </label>
            <input
              id="cook_time_minutes"
              name="cook_time_minutes"
              type="number"
              min="0"
              defaultValue={item.cook_time_minutes ?? ""}
              placeholder="30"
              className="bg-surface border-border hover:border-border-hover text-foreground placeholder:text-muted focus:border-primary focus:ring-primary/35 w-full rounded-xl border px-3.5 py-2.5 text-[13px] transition-all focus:ring-2 focus:outline-none"
            />
          </div>
        </div>

        <div className="space-y-2">
          <label htmlFor="cover_url" className="text-foreground text-xs font-semibold">
            Photo (Optional)
          </label>
          <div className="flex gap-2">
            <input
              id="cover_url"
              name="cover_url"
              type="text"
              value={coverUrl}
              onChange={(e) => setCoverUrl(e.target.value)}
              placeholder="Paste an image URL or upload a photo..."
              className="bg-surface border-border hover:border-border-hover text-foreground placeholder:text-muted focus:border-primary focus:ring-primary/35 w-full rounded-xl border px-3.5 py-2.5 text-[13px] transition-all focus:ring-2 focus:outline-none"
            />
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              onChange={handlePhotoUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              className="border-border bg-surface-elevated text-foreground hover:border-primary/40 hover:text-primary inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold whitespace-nowrap transition-colors"
            >
              <AddPhotoAlternateOutlinedIcon sx={{ fontSize: 16 }} className="text-primary" />
              <span>Upload</span>
            </button>
          </div>
          {coverUrl && (
            <div className="flex items-center gap-3 pt-1">
              <div className="border-border bg-surface-elevated relative h-16 w-16 overflow-hidden rounded-lg border">
                <Image
                  src={coverUrl}
                  alt="Recipe preview"
                  fill
                  unoptimized
                  className="object-cover"
                />
              </div>
              <button
                type="button"
                onClick={() => setCoverUrl("")}
                className="text-muted hover:text-foreground cursor-pointer text-xs underline underline-offset-4"
              >
                Remove photo
              </button>
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="ingredients" className="text-foreground text-xs font-semibold">
            Ingredients (One per line)
          </label>
          <textarea
            id="ingredients"
            name="ingredients"
            rows={5}
            defaultValue={((item.ingredients as string[]) || []).join("\n")}
            placeholder={"500g bread flour\n400ml lukewarm water\n7g instant yeast\n10g salt\nExtra virgin olive oil"}
            className="bg-surface border-border hover:border-border-hover text-foreground placeholder:text-muted focus:border-primary focus:ring-primary/35 w-full resize-none rounded-xl border px-3.5 py-2.5 text-[13px] transition-all focus:ring-2 focus:outline-none"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="instructions" className="text-foreground text-xs font-semibold">
            Instructions (One step per line)
          </label>
          <textarea
            id="instructions"
            name="instructions"
            rows={7}
            defaultValue={((item.instructions as string[]) || []).join("\n")}
            placeholder={"Combine flour, yeast, water, and salt into a wet dough.\nPerform stretch and folds every 30 minutes for 2 hours.\nTransfer to an oiled baking tray and dimple with fingers.\nBake at 220°C for 25 minutes until golden."}
            className="bg-surface border-border hover:border-border-hover text-foreground placeholder:text-muted focus:border-primary focus:ring-primary/35 w-full resize-none rounded-xl border px-3.5 py-2.5 text-[13px] transition-all focus:ring-2 focus:outline-none"
          />
        </div>

        <div className="border-border flex justify-end gap-2.5 border-t pt-3">
          <button
            type="button"
            onClick={() => router.back()}
            className="text-muted hover:text-foreground hover:bg-surface-elevated cursor-pointer rounded-lg px-4 py-2 text-xs font-medium transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="bg-primary text-primary-fg cursor-pointer rounded-lg px-4 py-2 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {isSubmitting ? "Saving..." : "Save Recipe"}
          </button>
        </div>
      </form>
    </div>
    </ViewTransition>
  )
}
