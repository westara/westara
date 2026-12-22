import {
  BudgetContentSkeleton,
  CaptainPageLoadingShell,
} from "@/components/captain/captain-loading-skeletons";

/** Sync only — never await here. */
export default function BudgetSpendLoading() {
  return (
    <CaptainPageLoadingShell actionShape="booking" showScope>
      <BudgetContentSkeleton variant="spend" />
    </CaptainPageLoadingShell>
  );
}
