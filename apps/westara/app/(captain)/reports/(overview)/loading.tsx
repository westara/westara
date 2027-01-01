import {
  CaptainPageLoadingShell,
  ReportsOverviewSkeleton,
} from "@/components/captain/captain-loading-skeletons";

/** Sync. Berichte overview: tab rail, then the report cards. */
export default function ReportsOverviewLoading() {
  return (
    <CaptainPageLoadingShell actionCount={0} showDescription>
      <ReportsOverviewSkeleton />
    </CaptainPageLoadingShell>
  );
}
