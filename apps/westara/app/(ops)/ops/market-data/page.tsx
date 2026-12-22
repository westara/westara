import type { Metadata } from "next";

import { OpsMarketDataIntegrationPanel } from "@/components/ops/market-data-integration-panel";
import { OpsPageHeader } from "@/components/ops/ops-page-header";
import { requireOpsPageAccess } from "@/lib/ops/saas-ops-guard";

export const metadata: Metadata = {
  title: "Market data · Captain Ops",
};

export default async function OpsMarketDataPage() {
  await requireOpsPageAccess("platform:health", {
    callbackPath: "/ops/market-data",
  });

  // Audit is recorded once by GET /api/ops/market-data-integration.

  return (
    <>
      <OpsPageHeader
        title="Market data"
        description="Who served last marks, cron skip vs run, and the next tweak. Keys stay in Vercel."
        backHref="/ops"
      />
      <OpsMarketDataIntegrationPanel />
    </>
  );
}
