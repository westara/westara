/**
 * Page shell phase labels for Grok-backed captain pages (Budget AI, etc.).
 * Pure mapping — i18n labels supplied by the caller.
 */

import {
  type GrokPathKind,
  resolveGrokConnectionPath,
} from "@/lib/captain/integrations/grok-connection-path-shared";
import type { XaiKeySource } from "@/lib/captain/integrations/xai-integration-shared";

export type GrokPhaseStatusInput = {
  configured: boolean;
  keySource: XaiKeySource;
  grokIncludedWithPlan: boolean;
  platformGrokEnabled: boolean;
  hasUserApiKey?: boolean;
};

export type GrokPhaseLabels = {
  liveYourKey: string;
  liveIncluded: string;
  setupNeeded: string;
  planRequired: string;
  notConnected: string;
};

export function resolveGrokPagePhaseKind(
  status: GrokPhaseStatusInput,
): GrokPathKind {
  return resolveGrokConnectionPath(status).kind;
}

export function labelForGrokPagePhase(
  kind: GrokPathKind,
  labels: GrokPhaseLabels,
): string {
  switch (kind) {
    case "live_byok":
      return labels.liveYourKey;
    case "live_platform":
      return labels.liveIncluded;
    case "included_setup":
      return labels.setupNeeded;
    case "plan_required":
      return labels.planRequired;
    default:
      return labels.notConnected;
  }
}
