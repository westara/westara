import { CaptainPageLoadingShell } from "@/components/captain/captain-loading-skeletons";
import { Skeleton } from "@/components/ui/skeleton";

/** Sync only — never await here. */
export default function SavingsGoalsLoading() {
  return (
    <CaptainPageLoadingShell actionCount={1}>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {["a", "b", "c"].map((id) => (
          <div
            key={id}
            className="flex h-72 flex-col gap-3 rounded-xl border border-border/50 p-4"
          >
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-8 w-36 max-w-full" />
            <Skeleton className="h-3 w-full max-w-xs" />
            <Skeleton className="mt-auto h-2 w-full rounded-full" />
          </div>
        ))}
      </div>
    </CaptainPageLoadingShell>
  );
}
