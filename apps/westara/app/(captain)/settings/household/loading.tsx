import {
  CompactPageHeaderSkeleton,
  SettingsContentSkeleton,
} from "@/components/captain/captain-loading-skeletons";

/**
 * Sync only — never await here.
 * Household settings use group-shaped panels (name, members, danger).
 */
export default function HouseholdSettingsLoading() {
  return (
    <div className="captain-page captain-page-constrained fleet-atmosphere profile-page-shell">
      <CompactPageHeaderSkeleton />
      <div className="captain-page-body">
        <SettingsContentSkeleton />
      </div>
    </div>
  );
}
