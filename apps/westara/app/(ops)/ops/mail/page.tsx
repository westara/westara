import type { Metadata } from "next";

import { OpsMailPanel } from "@/components/ops/ops-mail-panel";
import { logOpsPageView } from "@/lib/ops/ops-page-audit";
import { requireOpsPageAccess } from "@/lib/ops/saas-ops-guard";

export const metadata: Metadata = {
  title: "Mail · Captain Ops",
};

export default async function OpsMailPage() {
  const access = await requireOpsPageAccess("platform:health", {
    callbackPath: "/ops/mail",
  });

  await logOpsPageView(access.userId, "ops.mail_view");

  return <OpsMailPanel />;
}
