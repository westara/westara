import {
  CaptainPageLoadingShell,
  LogbookContentSkeleton,
} from "@/components/captain/captain-loading-skeletons";

/** Sync only — never await here. */
export default function LogbookLoading() {
  return (
    <CaptainPageLoadingShell actionCount={2} showDescription>
      <LogbookContentSkeleton />
    </CaptainPageLoadingShell>
  );
}
