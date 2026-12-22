import type { Metadata } from "next";
import { Suspense } from "react";

import { OpsGrantsWorkspace } from "@/components/ops/grants-workspace";
import { requireOpsPageAccess } from "@/lib/ops/saas-ops-guard";

export const metadata: Metadata = {
  title: "Grants · Captain Ops",
};

export default async function OpsBillingPage() {
  await requireOpsPageAccess("billing:comped", {
    callbackPath: "/ops/billing",
  });

  return (
    <Suspense
      fallback={
        <p className="text-sm text-[var(--ops-muted)]">Loading grants…</p>
      }
    >
      <OpsGrantsWorkspace />
    </Suspense>
  );
}
