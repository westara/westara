import {
  BudgetContentSkeleton,
  CaptainPageLoadingShell,
} from "@/components/captain/captain-loading-skeletons";

/** Sync only — never await here. */
export default function BudgetRulesLoading() {
  return (
    <CaptainPageLoadingShell actionCount={2} showDescription>
      <BudgetContentSkeleton variant="rules" />
    </CaptainPageLoadingShell>
  );
}
