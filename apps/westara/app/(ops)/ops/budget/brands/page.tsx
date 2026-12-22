import type { Metadata } from "next";

import { OpsImportBrandsPanel } from "@/components/ops/ops-import-brands-panel";
import { logOpsPageView } from "@/lib/ops/ops-page-audit";
import { requireOpsPageAccess } from "@/lib/ops/saas-ops-guard";

export const metadata: Metadata = {
  title: "Category locks · Captain Ops",
};

export default async function OpsImportBrandsPage() {
  const access = await requireOpsPageAccess("platform:health", {
    callbackPath: "/ops/budget/brands",
  });

  await logOpsPageView(access.userId, "ops.import_brands_view");

  return <OpsImportBrandsPanel />;
}
