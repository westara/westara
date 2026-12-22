import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

function readUnder(rel: string): string {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

function sliceExport(src: string, exportPrefix: string): string {
  const start = src.indexOf(exportPrefix);
  if (start === -1) return "";
  const next = src.indexOf(
    "\nexport async function ",
    start + exportPrefix.length,
  );
  return next === -1 ? src.slice(start) : src.slice(start, next);
}

describe("GET side-effects and error envelopes", () => {
  it("position-events GET uses requestId and does not leak Zod issues", () => {
    const route = readUnder("app/api/logbook/position-events/route.ts");
    expect(route).toContain("resolveRequestId");
    expect(route).toContain("unauthorizedJson(requestId)");
    expect(route).toContain("mapApiError");
    expect(route).toContain('code: "VALIDATION_ERROR"');
    expect(route).not.toContain("err.issues");
    expect(route).not.toContain("ZodError");
  });

  it("profile GET does not map unknown failures as 404", () => {
    const route = readUnder("app/api/settings/profile/route.ts");
    expect(route).not.toContain("fallbackStatus: 404");
    expect(route).toContain("Could not load profile.");
  });

  it("contracts routes use the contracts catalog, not accounts", () => {
    const list = readUnder("app/api/contracts/route.ts");
    const item = readUnder("app/api/contracts/[id]/route.ts");
    expect(list).toContain("CONTRACTS_DOMAIN_ERROR_MAP");
    expect(item).toContain("CONTRACTS_DOMAIN_ERROR_MAP");
    expect(list).not.toContain("ACCOUNTS_DOMAIN_ERROR_MAP");
    expect(item).not.toContain("ACCOUNTS_DOMAIN_ERROR_MAP");
  });

  it("accounts hub GET does not backfill institution logos", () => {
    const query = readUnder("lib/captain/accounts/accounts-settings-query.ts");
    expect(query).not.toContain("backfillMissingInstitutionLogos");
  });

  it("budget page GET does not seed a starter skeleton", () => {
    const src = readUnder("lib/captain/budget/index.ts");
    const start = src.indexOf("export async function getBudgetPageData");
    const next = src.indexOf("\nexport async function ", start + 1);
    const getFn = next === -1 ? src.slice(start) : src.slice(start, next);
    expect(getFn).toContain("getBudgetRows");
    expect(getFn).not.toContain("upsertBudgetPlannedRow");
    expect(getFn).not.toContain("insert(");
  });

  it("Integrationen status load does not empty AIS logins on throw", () => {
    const page = readUnder("app/(captain)/settings/integrations/page.tsx");
    const route = readUnder("app/api/bank-ais/status/route.ts");
    const teaser = readUnder(
      "components/captain/integrations/open-banking-integration-teaser.tsx",
    );
    expect(page).toContain("loadBankAisPlatformStatus");
    expect(page).not.toContain("getBankAisPlatformStatus(userId).catch");
    expect(route).toContain("loadBankAisPlatformStatus");
    expect(teaser).toContain("ConnectionsCatalog");
    expect(teaser).toContain("Keep the SSR snapshot");
    expect(teaser).not.toContain(
      "!(status.connectsEnabled ?? status.configured)",
    );
  });

  it("AIS status GET does not backfill logos or remote identity", () => {
    const src = readUnder("lib/captain/bank-ais/bank-ais-connection-store.ts");
    const getFn = sliceExport(
      src,
      "export async function getBankAisPlatformStatus",
    );
    expect(getFn).toContain("listBankAisConnections");
    expect(getFn).not.toContain("? await listBankAisConnections");
    expect(src).toContain("export async function loadBankAisPlatformStatus");
    expect(getFn).not.toContain("backfillMissingInstitutionLogos");
    expect(getFn).not.toContain("backfillMissingAisRemoteIdentity");
    expect(getFn).not.toContain("healBankAisConnectionList");
    expect(getFn).not.toContain("healAbandonedIncompleteAisConsents");
  });

  it("AIS list is a read: no consent heal or SQL writes", () => {
    const src = readUnder("lib/captain/bank-ais/bank-ais-connection-store.ts");
    const listFn = sliceExport(
      src,
      "export async function listBankAisConnections",
    );
    expect(listFn).toContain("withHouseholdLedgerDb");
    expect(listFn).not.toContain("healAbandonedIncompleteAisConsents");
    expect(listFn).not.toContain("withHouseholdLedgerWrite");
    expect(listFn).not.toMatch(/\.update\(/);
    expect(listFn).not.toMatch(/\.insert\(/);
    expect(listFn).not.toMatch(/\.delete\(/);
  });

  it("household persist writers use withHouseholdLedgerWrite", () => {
    const files = [
      "lib/captain/budget/index.ts",
      "lib/captain/budget/budget-clear-year.ts",
      "lib/captain/budget/budget-rules.ts",
      "lib/captain/budget/budget-rules-starter.ts",
      "lib/captain/budget/budget-custom-categories.ts",
      "lib/captain/budget/budget-statements.ts",
      "lib/captain/accounts/accounts-settings-write.ts",
      "lib/captain/contracts/contracts-persist.ts",
      "lib/captain/contracts/contracts-scan.ts",
      "lib/captain/etoro-connect/etoro-connect-service.ts",
      "lib/captain/wealthapi-connect/wealthapi-connect-service.ts",
      "lib/captain/bank-ais/bank-ais-requisition.ts",
      "lib/captain/bank-ais/bank-ais-connection-maintain.ts",
      "lib/captain/bank-ais/bank-ais-wipe.ts",
    ];
    for (const rel of files) {
      expect(readUnder(rel), rel).toContain("withHouseholdLedgerWrite");
    }
  });

  it("AIS session insert, merge, wipe, and updateConnection use write TXs", () => {
    const src = readUnder("lib/captain/bank-ais/bank-ais-service.ts");
    const startFn = sliceExport(
      readUnder("lib/captain/bank-ais/bank-ais-requisition.ts"),
      "export async function startBankAisRequisition",
    );
    expect(startFn).toContain("withHouseholdLedgerWrite");
    const mergeFn = sliceExport(
      src,
      "export async function mergeBankAisDuplicateCash",
    );
    expect(mergeFn).toContain("applyAccountMerge");
    expect(mergeFn).toContain("ACCOUNT_MERGE_MANY");
    expect(mergeFn).not.toContain("withHouseholdLedgerDb");
    const mergeSrc = readUnder("lib/captain/accounts/account-merge.ts");
    expect(mergeSrc).toContain("withHouseholdLedgerWrite");
    expect(mergeSrc).toContain("lockAccountMergeTx");
    const wipeSrc = readUnder("lib/captain/bank-ais/bank-ais-wipe.ts");
    const wipeFn = sliceExport(
      wipeSrc,
      "export async function wipeBankAisVendorGroupHistory",
    );
    expect(wipeFn).toContain("withHouseholdLedgerWrite");
    expect(wipeFn).not.toContain("withHouseholdLedgerDb");
    const updateFn = sliceExport(
      readUnder("lib/captain/bank-ais/bank-ais-connection-store.ts"),
      "export async function updateConnection",
    );
    expect(updateFn).toContain("withServiceDbTransaction");
    expect(updateFn).not.toMatch(/withServiceDb\(/);
  });

  it("budget rule update does not nest withServiceDb inside Write", () => {
    const src = readUnder("lib/captain/budget/budget-rules.ts");
    const updateFn = sliceExport(src, "export async function updateBudgetRule");
    expect(updateFn).toContain("loadBudgetCustomCategoriesFromDb");
    expect(updateFn).not.toContain("getBudgetCustomCategories(");
  });

  it("budget rules bulk dry-run stays on the read helper", () => {
    const src = readUnder("lib/captain/budget/budget-rules.ts");
    const bulkFn = sliceExport(
      src,
      "export async function applyBudgetRulesBulk",
    );
    expect(bulkFn).toContain("withHouseholdLedgerDb");
    expect(bulkFn).toContain("withHouseholdLedgerWrite");
    expect(bulkFn).toMatch(/dryRun\s*\n\s*\? await withHouseholdLedgerDb/);
  });

  it("tenant transactions set statement and idle-in-tx timeouts", () => {
    const withUser = readUnder("lib/db/with-user.ts");
    expect(withUser).toContain("statement_timeout");
    expect(withUser).toContain("idle_in_transaction_session_timeout");
    expect(withUser).toContain("applyTenantTransactionGuards");
  });
});
