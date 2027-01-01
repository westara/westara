import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  HOUSEHOLD_AI_AUTO_OPS_COPY,
  householdAiAutoAuditMetadata,
  householdAiAutoUpdateSchema,
} from "@/lib/ops/household-ai-auto-shared";

const appRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

function walkTs(dir: string, out: string[]): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".next") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkTs(full, out);
      continue;
    }
    if (!entry.name.endsWith(".ts") && !entry.name.endsWith(".tsx")) continue;
    if (entry.name.endsWith(".test.ts") || entry.name.endsWith(".test.tsx")) {
      continue;
    }
    out.push(full);
  }
}

describe("household AI auto ops copy", () => {
  it("names the Art. 21 toggle in German and English", () => {
    expect(HOUSEHOLD_AI_AUTO_OPS_COPY.de.label).toBe(
      "Automatische KI aus (Widerspruch Art. 21)",
    );
    expect(HOUSEHOLD_AI_AUTO_OPS_COPY.en.label).toBe(
      "Automatic AI off (Art. 21 objection)",
    );
    expect(HOUSEHOLD_AI_AUTO_OPS_COPY.de.reason).toContain("Pflicht");
    expect(HOUSEHOLD_AI_AUTO_OPS_COPY.en.reason).toContain("required");
  });

  it("requires a reason", () => {
    expect(
      householdAiAutoUpdateSchema.safeParse({
        aiAutoDisabled: true,
        reason: "   ",
      }).success,
    ).toBe(false);
    expect(
      householdAiAutoUpdateSchema.safeParse({
        aiAutoDisabled: true,
        reason: "Art. 21 objection received 2026-10-01",
      }).success,
    ).toBe(true);
  });

  it("records old, new, and reason for the audit row", () => {
    expect(
      householdAiAutoAuditMetadata({
        previous: false,
        next: true,
        reason: "Widerspruch",
        previousReason: null,
      }),
    ).toEqual({
      previousAiAutoDisabled: false,
      aiAutoDisabled: true,
      reason: "Widerspruch",
      previousReason: null,
    });
  });
});

describe("automatic xAI call sites", () => {
  /**
   * Automatic paths behind the full no-AI guard (`skipAutomaticGrok` →
   * `skipAutomaticAiInsights`): household switch, own opt-out, members in view.
   * A new automatic caller that only checks the household flag must fail here.
   */
  const automaticGuarded = [
    "lib/captain/ai/bank-csv-analyze.ts",
    "lib/captain/bank-ais/bank-ais-map-suggest-grok.ts",
    "lib/captain/budget/budget-receipt-leftover.ts",
    "lib/captain/radar/watchlist-pulse-cron.ts",
  ];
  /** Household-only: rule suggestions are asked for in the rules screen. */
  const automatic = [
    "lib/captain/budget/budget-rules-suggest-grok.ts",
    ...automaticGuarded,
  ];
  /**
   * Automatic paths behind the P2 objection gate, which runs the household
   * switch first (`skipAutomaticAiInsights` → `skipHouseholdAutomaticAi`).
   */
  const automaticInsights = ["lib/captain/ai/overview-insights-phrasing.ts"];
  const userTriggered = [
    "lib/captain/ai/ai-chat-stream.ts",
    "lib/captain/ai/ai-insights.ts",
    "lib/captain/ai/ai-intelligence-budget.ts",
    "lib/captain/ai/ai-intelligence-stock.ts",
    "lib/captain/help/help-guide-ask.ts",
    "lib/captain/pricing/instrument-isin-suggest.ts",
    "lib/captain/integrations/xai-integration.ts",
  ];

  it("gates every automatic path through one helper", () => {
    const household = readFileSync(
      path.join(appRoot, "lib/captain/budget/budget-rules-suggest-grok.ts"),
      "utf8",
    );
    expect(household).toContain("skipHouseholdAutomaticAi");
    for (const rel of automaticGuarded) {
      const source = readFileSync(path.join(appRoot, rel), "utf8");
      expect(source, rel).toContain("await skipAutomaticGrok(");
      expect(source, rel).not.toContain("skipHouseholdAutomaticAi");
    }
    const wrapper = readFileSync(
      path.join(appRoot, "lib/captain/ai/skip-automatic-grok.ts"),
      "utf8",
    );
    expect(wrapper).toContain("return skipAutomaticAiInsights(");
    const gate = readFileSync(
      path.join(appRoot, "lib/captain/ai/ai-auto-insights-gate.ts"),
      "utf8",
    );
    expect(gate).toContain("await skipHouseholdAutomaticAi(actorUserId)");
    for (const rel of automaticInsights) {
      const source = readFileSync(path.join(appRoot, rel), "utf8");
      expect(source, rel).toContain("await skipAutomaticAiInsights(");
    }
  });

  it("leaves Ask, Erklären, and other user-asked calls ungated", () => {
    for (const rel of userTriggered) {
      const source = readFileSync(path.join(appRoot, rel), "utf8");
      expect(source, rel).not.toContain("skipHouseholdAutomaticAi");
    }
  });

  it("classifies every createCaptainXaiProvider call site", () => {
    const files: string[] = [];
    walkTs(path.join(appRoot, "lib"), files);
    const callers = files
      .filter((file) => !file.endsWith(`${path.sep}xai-client.ts`))
      .filter((file) =>
        readFileSync(file, "utf8").includes("createCaptainXaiProvider("),
      )
      .map((file) => path.relative(appRoot, file));
    const known = new Set([
      ...automatic.filter(
        (rel) => rel !== "lib/captain/radar/watchlist-pulse-cron.ts",
      ),
      ...automaticInsights,
      ...userTriggered,
    ]);
    expect(callers.sort()).toEqual([...known].sort());
  });

  it("keeps the ops route super-admin only and audited", () => {
    const route = readFileSync(
      path.join(appRoot, "app/api/ops/tenants/[householdId]/ai-auto/route.ts"),
      "utf8",
    );
    expect(route).toContain("requireSuperAdminApiAccess");
    expect(route).toContain("recordOperatorAudit");
    expect(route).toContain("ops.tenant_ai_auto_updated");
    expect(route).not.toContain("platformGrok");
  });
});
