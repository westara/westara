import { describe, expect, it } from "vitest";

import type { OpsAiIntegrationReport } from "@/lib/ops/ai-integration-shared";
import { emptyOpsModelRouting } from "@/lib/ops/ai-integration-shared";
import type { OpsXaiBillingReport } from "@/lib/ops/xai-billing-shared";

import {
  buildOpsAiTips,
  formatOpsAiHeadline,
  opsAiStripStatus,
  pickAiNextAction,
} from "./ops-ai-decision-shared";

function integration(
  overrides: Partial<OpsAiIntegrationReport> = {},
): OpsAiIntegrationReport {
  return {
    generatedAt: "2026-09-14T12:00:00.000Z",
    deploymentMode: "saas",
    xaiApiKeyConfigured: true,
    xaiModelEnv: "grok-4",
    xaiModelDefault: "grok-4",
    platformGrokEnabled: true,
    integrationSecretsKeyConfigured: true,
    managementKeyConfigured: true,
    teamIdConfigured: true,
    platformTeam: { status: "ok", expectedTeamConfigured: true },
    platformReadiness: "live_included",
    includedPlansCanUsePlatform: true,
    consoleLinks: [],
    modelRouting: emptyOpsModelRouting(),
    modelRoutingMeta: { updatedAt: null, updatedBy: null, source: "defaults" },
    modelRoutingHasOverrides: false,
    effectiveModels: [],
    ...overrides,
  };
}

function billing(
  overrides: Partial<OpsXaiBillingReport> = {},
): OpsXaiBillingReport {
  return {
    generatedAt: "2026-09-14T12:00:00.000Z",
    config: {
      managementKeyConfigured: true,
      teamIdConfigured: true,
      teamIdMasked: "team_…",
    },
    status: "healthy",
    statusMessage: "ok",
    prepaidRemainingCents: 12_000,
    prepaid: null,
    spendingLimits: null,
    cyclePreview: null,
    invoices: [],
    usage: null,
    consoleLinks: [],
    errors: [],
    ...overrides,
  };
}

describe("buildOpsAiTips", () => {
  it("is quiet when included path is live and prepaid is healthy", () => {
    const tips = buildOpsAiTips({
      integration: integration(),
      billing: billing(),
    });
    expect(pickAiNextAction(tips)).toBeNull();
    expect(opsAiStripStatus({ tips })).toBe("ok");
    expect(
      formatOpsAiHeadline({
        integration: integration(),
        billing: billing(),
      }),
    ).toBe("Captains can use Grok · $120.00 prepaid");
  });

  it("ranks platform Grok on without inference key as next action", () => {
    const tips = buildOpsAiTips({
      integration: integration({
        xaiApiKeyConfigured: false,
        platformReadiness: "misconfigured",
        includedPlansCanUsePlatform: false,
      }),
      billing: billing(),
    });
    expect(pickAiNextAction(tips)?.id).toBe("grok-misconfigured");
  });

  it("does not treat a failed billing fetch as quiet", () => {
    const tips = buildOpsAiTips({
      integration: integration(),
      billing: null,
      billingFetchFailed: true,
    });
    expect(pickAiNextAction(tips)?.id).toBe("billing-fetch-failed");
    expect(opsAiStripStatus({ tips })).toBe("error");
  });

  it("warns when Management API is unset on a live included path", () => {
    const tips = buildOpsAiTips({
      integration: integration(),
      billing: billing({
        status: "not_configured",
        prepaidRemainingCents: null,
      }),
    });
    expect(pickAiNextAction(tips)?.id).toBe("billing-mgmt-unset");
    expect(opsAiStripStatus({ tips })).toBe("warn");
  });

  it("warns when billing is partial", () => {
    const tips = buildOpsAiTips({
      integration: integration(),
      billing: billing({ status: "partial" }),
    });
    expect(pickAiNextAction(tips)?.id).toBe("billing-partial");
  });

  it("warns when prepaid is low", () => {
    const tips = buildOpsAiTips({
      integration: integration(),
      billing: billing({ status: "low_balance", prepaidRemainingCents: 800 }),
    });
    expect(pickAiNextAction(tips)?.id).toBe("prepaid-low");
  });

  it("ranks prepaid-low above catalog-behind", () => {
    const tips = buildOpsAiTips({
      integration: integration({
        xaiModelDefault: "grok-4.20-0309-non-reasoning",
        effectiveModels: [
          {
            slot: "chat",
            label: "Westara chat",
            effectiveApiId: "grok-4.20-0309-non-reasoning",
            source: "code",
            override: null,
            recommendedEffort: "low",
            effortApplies: false,
            catalogCurrent: false,
          },
        ],
      }),
      billing: billing({ status: "low_balance", prepaidRemainingCents: 800 }),
    });
    expect(pickAiNextAction(tips)?.id).toBe("prepaid-low");
    expect(tips.some((tip) => tip.id === "catalog-behind")).toBe(true);
  });

  it("warns when a job is not on the code flagship", () => {
    const tips = buildOpsAiTips({
      integration: integration({
        xaiModelDefault: "grok-4.20-0309-non-reasoning",
        effectiveModels: [
          {
            slot: "chat",
            label: "Westara chat",
            effectiveApiId: "grok-4.20-0309-non-reasoning",
            source: "code",
            override: null,
            recommendedEffort: "low",
            effortApplies: false,
            catalogCurrent: false,
          },
        ],
      }),
      billing: billing(),
    });
    expect(pickAiNextAction(tips)?.id).toBe("catalog-behind");
    expect(opsAiStripStatus({ tips })).toBe("warn");
    expect(tips.find((tip) => tip.id === "catalog-behind")?.detail).toContain(
      "XAI_MODEL",
    );
    expect(tips.find((tip) => tip.id === "catalog-behind")?.detail).toContain(
      "Clearing Inherit does nothing",
    );
  });

  it("tells the operator to clear a saved non-flagship pin", () => {
    const tips = buildOpsAiTips({
      integration: integration({
        xaiModelEnv: "grok-4.7",
        effectiveModels: [
          {
            slot: "insights",
            label: "Insights",
            effectiveApiId: "grok-4.20-0309-non-reasoning",
            source: "platform",
            override: "grok-4.20-0309-non-reasoning",
            recommendedEffort: "low",
            effortApplies: false,
            catalogCurrent: false,
          },
        ],
      }),
      billing: billing(),
    });
    const detail = tips.find((tip) => tip.id === "catalog-behind")?.detail;
    expect(detail).toContain("Clear the saved exception");
    expect(detail).not.toContain("Clearing Inherit does nothing");
  });
});
