import {
  BudgetContentSkeleton,
  CaptainPageLoadingShell,
} from "@/components/captain/captain-loading-skeletons";

/** Sync only — never await here. */
export default function BudgetIntelligenceLoading() {
  return (
    <CaptainPageLoadingShell actionCount={0} showDescription>
      <BudgetContentSkeleton variant="intelligence" />
    </CaptainPageLoadingShell>
  );
}
