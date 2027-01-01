/**
 * Franchises viewing checklist archives — master list of cinematic universes.
 * Selecting a franchise opens its full chronological viewing checklist and vault integration.
 *
 * @packageDocumentation
 */
import { Suspense, ViewTransition } from "react"
import type { Metadata } from "next"
import { FranchisesIndexView } from "@/components/franchises/FranchisesIndexView"
import { FranchisesIndexSkeleton } from "@/components/ui/Skeleton"
import { getFranchisesHubData } from "@/lib/actions/franchiseQueries"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Franchises · Moonlit Violet Vault",
  description: "Chronological master franchise archives and viewing checklists.",
}

async function FranchisesHubLoader() {
  const cardDataList = await getFranchisesHubData()

  return (
    <ViewTransition enter="vault-content" default="none">
      <FranchisesIndexView initialFranchises={cardDataList} />
    </ViewTransition>
  )
}

/**
 * Master Franchises Hub page displaying all available cinematic sagas.
 */
export default function FranchisesPage() {
  return (
    <div>
      <Suspense fallback={<FranchisesIndexSkeleton />}>
        <FranchisesHubLoader />
      </Suspense>
    </div>
  )
}
