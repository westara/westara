import {
  BudgetContentSkeleton,
  CaptainPageLoadingShell,
} from "@/components/captain/captain-loading-skeletons";

/** Sync only — never await here. */
export default function BudgetContractsLoading() {
  return (
    <CaptainPageLoadingShell actionCount={2}>
      <BudgetContentSkeleton variant="contracts" />
    </CaptainPageLoadingShell>
  );
}
