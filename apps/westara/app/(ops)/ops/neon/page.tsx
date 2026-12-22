import type { Metadata } from "next";

import { OpsNeonPanel } from "@/components/ops/neon-ops-panel";
import { requireOpsPageAccess } from "@/lib/ops/saas-ops-guard";

export const metadata: Metadata = {
  title: "Database · Captain Ops",
};

export default async function OpsNeonPage() {
  await requireOpsPageAccess("platform:health", {
    callbackPath: "/ops/neon",
  });

  // Audit is recorded once by GET /api/ops/neon-posture (avoid double ops.neon_view).

  return <OpsNeonPanel />;
}
