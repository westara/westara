import type { Metadata } from "next";

import { OpsMarketDataIntegrationPanel } from "@/components/ops/market-data-integration-panel";
import { requireOpsPageAccess } from "@/lib/ops/saas-ops-guard";

export const metadata: Metadata = {
  title: "Market data · Captain Ops",
};

export default async function OpsMarketDataPage() {
  await requireOpsPageAccess("platform:health", {
    callbackPath: "/ops/market-data",
  });

  // Audit is recorded once by GET /api/ops/market-data-integration.

  return <OpsMarketDataIntegrationPanel />;
}
