import {
  CaptainPageLoadingShell,
  ReportsContentSkeleton,
} from "@/components/captain/captain-loading-skeletons";

/**
 * Sync. One shape for Realized, Closed, Dividends, and Year-end —
 * tab rail, chart, KPIs, table.
 */
export default function ReportsLoading() {
  return (
    <CaptainPageLoadingShell actionCount={1} showDescription>
      <ReportsContentSkeleton />
    </CaptainPageLoadingShell>
  );
}
