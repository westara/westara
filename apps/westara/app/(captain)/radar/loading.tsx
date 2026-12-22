import {
  CaptainPageLoadingShell,
  RadarContentSkeleton,
} from "@/components/captain/captain-loading-skeletons";

/** Sync only — never await here. */
export default function RadarLoading() {
  return (
    <CaptainPageLoadingShell actionCount={0} showDescription>
      <RadarContentSkeleton />
    </CaptainPageLoadingShell>
  );
}
