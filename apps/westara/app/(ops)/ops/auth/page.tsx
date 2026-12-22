import type { Metadata } from "next";

import { OpsAuthPanel } from "@/components/ops/ops-auth-panel";
import { logOpsPageView } from "@/lib/ops/ops-page-audit";
import { requireOpsPageAccess } from "@/lib/ops/saas-ops-guard";

export const metadata: Metadata = {
  title: "Auth · Captain Ops",
};

export default async function OpsAuthPage() {
  const access = await requireOpsPageAccess("platform:health", {
    callbackPath: "/ops/auth",
  });

  await logOpsPageView(access.userId, "ops.auth_view");

  return <OpsAuthPanel />;
}
