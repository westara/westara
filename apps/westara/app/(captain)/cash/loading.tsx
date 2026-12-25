import { CaptainPageLoadingShell } from "@/components/captain/captain-loading-skeletons";
import { CashPageSkeleton } from "@/components/captain/cash/cash-page-skeleton";

export default function CashLoading() {
  return (
    <CaptainPageLoadingShell>
      <CashPageSkeleton />
    </CaptainPageLoadingShell>
  );
}
