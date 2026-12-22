import type { Metadata } from "next";

import { HoldingLogoOpsCard } from "@/components/ops/holding-logo-ops-card";
import { MerchantLogosOpsPanel } from "@/components/ops/merchant-logos-ops-panel";
import { OpsPageHeader } from "@/components/ops/ops-page-header";
import { requireOpsPageAccess } from "@/lib/ops/saas-ops-guard";

export const metadata: Metadata = {
  title: "Merchant marks · Captain Ops",
};

export default async function OpsLogosPage() {
  await requireOpsPageAccess("platform:health", {
    callbackPath: "/ops/logos",
  });

  // Audit is recorded once by GET /api/ops/merchant-logos.

  return (
    <>
      <OpsPageHeader
        title="Merchant marks"
        description="Logo.dev keys, suggested shops by language, and which cleaned names were asked. A pin stores the picture first. A category lock is the next step."
        backHref="/ops"
      />
      <div className="space-y-5">
        <HoldingLogoOpsCard />
        <MerchantLogosOpsPanel />
      </div>
    </>
  );
}
