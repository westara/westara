import type { Metadata } from "next";
import { Suspense } from "react";

import { OpsPageSkeleton } from "@/components/ops/ops-page-skeleton";
import { TenantDetailPanel } from "@/components/ops/tenant-detail-sheet";
import { requireOpsPageAccess } from "@/lib/ops/saas-ops-guard";
import { hasOpsPermission } from "@/lib/ops/staff-permissions-shared";
import { hasSuperAdminRole } from "@/lib/ops/staff-roles-shared";

type HouseholdPageProps = {
  params: Promise<{ householdId: string }>;
};

export async function generateMetadata(): Promise<Metadata> {
  return { title: "Household · Captain Ops" };
}

export default async function OpsHouseholdPage({ params }: HouseholdPageProps) {
  const { householdId } = await params;
  const access = await requireOpsPageAccess("tenant:search", {
    callbackPath: `/ops/search/${householdId}`,
  });

  return (
    <Suspense fallback={<OpsPageSkeleton />}>
      <TenantDetailPanel
        householdId={householdId}
        canDelete={hasOpsPermission(access.roles, "tenant:delete")}
        canEditAiAuto={hasSuperAdminRole(access.roles)}
        canViewSupport={hasOpsPermission(access.roles, "support:view")}
      />
    </Suspense>
  );
}
