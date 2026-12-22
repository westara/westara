/**
 * /ops/ai page status — prepaid + wiring. No secrets.
 * War Room / Budget AI stay frozen.
 */

import {
  isXaiFlagshipModelId,
  XAI_API_FLAGSHIP_MODEL,
} from "@/lib/captain/integrations/xai-integration-shared";
import type { OpsAiIntegrationReport } from "@/lib/ops/ai-integration-shared";
import { opsPlatformReadinessLabel } from "@/lib/ops/ai-integration-shared";
import type { OpsHealthStatus } from "@/lib/ops/platform-health-shared";
import type { OpsXaiBillingReport } from "@/lib/ops/xai-billing-shared";
import { formatUsdFromCents } from "@/lib/ops/xai-billing-shared";

export type OpsAiTip = {
  id: string;
  severity: "info" | "warn" | "action";
  title: string;
  detail: string;
};

export function pickAiNextAction(tips: readonly OpsAiTip[]): OpsAiTip | null {
  return (
    tips.find((t) => t.severity === "action") ??
    tips.find((t) => t.severity === "warn") ??
    null
  );
}

export function buildOpsAiTips(input: {
  integration: OpsAiIntegrationReport | null;
  billing: OpsXaiBillingReport | null;
  billingFetchFailed?: boolean;
  integrationFetchFailed?: boolean;
}): OpsAiTip[] {
  const tips: OpsAiTip[] = [];
  const integration = input.integration;
  const billing = input.billing;

  if (input.integrationFetchFailed) {
    tips.push({
      id: "wiring-fetch-failed",
      severity: "action",
      title: "Platform Grok wiring did not load",
      detail: "Refresh. Captains' personal keys stay in Integrations → AI.",
    });
  }

  if (input.billingFetchFailed) {
    tips.push({
      id: "billing-fetch-failed",
      severity: "action",
      title: "xAI billing did not load",
      detail:
        "Refresh. Prepaid sparkline is unavailable until the Management API responds.",
    });
  }

  if (integration?.platformReadiness === "misconfigured") {
    tips.push({
      id: "grok-misconfigured",
      severity: "action",
      title: "Platform Grok is on without XAI_API_KEY",
      detail:
        "Solo/Family see setup errors. Set the inference key in Vercel or turn Platform Grok off on this page.",
    });
  }

  if (billing?.status === "critical") {
    tips.push({
      id: "prepaid-critical",
      severity: "action",
      title: "Platform prepaid is critically low",
      detail:
        "Top up in the xAI console. Captains with BYOK still pay their own key.",
    });
  } else if (billing?.status === "error") {
    tips.push({
      id: "billing-error",
      severity: "action",
      title: "xAI billing could not load",
      detail: billing.statusMessage || "Management API failed. Retry refresh.",
    });
  } else if (billing?.status === "low_balance") {
    tips.push({
      id: "prepaid-low",
      severity: "warn",
      title: "Platform prepaid is low",
      detail:
        "Top up in the xAI console before included Solo/Family inference stops.",
    });
  } else if (billing?.status === "partial") {
    tips.push({
      id: "billing-partial",
      severity: "warn",
      title: "xAI billing is partial",
      detail:
        billing.statusMessage ||
        "Some Management API sections failed. Prepaid may be stale — retry refresh.",
    });
  }

  if (integration?.platformReadiness === "not_provisioned") {
    tips.push({
      id: "grok-not-provisioned",
      severity: "warn",
      title: "No platform inference path",
      detail:
        "Set XAI_API_KEY and enable Platform Grok, or keep BYOK-only and set captain expectations.",
    });
  } else if (integration?.platformReadiness === "byok_only") {
    tips.push({
      id: "grok-byok-only",
      severity: "warn",
      title: "Platform Grok is off — BYOK only",
      detail:
        "Turn Platform Grok on (Now tab) if Solo/Family should use prepaid.",
    });
  }

  if (billing?.status === "not_configured") {
    tips.push({
      id: "billing-mgmt-unset",
      severity: "warn",
      title: "Management API unset — prepaid sparkline hidden",
      detail:
        "Inference can still run. Add the Management key + team id to see prepaid in Ops.",
    });
  }

  if (integration && !integration.integrationSecretsKeyConfigured) {
    tips.push({
      id: "encrypt-missing",
      severity: "warn",
      title: "Encrypt missing — captains cannot store a personal Grok key",
      detail:
        "Set INTEGRATION_SECRETS_KEY. Platform included path does not need it.",
    });
  }

  const staleSlots = (integration?.effectiveModels ?? []).filter(
    (row) => !row.catalogCurrent && !isXaiFlagshipModelId(row.effectiveApiId),
  );
  if (staleSlots.length > 0) {
    tips.push({
      id: "catalog-behind",
      severity: "warn",
      title: "A job is not on the code flagship",
      detail: catalogBehindDetail(staleSlots, integration?.xaiModelEnv),
    });
  }

  const rank = { action: 0, warn: 1, info: 2 } as const;
  return tips.toSorted((a, b) => {
    const delta = rank[a.severity] - rank[b.severity];
    if (delta !== 0) return delta;
    const tie = warnTiebreak(a.id) - warnTiebreak(b.id);
    if (tie !== 0) return tie;
    return a.id.localeCompare(b.id);
  });
}

function slotPreview(
  rows: readonly { label: string; effectiveApiId: string }[],
): string {
  const preview = rows
    .slice(0, 4)
    .map((row) => `${row.label} (${row.effectiveApiId})`)
    .join(", ");
  const extra = rows.length > 4 ? ` +${rows.length - 4} more` : "";
  return `${preview}${extra}`;
}

/**
 * Inherit already follows code. A non-flagship `XAI_MODEL` still sets the
 * deployment default and chat. Clearing Inherit does not change that.
 */
function catalogBehindDetail(
  staleSlots: readonly {
    label: string;
    effectiveApiId: string;
    source: "platform" | "code";
  }[],
  envModel: string | null | undefined,
): string {
  const fromEnv = staleSlots.filter((row) => row.source === "code");
  const fromPin = staleSlots.filter((row) => row.source === "platform");
  const envId = fromEnv[0]?.effectiveApiId || envModel?.trim() || "unset";
  if (fromPin.length === 0) {
    return `XAI_MODEL is ${envId}. It sets the deployment default and chat while those slots inherit. Set XAI_MODEL to ${XAI_API_FLAGSHIP_MODEL} or unset it, then redeploy. Clearing Inherit does nothing. Other jobs already send ${XAI_API_FLAGSHIP_MODEL}.`;
  }
  if (fromEnv.length === 0) {
    return `Code sends ${XAI_API_FLAGSHIP_MODEL}. Clear the saved exception to follow code: ${slotPreview(fromPin)}.`;
  }
  return `Saved exceptions: ${slotPreview(fromPin)}. XAI_MODEL is ${envId} and still sets ${slotPreview(fromEnv)}. Clear the saved ids, and set XAI_MODEL to ${XAI_API_FLAGSHIP_MODEL} or unset it, then redeploy.`;
}

/** Prepaid money warnings outrank catalog drift on the strip. */
function warnTiebreak(id: string): number {
  if (id.startsWith("prepaid-")) return 0;
  if (id.startsWith("billing-")) return 1;
  if (id === "catalog-behind") return 9;
  return 5;
}

export function opsAiStripStatus(input: {
  tips: readonly OpsAiTip[];
}): OpsHealthStatus {
  if (input.tips.some((t) => t.severity === "action")) return "error";
  if (input.tips.some((t) => t.severity === "warn")) return "warn";
  return "ok";
}

export function formatOpsAiHeadline(input: {
  integration: OpsAiIntegrationReport | null;
  billing: OpsXaiBillingReport | null;
}): string {
  const bits: string[] = [];
  if (input.integration) {
    bits.push(opsPlatformReadinessLabel(input.integration.platformReadiness));
  }
  const prepaid = input.billing?.prepaidRemainingCents;
  if (prepaid != null) {
    bits.push(`${formatUsdFromCents(prepaid)} prepaid`);
  }
  return bits.join(" · ") || "Grok status";
}
