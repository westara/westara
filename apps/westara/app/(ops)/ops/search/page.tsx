import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { OpsTenantSearchPanel } from "@/components/ops/tenant-search-panel";
import { requireOpsPageAccess } from "@/lib/ops/saas-ops-guard";
import { hasOpsPermission } from "@/lib/ops/staff-permissions-shared";
import {
  buildOpsTenantDetailPath,
  parseOpsTenantDetailTab,
} from "@/lib/ops/tenant-search-shared";

export const metadata: Metadata = {
  title: "Tenants · Captain Ops",
};

export default async function OpsSearchPage({
  searchParams,
}: {
  searchParams: Promise<{ householdId?: string; tab?: string }>;
}) {
  const query = await searchParams;
  if (query.householdId) {
    redirect(
      buildOpsTenantDetailPath(
        query.householdId,
        parseOpsTenantDetailTab(query.tab ?? null),
      ),
    );
  }

  const access = await requireOpsPageAccess("tenant:search", {
    callbackPath: "/ops/search",
  });

  return (
    <Suspense
      fallback={
        <p className="text-sm text-[var(--ops-muted)]">Loading tenants…</p>
      }
    >
      <OpsTenantSearchPanel
        canDeleteTenant={hasOpsPermission(access.roles, "tenant:delete")}
      />
    </Suspense>
  );
}
