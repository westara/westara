import type { Metadata } from "next";
import { Suspense } from "react";
import { OpsPageSkeleton } from "@/components/ops/ops-page-skeleton";
import { OpsSupportQueuePanel } from "@/components/ops/ops-support-queue-panel";
import { logOpsPageView } from "@/lib/ops/ops-page-audit";
import { requireOpsPageAccess } from "@/lib/ops/saas-ops-guard";

export const metadata: Metadata = {
  title: "Support · Captain Ops",
};

/** In-app "Hilfe & Kontakt" queue (open and waiting). */
export default async function OpsSupportPage() {
  const access = await requireOpsPageAccess("support:view", {
    callbackPath: "/ops/support",
  });
  await logOpsPageView(access.userId, "ops.support_list");

  return (
    <Suspense fallback={<OpsPageSkeleton />}>
      <OpsSupportQueuePanel />
    </Suspense>
  );
}
