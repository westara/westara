import { CompactPageHeaderSkeleton } from "@/components/captain/captain-loading-skeletons";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Sync only — never await here.
 * Compact pay-surface leaf so this route does not first-paint as groups.
 */
export default function BitcoinPayLoading() {
  return (
    <div className="captain-page captain-page-constrained fleet-atmosphere profile-page-shell">
      <CompactPageHeaderSkeleton />
      <div className="captain-page-body space-y-6">
        <Skeleton className="h-11 w-36" />
        <Skeleton className="h-7 w-40" />
        <Skeleton className="mx-auto size-48 rounded-2xl" />
      </div>
    </div>
  );
}
