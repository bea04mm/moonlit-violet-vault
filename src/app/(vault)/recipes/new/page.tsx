/**
 * Recipe creation & AI import page — supports importing from recipe/video URLs,
 * pasting social captions, uploading screenshots or cooking videos, uploading a
 * compressed dish photo, or writing ingredients and instructions manually.
 *
 * @packageDocumentation
 */
"use client"

import { useState, useRef } from "react"
import Image from "next/image"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import LinkIcon from "@mui/icons-material/Link"
import VideoFileOutlinedIcon from "@mui/icons-material/VideoFileOutlined"
import ContentPasteIcon from "@mui/icons-material/ContentPaste"
import AddPhotoAlternateOutlinedIcon from "@mui/icons-material/AddPhotoAlternateOutlined"
import { createManualRecipe } from "@/lib/actions/mediaActions"
import {
  scrapeRecipeFromUrlAction,
  extractRecipeFromVideoAction,
  extractRecipeFromTextAction,
} from "@/lib/actions/ocrActions"
import { compressImageToDataUrl } from "@/lib/utils/imageUpload"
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
  const [isExtractingVideo, setIsExtractingVideo] = useState(false)
  const [showCaptionBox, setShowCaptionBox] = useState(false)
  const [captionText, setCaptionText] = useState("")
  const [isParsingCaption, setIsParsingCaption] = useState(false)
  const videoInputRef = useRef<HTMLInputElement>(null)
  const photoInputRef = useRef<HTMLInputElement>(null)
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
          author: d.author || importUrl.trim(),
          cover_url: d.cover_url || "",
          recipe_yield: d.recipe_yield || "",
          prep_time_minutes: d.prep_time_minutes != null ? String(d.prep_time_minutes) : "",
          cook_time_minutes: d.cook_time_minutes != null ? String(d.cook_time_minutes) : "",
          ingredients: d.ingredients.join("\n"),
          instructions: d.instructions.join("\n"),
        })
        toast.success("Recipe imported! Review details below and save.")
      } else {
        setDraft((prev) => ({ ...prev, author: prev.author || importUrl.trim() }))
        toast.error(res.error || "Could not extract recipe from URL.")
      }
    } finally {
      setIsImporting(false)
    }
  }

  async function handleVideoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    if (file.size > 18 * 1024 * 1024) {
      toast.error("Please choose a photo or video 18 MB or smaller.")
      return
    }
    setIsExtractingVideo(true)
    setError(null)
    try {
      const fd = new FormData()
      fd.append("video", file)
      if (importUrl.trim()) fd.append("sourceUrl", importUrl.trim())
      const res = await extractRecipeFromVideoAction(fd)
      if (res.success && res.data) {
        const d = res.data
        setDraft((prev) => ({
          title: d.title || prev.title,
          author: d.author || prev.author || importUrl.trim(),
          cover_url: d.cover_url || prev.cover_url,
          recipe_yield: d.recipe_yield || prev.recipe_yield,
          prep_time_minutes:
            d.prep_time_minutes != null ? String(d.prep_time_minutes) : prev.prep_time_minutes,
          cook_time_minutes:
            d.cook_time_minutes != null ? String(d.cook_time_minutes) : prev.cook_time_minutes,
          ingredients: d.ingredients.length > 0 ? d.ingredients.join("\n") : prev.ingredients,
          instructions: d.instructions.length > 0 ? d.instructions.join("\n") : prev.instructions,
        }))
        toast.success("Recipe extracted! Review details below and save.")
      } else {
        toast.error(res.error || "Could not extract recipe from file.")
      }
    } finally {
      setIsExtractingVideo(false)
    }
  }

  async function handleParseCaption() {
    if (!captionText.trim()) return
    setIsParsingCaption(true)
    setError(null)
    try {
      const res = await extractRecipeFromTextAction(captionText, importUrl.trim() || undefined)
      if (res.success && res.data) {
        const d = res.data
        setDraft((prev) => ({
          title: d.title || prev.title,
          author: d.author || prev.author || importUrl.trim(),
          cover_url: d.cover_url || prev.cover_url,
          recipe_yield: d.recipe_yield || prev.recipe_yield,
          prep_time_minutes:
            d.prep_time_minutes != null ? String(d.prep_time_minutes) : prev.prep_time_minutes,
          cook_time_minutes:
            d.cook_time_minutes != null ? String(d.cook_time_minutes) : prev.cook_time_minutes,
          ingredients: d.ingredients.length > 0 ? d.ingredients.join("\n") : prev.ingredients,
          instructions: d.instructions.length > 0 ? d.instructions.join("\n") : prev.instructions,
        }))
        setCaptionText("")
        setShowCaptionBox(false)
        toast.success("Recipe parsed from caption! Review details below and save.")
      } else {
        toast.error(res.error || "Could not parse recipe from text.")
      }
    } finally {
      setIsParsingCaption(false)
    }
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    try {
      const dataUrl = await compressImageToDataUrl(file)
      setDraft((d) => ({ ...d, cover_url: dataUrl }))
      toast.success("Photo added!")
    } catch {
      toast.error("Could not load that image.")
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

      {/* URL, Caption & Video Importer Card */}
      <div className="bg-surface border-border space-y-3 rounded-xl border p-4 shadow-2xs">
        <form
          onSubmit={handleImportUrl}
          className="flex flex-col gap-2.5 sm:flex-row sm:items-center"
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
              placeholder="Paste a recipe, YouTube, Instagram, or Facebook URL..."
              className="bg-surface-elevated border-border text-foreground placeholder:text-muted focus:border-primary focus:ring-primary/35 h-9.5 w-full rounded-xl border pr-3 pl-9 text-xs transition-all focus:ring-2 focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-3 gap-1.5 sm:flex sm:shrink-0 sm:items-center sm:gap-2">
            <button
              type="submit"
              disabled={!importUrl.trim() || isImporting || isExtractingVideo || isParsingCaption}
              className="border-primary/35 bg-primary/12 text-primary hover:bg-primary/20 h-9.5 cursor-pointer rounded-xl border px-3 text-xs font-semibold whitespace-nowrap transition-colors disabled:opacity-50"
            >
              {isImporting ? "Importing..." : "Import URL"}
            </button>
            <button
              type="button"
              onClick={() => setShowCaptionBox((v) => !v)}
              disabled={isImporting || isExtractingVideo || isParsingCaption}
              className={`inline-flex h-9.5 cursor-pointer items-center justify-center gap-1 rounded-xl border px-3 text-xs font-semibold whitespace-nowrap transition-colors disabled:opacity-50 ${
                showCaptionBox
                  ? "border-primary/40 bg-primary/15 text-primary"
                  : "border-border bg-surface-elevated text-foreground hover:border-primary/40 hover:text-primary"
              }`}
            >
              <ContentPasteIcon sx={{ fontSize: 14 }} className="text-primary" />
              <span>Caption</span>
            </button>
            <input
              ref={videoInputRef}
              type="file"
              accept="image/*,video/*"
              onChange={handleVideoUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => videoInputRef.current?.click()}
              disabled={isImporting || isExtractingVideo || isParsingCaption}
              className="border-border bg-surface-elevated text-foreground hover:border-primary/40 hover:text-primary inline-flex h-9.5 cursor-pointer items-center justify-center gap-1 rounded-xl border px-3 text-xs font-semibold whitespace-nowrap transition-colors disabled:opacity-50"
            >
              <VideoFileOutlinedIcon sx={{ fontSize: 15 }} className="text-primary" />
              <span>{isExtractingVideo ? "Reading..." : "Photo / Video"}</span>
            </button>
          </div>
        </form>

        {showCaptionBox && (
          <div className="border-border-subtle animate-fade-in space-y-2.5 border-t pt-3">
            <textarea
              rows={4}
              value={captionText}
              onChange={(e) => setCaptionText(e.target.value)}
              placeholder="Paste the copied Instagram, Facebook, or TikTok caption here..."
              className="bg-surface-elevated border-border text-foreground placeholder:text-muted focus:border-primary focus:ring-primary/35 w-full resize-none rounded-xl border px-3.5 py-2.5 text-xs transition-all focus:ring-2 focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCaptionBox(false)}
                className="text-muted hover:text-foreground cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleParseCaption}
                disabled={!captionText.trim() || isParsingCaption}
                className="bg-primary text-primary-fg cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {isParsingCaption ? "Parsing..." : "Parse Recipe"}
              </button>
            </div>
          </div>
        )}
      </div>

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
              Source URL or Chef (Optional)
            </label>
            <input
              id="author"
              name="author"
              type="text"
              value={draft.author}
              onChange={(e) => setDraft((d) => ({ ...d, author: e.target.value }))}
              placeholder="https://instagram.com/reel/... or Grandma"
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

        <div className="space-y-2">
          <label htmlFor="cover_url" className="text-foreground text-xs font-semibold">
            Photo (Optional)
          </label>
          <div className="flex gap-2">
            <input
              id="cover_url"
              name="cover_url"
              type="text"
              value={draft.cover_url}
              onChange={(e) => setDraft((d) => ({ ...d, cover_url: e.target.value }))}
              placeholder="Paste an image URL or upload a photo..."
              className={INPUT_CLASS}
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
          {draft.cover_url && (
            <div className="flex items-center gap-3 pt-1">
              <div className="border-border bg-surface-elevated relative h-16 w-16 overflow-hidden rounded-lg border">
                <Image
                  src={draft.cover_url}
                  alt="Recipe preview"
                  fill
                  unoptimized
                  className="object-cover"
                />
              </div>
              <button
                type="button"
                onClick={() => setDraft((d) => ({ ...d, cover_url: "" }))}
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
            value={draft.ingredients}
            onChange={(e) => setDraft((d) => ({ ...d, ingredients: e.target.value }))}
            placeholder={"500g bread flour\n400ml lukewarm water\n7g instant yeast\n10g salt\nExtra virgin olive oil"}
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
            placeholder={"Combine flour, yeast, water, and salt into a wet dough.\nPerform stretch and folds every 30 minutes for 2 hours.\nTransfer to an oiled baking tray and dimple with fingers.\nBake at 220°C for 25 minutes until golden."}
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
