/**
 * Manual recipe creation form — client component with fields for
 * title, cover URL, ingredients (one per line), and instructions (one per line).
 * Submits via the createManualRecipe server action and redirects to the new recipe.
 *
 * @packageDocumentation
 */
"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import LinkIcon from "@mui/icons-material/Link"
import { createManualRecipe } from "@/lib/actions/mediaActions"
import { scrapeRecipeFromUrlAction } from "@/lib/actions/ocrActions"
import { PageHeader } from "@/components/layout/PageHeader"

const INPUT_CLASS =
  "bg-surface border-border hover:border-border-hover text-foreground placeholder:text-muted focus:border-primary focus:ring-primary/35 w-full rounded-xl border px-3.5 py-2.5 text-[13px] transition-all focus:ring-2 focus:outline-none"

/**
 * Renders the form page for manually creating or importing a new recipe in the vault.
 */
export default function NewRecipePage() {
  const router = useRouter()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [importUrl, setImportUrl] = useState("")
  const [isImporting, setIsImporting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState({
    title: "",
    author: "",
    cover_url: "",
    recipe_yield: "",
    prep_time_minutes: "",
    cook_time_minutes: "",
    ingredients: "",
    instructions: "",
  })

  async function handleImportUrl(e: React.FormEvent) {
    e.preventDefault()
    if (!importUrl.trim()) return
    setIsImporting(true)
    setError(null)
    try {
      const res = await scrapeRecipeFromUrlAction(importUrl)
      if (res.success && res.data) {
        const d = res.data
        setDraft({
          title: d.title || "",
          author: d.author || "",
          cover_url: d.cover_url || "",
          recipe_yield: d.recipe_yield || "",
          prep_time_minutes: d.prep_time_minutes ? String(d.prep_time_minutes) : "",
          cook_time_minutes: d.cook_time_minutes ? String(d.cook_time_minutes) : "",
          ingredients: d.ingredients.join("\n"),
          instructions: d.instructions.join("\n"),
        })
        toast.success("Recipe imported! Review details below and save.")
      } else {
        toast.error(res.error || "Could not extract recipe from URL.")
      }
    } finally {
      setIsImporting(false)
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setIsSubmitting(true)
    setError(null)

    try {
      const formData = new FormData(e.currentTarget)
      const id = await createManualRecipe(formData)
      router.push(`/recipes/${id}`)
    } catch (err: unknown) {
      setError((err instanceof Error ? err.message : null) || "Failed to create recipe")
      setIsSubmitting(false)
    }
  }

  return (
    <div className="animate-fade-in mx-auto max-w-2xl space-y-5 py-2">
      <PageHeader
        title="Write a Recipe"
        accent="kitchen notes"
        description="Import from a recipe link or write one directly into the vault."
      />

      {/* URL Importer Card */}
      <form
        onSubmit={handleImportUrl}
        className="bg-surface border-border flex flex-col gap-2.5 rounded-xl border p-4 shadow-2xs sm:flex-row sm:items-center"
      >
        <div className="relative min-w-0 flex-1">
          <LinkIcon
            sx={{ fontSize: 16 }}
            className="text-primary pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
          />
          <input
            type="url"
            value={importUrl}
            onChange={(e) => setImportUrl(e.target.value)}
            placeholder="Paste a recipe URL to auto-fill ingredients & steps..."
            className="bg-surface-elevated border-border text-foreground placeholder:text-muted focus:border-primary focus:ring-primary/35 h-9.5 w-full rounded-xl border pr-3 pl-9 text-xs transition-all focus:ring-2 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={!importUrl.trim() || isImporting}
          className="border-primary/35 bg-primary/12 text-primary hover:bg-primary/20 h-9.5 shrink-0 cursor-pointer rounded-xl border px-4 text-xs font-semibold transition-colors disabled:opacity-50"
        >
          {isImporting ? "Importing..." : "Import URL"}
        </button>
      </form>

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
              value={draft.title}
              onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
              placeholder="e.g., Rosemary Focaccia"
              className={INPUT_CLASS}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="author" className="text-foreground text-xs font-semibold">
              Source / Chef (Optional)
            </label>
            <input
              id="author"
              name="author"
              type="text"
              value={draft.author}
              onChange={(e) => setDraft((d) => ({ ...d, author: e.target.value }))}
              placeholder="e.g., Grandma, NYT Cooking, Ottolenghi"
              className={INPUT_CLASS}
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
              value={draft.recipe_yield}
              onChange={(e) => setDraft((d) => ({ ...d, recipe_yield: e.target.value }))}
              placeholder="e.g., 4 servings"
              className={INPUT_CLASS}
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
              value={draft.prep_time_minutes}
              onChange={(e) => setDraft((d) => ({ ...d, prep_time_minutes: e.target.value }))}
              placeholder="15"
              className={INPUT_CLASS}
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
              value={draft.cook_time_minutes}
              onChange={(e) => setDraft((d) => ({ ...d, cook_time_minutes: e.target.value }))}
              placeholder="30"
              className={INPUT_CLASS}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="cover_url" className="text-foreground text-xs font-semibold">
            Photo URL (Optional)
          </label>
          <input
            id="cover_url"
            name="cover_url"
            type="url"
            value={draft.cover_url}
            onChange={(e) => setDraft((d) => ({ ...d, cover_url: e.target.value }))}
            placeholder="https://example.com/photo.jpg"
            className={INPUT_CLASS}
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="ingredients" className="text-foreground text-xs font-semibold">
            Ingredients (One per line)
          </label>
          <textarea
            id="ingredients"
            name="ingredients"
            rows={5}
            value={draft.ingredients}
            onChange={(e) => setDraft((d) => ({ ...d, ingredients: e.target.value }))}
            placeholder="500g bread flour&#10;400ml lukewarm water&#10;7g instant yeast&#10;10g salt&#10;Extra virgin olive oil"
            className={`${INPUT_CLASS} resize-none`}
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
            value={draft.instructions}
            onChange={(e) => setDraft((d) => ({ ...d, instructions: e.target.value }))}
            placeholder="Combine flour, yeast, water, and salt into a wet dough.&#10;Perform stretch and folds every 30 minutes for 2 hours.&#10;Transfer to an oiled baking tray and dimple with fingers.&#10;Bake at 220°C for 25 minutes until golden."
            className={`${INPUT_CLASS} resize-none`}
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
  )
}
