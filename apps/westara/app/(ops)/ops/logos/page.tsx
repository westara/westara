import type { Metadata } from "next";

import { MerchantLogosOpsPanel } from "@/components/ops/merchant-logos-ops-panel";
import { requireOpsPageAccess } from "@/lib/ops/saas-ops-guard";

export const metadata: Metadata = {
  title: "Merchant marks · Captain Ops",
};

export default async function OpsLogosPage() {
  await requireOpsPageAccess("platform:health", {
    callbackPath: "/ops/logos",
  });

  // Audit is recorded once by GET /api/ops/merchant-logos.

  return <MerchantLogosOpsPanel />;
}
