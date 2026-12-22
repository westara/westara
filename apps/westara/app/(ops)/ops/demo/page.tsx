import type { Metadata } from "next";

import { OpsDemoTenantsPanel } from "@/components/ops/ops-demo-tenants-panel";
import { requireSuperAdminPageAccess } from "@/lib/ops/saas-ops-guard";

export const metadata: Metadata = {
  title: "Demo tenants · Captain Ops",
};

export default async function OpsDemoTenantsPage() {
  await requireSuperAdminPageAccess();
  return <OpsDemoTenantsPanel />;
}
