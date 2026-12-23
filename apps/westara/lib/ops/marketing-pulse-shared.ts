/**
 * Client-safe types for the `/ops/marketing` Live weekly growth pulse &
 * public launch-gate truth strip.
 */

import type {
  FunnelAttributionBucket,
  FunnelWeek,
} from "@/lib/analytics/funnel-shared";
import type { UmamiMetricRow } from "@/lib/analytics/umami-funnel-shared";
import type { PostizOpsSnapshot } from "@/lib/ops/postiz-ops-shared";

export type MarketingLaunchGates = {
  subscriptionsEnabled: boolean;
  trialDays: number;
  liveBankSyncPublic: boolean;
  btcPayPublic: boolean;
};

export type OpsMarketingPulseSnapshot = {
  generatedAt: string;
  umamiConnected: boolean;
  currentWeek: FunnelWeek | null;
  previousWeek: FunnelWeek | null;
  windowDays: number;
  topSources: FunnelAttributionBucket[];
  topCampaigns: FunnelAttributionBucket[];
  topRefs: FunnelAttributionBucket[];
  umamiSources: UmamiMetricRow[];
  umamiCampaigns: UmamiMetricRow[];
  launchGates: MarketingLaunchGates;
  postiz: PostizOpsSnapshot;
};
