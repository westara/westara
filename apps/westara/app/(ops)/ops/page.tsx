import type { Metadata } from "next";

import { OpsCockpitPanel } from "@/components/ops/ops-cockpit-panel";
import { logOpsPageView } from "@/lib/ops/ops-page-audit";
import { requireOpsPageAccess } from "@/lib/ops/saas-ops-guard";

export const metadata: Metadata = {
  title: "Cockpit · Captain Ops",
};

export default async function OpsIndexPage() {
  const access = await requireOpsPageAccess("ops:access", {
    callbackPath: "/ops",
    onForbidden: "bridge",
  });

  await logOpsPageView(access.userId, "ops.cockpit_view");

  return <OpsCockpitPanel />;
}
