import type { Metadata } from "next";
import { Suspense } from "react";

import { OpsAuditViewerPanel } from "@/components/ops/audit-viewer-panel";
import { OpsPageSkeleton } from "@/components/ops/ops-page-skeleton";
import { logOpsPageView } from "@/lib/ops/ops-page-audit";
import { requireOpsPageAccess } from "@/lib/ops/saas-ops-guard";
import { hasSuperAdminRole } from "@/lib/ops/staff-roles-shared";

export const metadata: Metadata = {
  title: "Audit · Captain Ops",
};

export default async function OpsAuditPage() {
  const access = await requireOpsPageAccess("audit:view", {
    callbackPath: "/ops/audit",
  });

  await logOpsPageView(access.userId, "ops.audit_view");

  return (
    <Suspense fallback={<OpsPageSkeleton />}>
      <OpsAuditViewerPanel
        canExportAudit={hasSuperAdminRole(access.roles)}
        canViewCronAudit={
          access.roles.includes("platform") || hasSuperAdminRole(access.roles)
        }
      />
    </Suspense>
  );
}
