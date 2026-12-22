/** Client-safe xAI/Grok wiring status for Ops — no secrets. */

import {
  type OpsPlatformGrokReadiness,
  resolveOpsPlatformGrokReadiness,
} from "@/lib/captain/integrations/grok-connection-path-shared";
import {
  XAI_CONSOLE_API_KEYS_URL,
  XAI_CONSOLE_BILLING_URL,
  XAI_CONSOLE_URL,
  XAI_DEFAULT_MODEL_ID,
  type XaiReasoningEffort,
} from "@/lib/captain/integrations/xai-integration-shared";
import type {
  PlatformAiRouting,
  PlatformAiRoutingMeta,
} from "@/lib/ops/platform-ai-routing-shared";
import {
  effectiveRoutingTable,
  emptyPlatformAiRouting,
  platformRoutingHasOverrides,
} from "@/lib/ops/platform-ai-routing-shared";
import type { OpsXaiPlatformTeamSnapshot } from "@/lib/ops/xai-platform-team-shared";

export type OpsAiConsoleLink = {
  label: string;
  href: string;
};

export type OpsAiEffectiveModelRow = {
  slot: string;
  label: string;
  effectiveApiId: string;
  source: "platform" | "code";
  override: string | null;
  recommendedEffort: XaiReasoningEffort;
  effortApplies: boolean;
  catalogCurrent: boolean;
};

export type OpsAiIntegrationReport = {
  generatedAt: string;
  deploymentMode: "saas" | "sovereign";
  /** Platform inference key (XAI_API_KEY) — not customer BYOK. */
  xaiApiKeyConfigured: boolean;
  /** Normalized XAI_MODEL env only (before Ops platform routing). */
  xaiModelEnv: string;
  /**
   * Effective deployment default after Ops platform routing.
   * Captains without a personal model preference inherit this for chat.
   */
  xaiModelDefault: string;
  /** ENABLE_PLATFORM_GROK — allows Solo/Family to use platform key. */
  platformGrokEnabled: boolean;
  integrationSecretsKeyConfigured: boolean;
  /** Management API key for Ops live billing (not inference). */
  managementKeyConfigured: boolean;
  teamIdConfigured: boolean;
  /** `XAI_TEAM_ID` vs Westara App team id from config — no raw ids in payload. */
  platformTeam: OpsXaiPlatformTeamSnapshot;
  /** Composite readiness for included-plan Grok. */
  platformReadiness: OpsPlatformGrokReadiness;
  /** True when Solo/Family can use platform inference without BYOK. */
  includedPlansCanUsePlatform: boolean;
  consoleLinks: OpsAiConsoleLink[];
  /** DB-backed Ops model routing (editable). */
  modelRouting: PlatformAiRouting;
  modelRoutingMeta: Pick<
    PlatformAiRoutingMeta,
    "updatedAt" | "updatedBy" | "source"
  >;
  modelRoutingHasOverrides: boolean;
  /** Resolved API ids per slot for the matrix. */
  effectiveModels: OpsAiEffectiveModelRow[];
};

export const OPS_AI_CONSOLE_LINKS: OpsAiConsoleLink[] = [
  { label: "xAI Console", href: XAI_CONSOLE_URL },
  { label: "API keys", href: XAI_CONSOLE_API_KEYS_URL },
  { label: "Billing", href: XAI_CONSOLE_BILLING_URL },
];

export function defaultOpsAiModelLabel(): string {
  return XAI_DEFAULT_MODEL_ID;
}

export function opsPlatformReadinessLabel(
  readiness: OpsPlatformGrokReadiness,
): string {
  switch (readiness) {
    case "live_included":
      return "Captains can use Grok";
    case "byok_only":
      return "Only with their own key";
    case "misconfigured":
      return "Broken";
    case "not_provisioned":
      return "Not set up";
    default:
      return readiness;
  }
}

export function opsPlatformReadinessDetail(
  readiness: OpsPlatformGrokReadiness,
  deploymentMode: "saas" | "sovereign",
): string {
  switch (readiness) {
    case "live_included":
      return deploymentMode === "sovereign"
        ? "Deployment inference key present — tenants use platform path (or their own key)."
        : "XAI_API_KEY + Platform Grok flag (Ops or ENABLE_PLATFORM_GROK) — Solo/Family use Captain-managed Grok. Platform prepaid pays. Customer BYOK still overrides.";
    case "byok_only":
      return "Inference key may exist, but Platform Grok is off. Enable it under Ops → AI → Platform Grok (or ENABLE_PLATFORM_GROK=true). Paid tenants only get live AI with a personal key in Integrations → Advanced until then.";
    case "misconfigured":
      return "Platform Grok is on but XAI_API_KEY is missing. Solo/Family see setup errors. Set the inference key in Vercel or turn the flag off in Ops.";
    case "not_provisioned":
      return "No platform inference path. Set XAI_API_KEY and enable Platform Grok (Ops policy or env) for included plans, or run BYOK-only and set customer expectations.";
    default:
      return "";
  }
}

export function buildOpsAiReadinessFromFlags(input: {
  deploymentMode: "saas" | "sovereign";
  xaiApiKeyConfigured: boolean;
  platformGrokEnabled: boolean;
}): Pick<
  OpsAiIntegrationReport,
  "platformReadiness" | "includedPlansCanUsePlatform"
> {
  const snap = resolveOpsPlatformGrokReadiness(input);
  return {
    platformReadiness: snap.readiness,
    includedPlansCanUsePlatform: snap.includedPlansCanUsePlatform,
  };
}

export function buildOpsEffectiveModels(
  routing: PlatformAiRouting,
  envModel?: string | null,
): OpsAiEffectiveModelRow[] {
  return effectiveRoutingTable(routing, envModel).map((row) => ({
    slot: row.slot,
    label: row.label,
    effectiveApiId: row.effectiveApiId,
    source: row.source,
    override: row.override,
    recommendedEffort: row.recommendedEffort,
    effortApplies: row.effortApplies,
    catalogCurrent: row.catalogCurrent,
  }));
}

export function emptyOpsModelRouting(): PlatformAiRouting {
  return emptyPlatformAiRouting();
}

export { platformRoutingHasOverrides };
