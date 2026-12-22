import {
  CalculatorsContentSkeleton,
  CaptainPageLoadingShell,
} from "@/components/captain/captain-loading-skeletons";

/** Sync. Tab rail, inputs, results. */
export default function CalculatorsLoading() {
  return (
    <CaptainPageLoadingShell actionCount={0} showDescription>
      <CalculatorsContentSkeleton />
    </CaptainPageLoadingShell>
  );
}
