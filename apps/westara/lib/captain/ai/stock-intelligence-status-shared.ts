/**
 * Client-safe Radar / War Room xAI connection badge state.
 * Delegates to shared Grok path vocabulary (Hub + Ops use the same kinds).
 */

import {
  type GrokPathKind,
  type GrokPathTone,
  resolveGrokConnectionPath,
} from "@/lib/captain/integrations/grok-connection-path-shared";
import type { XaiKeySource } from "@/lib/captain/integrations/xai-integration-shared";

export type RadarXaiConnectionStatus = {
  configured: boolean;
  keySource: XaiKeySource;
  grokIncludedWithPlan: boolean;
  platformGrokEnabled: boolean;
};

/** @deprecated Prefer GrokPathKind — kept for existing call sites. */
export type RadarXaiBadgeKind =
  | "live_user"
  | "live_env"
  | "setup_needed"
  | "plan_required"
  | "not_connected";

export type RadarXaiBadgeTone = GrokPathTone;

function pathKindToLegacyBadge(kind: GrokPathKind): RadarXaiBadgeKind {
  switch (kind) {
    case "live_byok":
      return "live_user";
    case "live_platform":
      return "live_env";
    case "included_setup":
      return "setup_needed";
    case "plan_required":
      return "plan_required";
    default:
      return "not_connected";
  }
}

/**
 * Resolve a calm, accurate connection label for Radar stock intelligence.
 */
export function resolveRadarXaiBadgeKind(
  status: RadarXaiConnectionStatus,
): RadarXaiBadgeKind {
  const snap = resolveGrokConnectionPath(status);
  return pathKindToLegacyBadge(snap.kind);
}

export function radarXaiBadgeTone(kind: RadarXaiBadgeKind): RadarXaiBadgeTone {
  if (kind === "live_user" || kind === "live_env") return "live";
  if (kind === "setup_needed" || kind === "plan_required") return "warn";
  return "idle";
}

/** Map Grok path kind → CaptainStatusPill tone (light/dark ready). */
export function radarXaiStatusPillTone(
  kind: RadarXaiBadgeKind,
): "ok" | "warn" | "idle" {
  const tone = radarXaiBadgeTone(kind);
  if (tone === "live") return "ok";
  if (tone === "warn") return "warn";
  return "idle";
}

/** Minimal props for GrokErrorCard context from page-loaded status. */
export function radarXaiErrorContext(
  status: Pick<
    RadarXaiConnectionStatus,
    "grokIncludedWithPlan" | "platformGrokEnabled"
  >,
) {
  return {
    grokIncludedWithPlan: status.grokIncludedWithPlan,
    platformGrokEnabled: status.platformGrokEnabled,
  };
}
