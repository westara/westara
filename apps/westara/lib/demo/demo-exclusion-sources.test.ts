import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const appRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

function source(path: string): string {
  return readFileSync(resolve(appRoot, path), "utf8");
}

const EXCLUSIONS: Array<{ path: string; tokens: string[] }> = [
  { path: "lib/ops/ops-connect-activation.ts", tokens: ["notDemoUserSql"] },
  { path: "lib/ops/platform-health.ts", tokens: ["notDemoUserSql"] },
  {
    path: "lib/ops/ops-open-banking-attention.ts",
    tokens: ["notDemoUserSql", "notDemoHouseholdSql"],
  },
  { path: "lib/db/cron-queries.ts", tokens: ["notDemoUserSql"] },
  {
    path: "lib/captain/etoro-connect/etoro-connect-sync.ts",
    tokens: ["notDemoUserSql", "demoOwnerSkipsVendor"],
  },
  {
    path: "lib/captain/ibkr-connect/ibkr-connect-sync.ts",
    tokens: ["notDemoUserSql", "demoOwnerSkipsVendor"],
  },
  {
    path: "lib/captain/wealthapi-connect/wealthapi-connect-sync.ts",
    tokens: ["notDemoUserSql", "demoOwnerSkipsVendor"],
  },
  {
    path: "lib/captain/btc-watch/btc-watch-sync.ts",
    tokens: ["notDemoUserSql", "demoOwnerSkipsVendor"],
  },
  {
    path: "lib/captain/bank-ais/bank-ais-cron-due.ts",
    tokens: ["notDemoUserSql"],
  },
  {
    path: "lib/captain/bank-ais/bank-ais-disconnect.ts",
    tokens: ["notDemoUserSql"],
  },
  {
    path: "lib/captain/bank-ais/bank-ais-sync-service.ts",
    tokens: ["demoOwnerSkipsVendor"],
  },
  {
    path: "lib/captain/bank-ais/bank-ais-incomplete-consent.ts",
    tokens: ["notDemoUserSql"],
  },
  { path: "lib/billing/signup-trial.ts", tokens: ["notDemoHouseholdSql"] },
  { path: "lib/billing/btcpay-expire.ts", tokens: ["notDemoHouseholdSql"] },
  { path: "lib/billing/btcpay-renewal.ts", tokens: ["notDemoHouseholdSql"] },
  { path: "lib/billing/subscription-sync.ts", tokens: ["notDemoHouseholdSql"] },
  { path: "lib/billing/btcpay-activate.ts", tokens: ["notDemoHouseholdSql"] },
  { path: "lib/billing/refuse-demo-billing.ts", tokens: ["is_demo"] },
  { path: "lib/captain/ai/household-ai-auto.ts", tokens: ["isDemo"] },
];

describe("demo tenants stay out of ops, billing, and crons", () => {
  it.each(EXCLUSIONS)("$path uses $tokens", ({ path, tokens }) => {
    const text = source(path);
    for (const token of tokens) {
      expect(text, path).toContain(token);
    }
  });

  it("does not filter shared price selection", () => {
    const queries = source("lib/db/cron-queries.ts");
    const pricing = queries.slice(
      queries.indexOf("export async function listFleetPricingHoldingRows"),
      queries.indexOf("export async function listWatchlistPulseCandidates"),
    );
    expect(pricing).not.toContain("notDemo");
    expect(
      source("lib/captain/pricing/shared-price-guard-shared.ts"),
    ).not.toContain("notDemo");
  });

  it("passes the feedback author and the contact reply as mail actors", () => {
    const staff = source("lib/ops/feedback-staff-alerts.ts");
    expect(staff).toContain("userId: input.userId");
    const contact = source("lib/captain/contact/contact-inquiry-email.ts");
    const reply = contact.slice(
      contact.indexOf("export async function sendContactReplyEmail"),
    );
    expect(reply).toContain("actor: { email: input.to }");
    expect(source("lib/billing/btcpay-renewal.ts")).toContain(
      "householdId: row.householdId",
    );
    expect(source("lib/captain/contracts/contracts-notice.ts")).toContain(
      "userId: candidate.userId",
    );
  });

  it("skips demo owners on the unscoped consent heal", () => {
    const text = source("lib/captain/bank-ais/bank-ais-incomplete-consent.ts");
    const branch = text.slice(text.indexOf("if (userIds.length > 0)"));
    expect(branch.startsWith("if (userIds.length > 0)")).toBe(true);
    expect(branch).toContain("notDemoUserSql");
  });

  it("expires bank consents only for non-demo owners", () => {
    const text = source("lib/captain/bank-ais/bank-ais-cron-due.ts");
    const updateAt = text.indexOf(".update(bankAisConnections)");
    const selectAt = text.indexOf(".select(");
    expect(updateAt).toBeGreaterThan(-1);
    expect(text.slice(updateAt, selectAt)).toContain("notDemoUserSql");
    expect(text.slice(selectAt)).toContain("notDemoUserSql");
  });
});
