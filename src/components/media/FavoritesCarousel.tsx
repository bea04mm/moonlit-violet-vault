/**
 * Horizontal auto-scrolling carousel of favourite media items shown on the dashboard.
 * Uses the Embla Carousel library with the Autoplay plugin.
 * Items are duplicated in the `displayItems` array to ensure the infinite loop
 * is always visually seamless even when the vault has fewer than 10 favourites.
 *
 * @packageDocumentation
 */
"use client"

import useEmblaCarousel from "embla-carousel-react"
import Autoplay from "embla-carousel-autoplay"
import { MediaCard } from "./MediaCard"
import type { MediaItem } from "@/lib/supabase/database.types"

/**
 * Auto-playing carousel that loops through the user's favourite vault items.
 * @param items - The full list of favourites; duplicated internally if count < 10.
 */
export function FavoritesCarousel({ items }: { items: MediaItem[] }) {
  const [emblaRef] = useEmblaCarousel({ loop: true, align: "center", skipSnaps: false }, [
    Autoplay({ delay: 4000, stopOnInteraction: true }),
  ])

  // If we don't have enough items to fill a large desktop screen, Embla disables loop automatically.
  // We artificially duplicate the items until we have enough to force the infinite loop!
  const displayItems = [...items]
  if (items.length > 0) {
    while (displayItems.length < 10) {
      displayItems.push(...items)
    }
  }

  return (
    <div
      className="overflow-hidden"
      ref={emblaRef}
    >
      <div className="flex pt-1 pb-2">
        {displayItems.map((item, index) => (
          <div
            key={`${item.id}-${index}`}
            className="mr-4 w-[42vw] shrink-0 sm:w-40 md:w-44"
          >
            <MediaCard item={item} priority={index < 4} />
          </div>
        ))}
      </div>
    </div>
  )
}
