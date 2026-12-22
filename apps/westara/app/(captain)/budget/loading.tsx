import {
  BudgetContentSkeleton,
  CaptainPageLoadingShell,
} from "@/components/captain/captain-loading-skeletons";

/** Sync. Child routes (Spend, Rules, Contracts, Insights) have their own. */
export default function BudgetLoading() {
  return (
    <CaptainPageLoadingShell actionCount={2}>
      <BudgetContentSkeleton variant="overview" />
    </CaptainPageLoadingShell>
  );
}
