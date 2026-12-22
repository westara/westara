import {
  CompactPageHeaderSkeleton,
  SettingsContentSkeleton,
} from "@/components/captain/captain-loading-skeletons";

/**
 * Sync only — never await here.
 * Billing-shaped leaf so /settings/billing does not first-paint as groups.
 */
export default function BillingSettingsLoading() {
  return (
    <div className="captain-page captain-page-constrained fleet-atmosphere profile-page-shell">
      <CompactPageHeaderSkeleton />
      <div className="captain-page-body">
        <SettingsContentSkeleton variant="billing" />
      </div>
    </div>
  );
}
