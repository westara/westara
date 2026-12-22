import type { Metadata } from "next";

import { OpsConnectPanel } from "@/components/ops/ops-connect-panel";
import { logOpsPageView } from "@/lib/ops/ops-page-audit";
import { requireOpsPageAccess } from "@/lib/ops/saas-ops-guard";

export const metadata: Metadata = {
  title: "Banks & brokers · Captain Ops",
};

export default async function OpsConnectPage() {
  const access = await requireOpsPageAccess("platform:health", {
    callbackPath: "/ops/connect",
  });

  await logOpsPageView(access.userId, "ops.connect_view");

  return <OpsConnectPanel />;
}
