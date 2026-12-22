import {
  CompactPageHeaderSkeleton,
  HelpFaqSkeleton,
} from "@/components/captain/captain-loading-skeletons";

/**
 * Sync only — never await here.
 * Keeps Help & Learn shape during navigation (avoids generic page skeleton).
 */
export default function HelpLoading() {
  return (
    <div className="captain-page captain-page-constrained fleet-atmosphere profile-page-shell">
      <CompactPageHeaderSkeleton />
      <div className="captain-page-body">
        <HelpFaqSkeleton />
      </div>
    </div>
  );
}
