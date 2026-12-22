import {
  CompactPageHeaderSkeleton,
  SettingsContentSkeleton,
} from "@/components/captain/captain-loading-skeletons";

/**
 * Sync only — never await here.
 * Support-shaped leaf (intro + donation cards) for sovereign profile menu.
 */
export default function SupportSettingsLoading() {
  return (
    <div className="captain-page captain-page-constrained fleet-atmosphere profile-page-shell">
      <CompactPageHeaderSkeleton />
      <div className="captain-page-body">
        <SettingsContentSkeleton variant="support" />
      </div>
    </div>
  );
}
