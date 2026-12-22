import { ImportContentSkeleton } from "@/components/captain/captain-loading-skeletons";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Sync only — never await here.
 * Import is in the profile menu; keep wizard-shaped chrome on nav.
 */
export default function ImportLoading() {
  return (
    <div className="captain-page captain-page-constrained fleet-atmosphere">
      <header className="captain-page-header captain-page-header--band">
        <div className="captain-page-header__row captain-page-header__row--subline">
          <div className="captain-page-header__titles min-w-0 flex-1">
            <Skeleton className="h-8 w-36 max-w-[50%]" />
          </div>
          <Skeleton className="captain-page-header__subline h-4 w-72 max-w-full" />
        </div>
      </header>
      <div className="captain-page-body">
        <ImportContentSkeleton />
      </div>
    </div>
  );
}
