"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";

import { OpsCompedPlanPanel } from "@/components/ops/comped-plan-panel";
import { OpsMarketingPartnerRefsCard } from "@/components/ops/marketing-partner-refs-card";
import { OpsPageHeader } from "@/components/ops/ops-page-header";
import { OpsTestCaptainProvisionPanel } from "@/components/ops/test-captain-provision-panel";
import {
  isOpsMarketingTab,
  resolveOpsMarketingTabQuery,
} from "@/lib/billing/gtm-shared";

/**
 * Grants (`/ops/billing`): complimentary Solo/Family + test captains.
 * GTM (Live / Offers / Campaigns) lives on `/ops/marketing`.
 */
export function OpsGrantsWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab");

  useEffect(() => {
    if (rawTab === "exceptions" || rawTab == null) return;
    if (rawTab === "overview") {
      router.replace("/ops/marketing");
      return;
    }
    if (rawTab === "catalog") {
      router.replace("/ops/marketing?tab=offers");
      return;
    }
    if (isOpsMarketingTab(rawTab)) {
      const qs = resolveOpsMarketingTabQuery(rawTab);
      router.replace(qs ? `/ops/marketing?tab=${qs}` : "/ops/marketing");
    }
  }, [rawTab, router]);

  return (
    <>
      <OpsPageHeader
        title="Grants"
        description="Comped Solo/Family and test tenants — not public pricing. Stripe / BTCPay wiring lives under Payment infra."
        backHref="/ops"
      />
      <div className="space-y-6">
        <OpsCompedPlanPanel />
        <OpsMarketingPartnerRefsCard />
        <OpsTestCaptainProvisionPanel />
      </div>
    </>
  );
}
