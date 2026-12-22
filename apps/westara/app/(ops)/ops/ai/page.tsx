import type { Metadata } from "next";
import { Suspense } from "react";

import { OpsAiWorkspace } from "@/components/ops/ops-ai-workspace";
import { OpsPageSkeleton } from "@/components/ops/ops-page-skeleton";
import { requireOpsPageAccess } from "@/lib/ops/saas-ops-guard";

export const metadata: Metadata = {
  title: "AI · Captain Ops",
};

export default async function OpsAiPage() {
  await requireOpsPageAccess("platform:ai_usage", {
    callbackPath: "/ops/ai",
  });

  return (
    <Suspense fallback={<OpsPageSkeleton />}>
      <OpsAiWorkspace />
    </Suspense>
  );
}
