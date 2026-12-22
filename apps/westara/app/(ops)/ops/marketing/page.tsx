import type { Metadata } from "next";
import { Suspense } from "react";

import { OpsMarketingWorkspace } from "@/components/ops/marketing-workspace";
import { requireOpsPageAccess } from "@/lib/ops/saas-ops-guard";

export const metadata: Metadata = {
  title: "Marketing · Captain Ops",
};

export default async function OpsMarketingPage() {
  await requireOpsPageAccess("billing:comped", {
    callbackPath: "/ops/marketing",
  });

  return (
    <Suspense
      fallback={
        <p className="text-sm text-[var(--ops-muted)]">Loading marketing…</p>
      }
    >
      <OpsMarketingWorkspace />
    </Suspense>
  );
}
