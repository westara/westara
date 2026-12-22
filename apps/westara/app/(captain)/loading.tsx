import { CaptainRouteLoadingSkeleton } from "@/components/captain/captain-loading-skeletons";

/**
 * Fallback when a captain segment has no local loading.tsx, or a local
 * loading UI is async and suspends (avoid that — see bridge/loading.tsx).
 * Sidebar routes use their own sync skeletons so this generic shell is not a second paint.
 */
export default function CaptainLoading() {
  return <CaptainRouteLoadingSkeleton variant="page" />;
}
