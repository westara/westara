import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { SettingsContentSkeleton } from "@/components/captain/captain-loading-skeletons";
import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import { IntegrationsPanel } from "@/components/captain/integrations/integrations-panel";
import { getSession } from "@/lib/auth/session";
import { loadBankAisPlatformStatus } from "@/lib/captain/bank-ais/bank-ais-service";
import { loadDataStatusSnapshot } from "@/lib/captain/integrations/data-status";
import { buildDataStatusRows } from "@/lib/captain/integrations/data-status-shared";
import { getPricingIntegrationStatus } from "@/lib/captain/integrations/pricing-integration";
import { getXaiIntegrationStatus } from "@/lib/captain/integrations/xai-integration";
import {
  XAI_DAILY_MESSAGE_LIMIT,
  XAI_DEFAULT_MODEL_ID,
} from "@/lib/captain/integrations/xai-integration-shared";
import { isSaaS } from "@/lib/deployment/mode";
import { getHouseholdForDataScope } from "@/lib/entitlements/household";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.settingsIntegrations");
  return { title: t("title"), description: t("description") };
}

export default async function IntegrationsSettingsPage() {
  const session = await getSession();
  const userId = session?.user?.id;
  const [xai, pricing, bankAis, t, household] = await Promise.all([
    userId != null
      ? getXaiIntegrationStatus(userId)
      : Promise.resolve({
          modelOverride: null,
          useHeavyForTrading: false,
          configured: false,
          keySource: "none" as const,
          apiKeyMasked: null,
          hasUserApiKey: false,
          modelId: XAI_DEFAULT_MODEL_ID,
          envModelId: XAI_DEFAULT_MODEL_ID,
          // SaaS: monthly KI credits, no daily cap. Self-host keeps 80/day.
          dailyLimit: isSaaS() ? 0 : XAI_DAILY_MESSAGE_LIMIT,
          dailyUsed: 0,
          hasConversation: false,
          conversationUpdatedAt: null,
          planId: null,
          grokIncludedWithPlan: false,
          platformGrokEnabled: false,
        }),
    userId != null
      ? getPricingIntegrationStatus(userId)
      : Promise.resolve({
          polygon: {
            configured: false,
            keySource: "none" as const,
            apiKeyMasked: null,
            hasUserApiKey: false,
          },
          coingecko: {
            configured: true,
            keySource: "free" as const,
            apiKeyMasked: null,
            hasUserApiKey: false,
          },
          finnhub: {
            configured: false,
            keySource: "none" as const,
            apiKeyMasked: null,
            hasUserApiKey: false,
          },
          stocksReady: false,
          bitcoinReady: true,
          stocksChain: ["No stock provider configured"],
          lastRefreshAt: null,
          cache: { totalSymbols: 0, freshCount: 0, staleCount: 0 },
          sampleQuotes: [],
          userKeysAllowed: false,
          managedByPlatform: true,
        }),
    userId != null
      ? loadBankAisPlatformStatus(userId)
      : Promise.resolve({
          configured: false,
          entitled: false,
          connections: [],
        }),
    getTranslations("pages.settingsIntegrations"),
    userId != null ? getHouseholdForDataScope(userId) : Promise.resolve(null),
  ]);

  const now = new Date();
  const syncNowIso = now.toISOString();
  const dataStatus =
    userId != null
      ? buildDataStatusRows(
          await loadDataStatusSnapshot({
            userId,
            bankConnections: bankAis.connections,
          }),
          now.getTime(),
        )
      : null;

  return (
    <CaptainPageShell
      eyebrow={t("eyebrow")}
      title={t("title")}
      description={t("shellDescription")}
      compact
      showDescription
      className="profile-page-shell"
    >
      <Suspense fallback={<SettingsContentSkeleton />}>
        <IntegrationsPanel
          xai={xai}
          pricing={pricing}
          bankAis={bankAis}
          syncNowIso={syncNowIso}
          householdId={household?.id ?? null}
          dataStatus={dataStatus}
        />
      </Suspense>
    </CaptainPageShell>
  );
}
