import type { Metadata } from "next";

import { OpsLegalPanel } from "@/components/ops/ops-legal-panel";
import { logOpsPageView } from "@/lib/ops/ops-page-audit";
import { requireOpsPageAccess } from "@/lib/ops/saas-ops-guard";

export const metadata: Metadata = {
  title: "Legal · Captain Ops",
};

export default async function OpsLegalPage() {
  const access = await requireOpsPageAccess("platform:health", {
    callbackPath: "/ops/legal",
  });

  await logOpsPageView(access.userId, "ops.legal_view");

  return <OpsLegalPanel />;
}
