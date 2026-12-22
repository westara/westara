import { OpsPageSkeleton } from "@/components/ops/ops-page-skeleton";

/** Sync leaf skeleton — do not make this async (avoids double flicker). */
export default function OpsLoading() {
  return <OpsPageSkeleton />;
}
