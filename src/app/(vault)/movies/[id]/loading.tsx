import { MediaDetailSkeleton } from "@/components/ui/Skeleton"

export default function MovieDetailLoading() {
  return <MediaDetailSkeleton showProgressStrip={false} showRuntimeBadge showRefreshButton />
}
