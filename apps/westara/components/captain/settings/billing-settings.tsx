"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { SaasBillingPanel } from "@/components/captain/saas-billing-panel";
import { ContractActionsCard } from "@/components/captain/settings/contract-actions-card";
import { SettingsCrossNav } from "@/components/captain/settings/settings-cross-nav";
import { useDeployment } from "@/hooks/use-deployment";
import { useHouseholdCopy } from "@/hooks/use-household-copy";
import type { BillingUsageLoadState } from "@/lib/billing/billing-usage-load-shared";
import { parseSaasHighlightPlanId } from "@/lib/billing/subscriptions-shared";
import type { HouseholdUsagePanel } from "@/lib/household/household-shared";

/**
 * SaaS tarif & usage — plan cards, quotas, checkout.
 * Collaboration (members/invites) lives on /settings/household.
 *
 * Loading: SaasBillingPanel owns the single billing skeleton (no outer gate).
 * Usage loads after mount with explicit load state (no false-empty).
 * Cross-nav reveals after the panel finishes its first paint.
 * Legal / Widerruf lives only on Review & pay (not a second wall here).
 */
export function BillingSettings() {
  const h = useHouseholdCopy();
  const runtime = useDeployment();
  const searchParams = useSearchParams();
  const [usage, setUsage] = useState<HouseholdUsagePanel | null>(null);
  const [usageLoadState, setUsageLoadState] =
    useState<BillingUsageLoadState>("loading");
  const [panelReady, setPanelReady] = useState(false);
  const usageRequestId = useRef(0);

  const subscriptionResult = searchParams.get("subscription");
  const highlightPlanId = parseSaasHighlightPlanId(searchParams.get("plan"));
  const checkoutSource = searchParams.get("source");
  const offerSlug = searchParams.get("offer");
  const promoCode = searchParams.get("promo");

  const handleContentReadyChange = useCallback((ready: boolean) => {
    setPanelReady(ready);
  }, []);

  const applyUsageResult = useCallback(
    (requestId: number, next: HouseholdUsagePanel | null, ok: boolean) => {
      if (requestId !== usageRequestId.current) return;
      setUsage(next);
      setUsageLoadState(ok && next ? "ready" : "error");
    },
    [],
  );

  /** Promise-chain fetch so setState only runs in async .then (lint-safe). */
  const startUsageFetch = useCallback(() => {
    if (runtime.mode === "sovereign") return;

    const requestId = ++usageRequestId.current;
    void fetch("/api/settings/household/usage")
      .then(async (usageRes) => {
        if (!usageRes.ok) {
          applyUsageResult(requestId, null, false);
          return;
        }
        const usageData = (await usageRes.json()) as {
          usage?: HouseholdUsagePanel;
        };
        applyUsageResult(requestId, usageData.usage ?? null, true);
      })
      .catch(() => {
        applyUsageResult(requestId, null, false);
      });
  }, [applyUsageResult, runtime.mode]);

  const retryUsage = useCallback(() => {
    setUsageLoadState("loading");
    startUsageFetch();
  }, [startUsageFetch]);

  useEffect(() => {
    if (runtime.mode === "sovereign") return;
    startUsageFetch();
    return () => {
      usageRequestId.current += 1;
    };
  }, [runtime.mode, startUsageFetch]);

  if (runtime.mode === "sovereign") {
    return (
      <p className="py-8 text-center captain-type-meta text-muted-foreground">
        {h.usage.sovereign}
      </p>
    );
  }

  return (
    <div className="profile-settings-root fleet-stagger space-y-6 pb-12 sm:pb-16">
      <SaasBillingPanel
        usage={usage}
        usageLoadState={usageLoadState}
        subscriptionResult={subscriptionResult}
        highlightPlanId={highlightPlanId}
        checkoutSource={checkoutSource}
        offerSlug={offerSlug}
        promoCode={promoCode}
        onBillingRefresh={retryUsage}
        onContentReadyChange={handleContentReadyChange}
        /* § 312k / § 356a entry on Plans only (public pages stay the legal home). */
        plansFooter={<ContractActionsCard />}
      />

      {/* Legal / Widerruf weight lives on Review & pay only — not a second wall on the plan page. */}
      {panelReady ? (
        <SettingsCrossNav
          ariaLabel={h.nav.ariaLabel}
          links={[
            { href: "/settings/household", label: h.links.household },
            { href: "/settings/profile", label: h.links.profile },
          ]}
        />
      ) : null}
    </div>
  );
}
