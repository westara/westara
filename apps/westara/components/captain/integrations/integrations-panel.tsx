"use client";

import { SETTINGS_BILLING_PATH } from "@captain/billing-shared";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { CaptainMotionStagger } from "@/components/captain/captain-motion-stagger";
import {
  type IntegrationConnectionStatus,
  IntegrationStatusStrip,
} from "@/components/captain/integration-shell";
import { DataStatusPanel } from "@/components/captain/integrations/data-status-panel";
import { TradingViewSignalsPanel } from "@/components/captain/integrations/tradingview-signals-panel";
import { NoBuiltInAiNotice } from "@/components/captain/intelligence/no-built-in-ai-notice";
import { IntelligenceIntegrationStatus } from "@/components/captain/intelligence-integration-status";
import { MarketDataIntegrationPanel } from "@/components/captain/market-data-integration-panel";
import { IntegrationsPageNotices } from "@/components/captain/notices/notice-surfaces";
import { OpenBankingIntegrationTeaser } from "@/components/captain/open-banking-integration-teaser";
import { SettingsCrossNav } from "@/components/captain/settings/settings-cross-nav";
import { useIntegrationsCopy } from "@/hooks/use-integrations-copy";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { bankAisIntegrationsStripStatus } from "@/lib/captain/bank-ais/bank-ais-chrome-shared";
import type { BankAisPlatformStatus } from "@/lib/captain/bank-ais/bank-ais-shared";
import type { DataStatusRow } from "@/lib/captain/integrations/data-status-shared";
import {
  grokPathToIntegrationStatus,
  resolveGrokConnectionPath,
} from "@/lib/captain/integrations/grok-connection-path-shared";
import type { PricingIntegrationStatus } from "@/lib/captain/integrations/pricing-integration-shared";
import type { XaiIntegrationStatus } from "@/lib/captain/integrations/xai-integration-shared";
import type { TradingViewWebhookStatus } from "@/lib/captain/tradingview/tradingview-types-shared";

type IntegrationsPanelProps = {
  /** Null hides the AI card and its strip item (self-host). */
  xai: XaiIntegrationStatus | null;
  pricing: PricingIntegrationStatus;
  bankAis?: BankAisPlatformStatus | null;
  /** Server render instant forwarded to bank sync whispers. */
  syncNowIso: string;
  /** Data-scope household. Account notices snooze per household. */
  /** Datenstand rows (signed-in only). */
  dataStatus?: readonly DataStatusRow[] | null;
};

const TAB_TO_ANCHOR: Record<string, string> = {
  datenstand: "datenstand",
  intelligence: "intelligence",
  "market-data": "market-data",
  market: "market-data",
  pricing: "market-data",
  brokers: "brokers",
  banks: "brokers",
  "open-banking": "brokers",
  tradingview: "tradingview",
};

function marketDataStatus(
  pricing: PricingIntegrationStatus,
): IntegrationConnectionStatus {
  if (pricing.managedByPlatform) {
    if (pricing.stocksReady && pricing.bitcoinReady) return "connected";
    if (pricing.bitcoinReady || pricing.stocksReady) return "setup";
    return "idle";
  }
  if (pricing.polygon.configured && pricing.bitcoinReady) return "connected";
  if (pricing.bitcoinReady) return "setup";
  return "idle";
}

function bankAisStatus(
  bankAis: BankAisPlatformStatus | null | undefined,
): IntegrationConnectionStatus {
  return bankAisIntegrationsStripStatus({
    configured: bankAis?.configured,
    entitled: bankAis?.entitled,
    connections: bankAis?.connections,
  });
}

function scrollToIntegrationAnchor(anchorId: string) {
  const el = document.getElementById(anchorId);
  if (!el) return;
  const reduceMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  el.scrollIntoView({
    behavior: reduceMotion ? "auto" : "smooth",
    block: "start",
  });
}

export function IntegrationsPanel({
  xai,
  pricing,
  bankAis = null,
  syncNowIso,
  dataStatus = null,
}: IntegrationsPanelProps) {
  const copy = useIntegrationsCopy();
  const tradingViewCopy = useTranslations("tradingview");
  const searchParams = useSearchParams();
  const tradingViewStatus = useQuery({
    queryKey: ["tradingview", "webhook"],
    queryFn: () =>
      captainFetchJson<TradingViewWebhookStatus>("/api/tradingview/webhook"),
  });

  // Legacy ?tab=brokers|… → scroll to section once
  const tabScrollHandled = useRef(false);
  useEffect(() => {
    if (tabScrollHandled.current) return;
    const tab = searchParams.get("tab");
    if (!tab) return;
    const anchor = TAB_TO_ANCHOR[tab];
    if (!anchor) return;
    tabScrollHandled.current = true;
    // Defer until layout paints section ids
    requestAnimationFrame(() => {
      scrollToIntegrationAnchor(anchor);
    });
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.delete("tab");
      const hash = `#${anchor}`;
      window.history.replaceState(
        {},
        "",
        `${url.pathname}${url.search}${hash}`,
      );
    }
  }, [searchParams]);

  const grokStatus = xai
    ? grokPathToIntegrationStatus(
        resolveGrokConnectionPath({
          configured: xai.configured,
          keySource: xai.keySource,
          grokIncludedWithPlan: xai.grokIncludedWithPlan,
          platformGrokEnabled: xai.platformGrokEnabled,
          hasUserApiKey: xai.hasUserApiKey,
          planId: xai.planId,
        }).kind,
      )
    : null;

  const statusShort = {
    connected: null as string | null,
    setup: copy.status.setup,
    idle: copy.status.idle,
    soon: copy.status.soon,
  };

  const pricingStatus = marketDataStatus(pricing);
  const openBankingStatus = bankAisStatus(bankAis);
  const tradingViewStripStatus: IntegrationConnectionStatus = tradingViewStatus
    .data?.active
    ? "connected"
    : "idle";

  const statusItems = [
    ...(grokStatus
      ? [
          {
            id: "xai",
            label: copy.strip.grok,
            status: grokStatus,
            shortLabel: statusShort[grokStatus],
          },
        ]
      : []),
    {
      id: "market-data",
      label: copy.strip.marketData,
      status: pricingStatus,
      shortLabel: statusShort[pricingStatus],
    },
    {
      id: "brokers",
      label: copy.openBanking.connectionsTitle,
      status: openBankingStatus,
      shortLabel: statusShort[openBankingStatus],
    },
    {
      id: "tradingview",
      label: tradingViewCopy("holdingTitle"),
      status: tradingViewStripStatus,
      shortLabel:
        tradingViewStripStatus === "connected"
          ? null
          : tradingViewStatus.isSuccess
            ? statusShort.idle
            : null,
    },
  ];

  return (
    <CaptainMotionStagger
      staggerKpis={false}
      className="profile-settings-root profile-settings-root--stack"
    >
      <IntegrationsPageNotices connections={bankAis?.connections ?? []} />

      <IntegrationStatusStrip
        items={statusItems}
        ariaLabel={copy.statusNavAria}
      />

      {dataStatus ? <DataStatusPanel rows={dataStatus} /> : null}

      {xai ? (
        <IntelligenceIntegrationStatus initial={xai} />
      ) : (
        <section id="intelligence" className="scroll-mt-28">
          <NoBuiltInAiNotice source="self_hosted" />
        </section>
      )}

      <MarketDataIntegrationPanel initial={pricing} />

      <OpenBankingIntegrationTeaser
        initialStatus={bankAis}
        syncNowIso={syncNowIso}
      />

      <TradingViewSignalsPanel />

      <SettingsCrossNav
        ariaLabel={copy.footer.navAria}
        links={[
          { href: "/settings/profile", label: copy.footer.profile },
          { href: "/settings/household", label: copy.footer.household },
          { href: SETTINGS_BILLING_PATH, label: copy.footer.billing },
        ]}
      />
    </CaptainMotionStagger>
  );
}

/** @deprecated Use IntegrationsPanel */
export const BrokerConnectorsPanel = IntegrationsPanel;
