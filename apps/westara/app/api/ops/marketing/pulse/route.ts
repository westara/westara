import { loadProductFunnelWeeks } from "@/lib/analytics/funnel-query";
import { summarizeWeeklyFunnelPulse } from "@/lib/analytics/funnel-shared";
import {
  loadUmamiAttribution,
  loadUmamiFunnel,
} from "@/lib/analytics/umami-funnel-query";
import {
  getSaasTrialDays,
  isSubscriptionBillingEnabled,
} from "@/lib/billing/config";
import { finapiAccessHostIsSandbox } from "@/lib/captain/account-aggregation/finapi-env-shared";
import { liveConnectSecretsPresent } from "@/lib/captain/live-connect/live-connect-ready";
import type { OpsMarketingPulseSnapshot } from "@/lib/ops/marketing-pulse-shared";
import {
  policyBtcpayEnabled,
  policyLiveConnectNewConnects,
} from "@/lib/ops/platform-policy";
import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";
import { loadPostizOpsSnapshot } from "@/lib/ops/postiz-ops";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

export const dynamic = "force-dynamic";

/**
 * Aggregate weekly marketing pulse & public launch-gate status for `/ops/marketing`.
 * Counts only — no user identifiers.
 */
export async function GET() {
  const userId = await requireOpsApiAccess("billing:comped");
  if (userId instanceof Response) return userId;

  try {
    const now = new Date();
    const [report, postiz] = await Promise.all([
      loadProductFunnelWeeks(now),
      loadPostizOpsSnapshot({ now }),
      ensurePlatformRuntimeSettingsLoaded().catch(() => null),
    ]);
    const [umami, umamiAttr] = await Promise.all([
      loadUmamiFunnel(report.weeks),
      loadUmamiAttribution(28, now),
    ]);
    const weekly = summarizeWeeklyFunnelPulse(umami.weeks);

    const liveBankSyncPublic =
      liveConnectSecretsPresent("finapi") &&
      policyLiveConnectNewConnects("finapi") &&
      !finapiAccessHostIsSandbox();

    const pulse: OpsMarketingPulseSnapshot = {
      generatedAt: now.toISOString(),
      umamiConnected: umami.connected,
      currentWeek: weekly.current,
      previousWeek: weekly.previous,
      windowDays: report.attribution28d.windowDays,
      topSources: report.attribution28d.bySource.slice(0, 5),
      topCampaigns: report.attribution28d.byCampaign.slice(0, 5),
      topRefs: report.attribution28d.byRef.slice(0, 10),
      umamiSources: (umamiAttr?.bySource ?? []).slice(0, 5),
      umamiCampaigns: (umamiAttr?.byCampaign ?? []).slice(0, 5),
      launchGates: {
        subscriptionsEnabled: isSubscriptionBillingEnabled(),
        trialDays: getSaasTrialDays(),
        liveBankSyncPublic,
        btcPayPublic: policyBtcpayEnabled(),
      },
      postiz,
    };

    return Response.json({ pulse });
  } catch (err) {
    console.error(
      "[api/ops/marketing/pulse]",
      err instanceof Error ? err.name : "error",
    );
    return Response.json(
      { error: "Could not load marketing pulse" },
      { status: 500 },
    );
  }
}
