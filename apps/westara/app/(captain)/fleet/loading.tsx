import {
  CaptainPageLoadingShell,
  FleetContentSkeleton,
} from "@/components/captain/captain-loading-skeletons";

/** Sync only — never await here. */
export default function FleetLoading() {
  return (
    <CaptainPageLoadingShell actionCount={2}>
      <FleetContentSkeleton />
    </CaptainPageLoadingShell>
  );
}
