import type { Metadata } from "next";
import { Suspense } from "react";

import { OpsContractRequestsPanel } from "@/components/ops/contract-requests-panel";
import { OpsPageSkeleton } from "@/components/ops/ops-page-skeleton";
import { logOpsPageView } from "@/lib/ops/ops-page-audit";
import { requireOpsPageAccess } from "@/lib/ops/saas-ops-guard";
import { hasOpsPermission } from "@/lib/ops/staff-permissions-shared";
import { hasSuperAdminRole } from "@/lib/ops/staff-roles-shared";

export const metadata: Metadata = {
  title: "Contracts · Captain Ops",
};

export default async function OpsContractsPage() {
  const access = await requireOpsPageAccess("contracts:view", {
    callbackPath: "/ops/contracts",
  });
  await logOpsPageView(access.userId, "ops.contract_requests_list");
  return (
    <Suspense fallback={<OpsPageSkeleton />}>
      <OpsContractRequestsPanel
        canManage={hasOpsPermission(access.roles, "contracts:manage")}
        canExecute={hasSuperAdminRole(access.roles)}
      />
    </Suspense>
  );
}
