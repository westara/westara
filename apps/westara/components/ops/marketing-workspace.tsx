"use client";

import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect } from "react";

import { OpsMarketingActivationPanel } from "@/components/ops/marketing-activation-panel";
import { OpsMarketingCampaignsPanel } from "@/components/ops/marketing-campaigns-panel";
import { OPS_GTM_QUERY_KEY } from "@/components/ops/marketing-gtm-ui-shared";
import { OpsMarketingLivePanel } from "@/components/ops/marketing-live-panel";
import { OpsMarketingOffersPanel } from "@/components/ops/marketing-offers-panel";
import { OpsPageTabs } from "@/components/ops/ops-detail-sheet";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsNotesOptInPanel } from "@/components/ops/ops-notes-opt-in-panel";
import { OpsPageHeader } from "@/components/ops/ops-page-header";
import { Button } from "@/components/ui/button";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import {
  type GtmWorkspaceSnapshot,
  type OpsMarketingPageTab,
  parseOpsMarketingPageTab,
} from "@/lib/billing/gtm-shared";
import { cn } from "@/lib/utils";

const MARKETING_TAB_OPTIONS: {
  id: OpsMarketingPageTab;
  label: string;
}[] = [
  { id: "live", label: "Live" },
  { id: "offers", label: "Offers" },
  { id: "campaigns", label: "In-app promos" },
  { id: "activation", label: "Activation" },
  { id: "notes", label: "Notizen" },
];

/**
 * Marketing GTM workspace: Live · Offers · Campaigns · Activation.
 * Grants live on `/ops/billing` ({@link OpsGrantsWorkspace}).
 */
export function OpsMarketingWorkspace() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab");
  const marketingTab = parseOpsMarketingPageTab(rawTab);

  useEffect(() => {
    if (rawTab === "exceptions") {
      router.replace("/ops/billing");
      return;
    }
    if (rawTab === "overview") {
      router.replace("/ops/marketing");
      return;
    }
    if (rawTab === "catalog") {
      router.replace("/ops/marketing?tab=offers");
    }
  }, [rawTab, router]);

  const setMarketingTab = useCallback(
    (next: OpsMarketingPageTab) => {
      const params = new URLSearchParams(searchParams.toString());
      if (next === "live") params.delete("tab");
      else params.set("tab", next);
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: OPS_GTM_QUERY_KEY,
    queryFn: async () => {
      const body = await captainFetchJson<{
        workspace?: GtmWorkspaceSnapshot;
      }>("/api/ops/billing/gtm");
      if (!body.workspace) throw new Error("Invalid workspace response");
      return body.workspace;
    },
  });

  const pageTitle =
    marketingTab === "campaigns"
      ? "In-app promos"
      : marketingTab === "activation"
        ? "Activation"
        : marketingTab === "offers"
          ? "Offers"
          : marketingTab === "notes"
            ? "Notizen"
            : "Live";

  const pageDescription =
    marketingTab === "campaigns"
      ? "Time-boxed in-app promo offers and Stripe coupons across product surfaces."
      : marketingTab === "activation"
        ? "Getting started chrome, starter account shells, and early-activation funnel stats."
        : marketingTab === "offers"
          ? "Public plan presentation and Stripe SKUs. Plan ladder is read-only reference."
          : marketingTab === "notes"
            ? "Confirmed notes opt-in ledger and Resend newsletter drafts."
            : "Weekly growth pulse, launch gates, UTM link builder, and live product surfaces.";

  return (
    <>
      <OpsPageHeader
        title={pageTitle}
        description={pageDescription}
        backHref="/ops"
        actions={
          marketingTab !== "activation" && marketingTab !== "notes" ? (
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              disabled={isFetching}
              onClick={() => void refetch()}
            >
              <RefreshCw
                className={cn("size-3.5", isFetching && "ops-spin")}
                aria-hidden
              />
              Refresh
            </Button>
          ) : null
        }
      />

      <div className="mb-6">
        <OpsPageTabs
          aria-label="Marketing sections"
          activeTab={marketingTab}
          onTabChange={setMarketingTab}
          tabs={MARKETING_TAB_OPTIONS}
        />
      </div>

      {error && marketingTab !== "activation" && marketingTab !== "notes" ? (
        <div className="mb-4">
          <OpsErrorCard
            title="Could not load marketing workspace"
            message={error.message}
            onRetry={() => void refetch()}
            retrying={isFetching}
          />
        </div>
      ) : null}

      {marketingTab === "live" ? (
        <OpsMarketingLivePanel
          data={data}
          isLoading={isLoading}
          onNavigateTab={setMarketingTab}
        />
      ) : null}

      {marketingTab === "offers" ? (
        <OpsMarketingOffersPanel data={data} isLoading={isLoading} />
      ) : null}

      {marketingTab === "campaigns" ? (
        <OpsMarketingCampaignsPanel data={data} isLoading={isLoading} />
      ) : null}

      {marketingTab === "activation" ? <OpsMarketingActivationPanel /> : null}

      {marketingTab === "notes" ? (
        <OpsNotesOptInPanel
          canPublish={data?.capabilities.canPublish === true}
        />
      ) : null}
    </>
  );
}
