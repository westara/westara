import {
  CompactPageHeaderSkeleton,
  SettingsContentSkeleton,
} from "@/components/captain/captain-loading-skeletons";

/**
 * Sync only — never await here.
 * Shared leaf for all /settings/* routes so parent fleet/page skeleton
 * does not flash before the settings-shaped body.
 */
export default function SettingsLoading() {
  return (
    <div className="captain-page captain-page-constrained fleet-atmosphere profile-page-shell">
      <CompactPageHeaderSkeleton />
      <div className="captain-page-body">
        <SettingsContentSkeleton />
      </div>
    </div>
  );
}
