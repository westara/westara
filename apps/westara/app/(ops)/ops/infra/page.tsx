import type { Metadata } from "next";

import { OpsInfraPanel } from "@/components/ops/ops-infra-panel";
import { logOpsPageView } from "@/lib/ops/ops-page-audit";
import { requireOpsPageAccess } from "@/lib/ops/saas-ops-guard";

export const metadata: Metadata = {
  title: "Payment infra · Captain Ops",
};

export default async function OpsInfraPage() {
  const access = await requireOpsPageAccess("platform:health", {
    callbackPath: "/ops/infra",
  });

  await logOpsPageView(access.userId, "ops.infra_health_view");

  return <OpsInfraPanel />;
}
