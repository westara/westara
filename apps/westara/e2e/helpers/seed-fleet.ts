import { readFileSync } from "node:fs";
import path from "node:path";

import type { APIRequestContext } from "@playwright/test";

import type { ImportPreview, ImportSheetInfo } from "@/lib/captain/core/types";
import {
  defaultSelectedSheets,
  parseSelectedSheetsInput,
} from "@/lib/captain/import/import-preview-shared";
import { suggestTransactionAccountMapping } from "@/lib/captain/import/import-transaction-accounts-shared";

import { E2E_TRADE_ACCOUNT_NAME } from "./accounts";
import { IMPORT_TEST_TIMEOUT } from "./timeouts";

const FIXTURE_JSON = path.join(
  process.cwd(),
  "fixtures",
  "Westara-Import-Template.json",
);

function fixtureFilePayload() {
  return {
    name: "Westara-Import-Template.json",
    mimeType: "application/json",
    buffer: readFileSync(FIXTURE_JSON),
  };
}

export async function captainHasFleetDataRequest(
  request: APIRequestContext,
): Promise<boolean> {
  const response = await request.get("/api/bridge/bar-stats");
  if (!response.ok()) return false;
  const stats = (await response.json()) as { hasFleetData?: boolean };
  return stats.hasFleetData === true;
}

/** Poll bar-stats until fleet appears (cache invalidation race). */
async function waitForFleetData(
  request: APIRequestContext,
  {
    attempts = 10,
    delayMs = 250,
  }: { attempts?: number; delayMs?: number } = {},
): Promise<boolean> {
  for (let i = 0; i < attempts; i++) {
    if (await captainHasFleetDataRequest(request)) return true;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  return false;
}

/**
 * True when fleet has at least one equity-like holding Radar would scan.
 * Uses holdings API (not `/api/radar/scan`) so non-staff E2E captains still work —
 * Radar APIs are ops-staff preview only while the surface is coming soon.
 */
export async function captainHasRadarScanRequest(
  request: APIRequestContext,
): Promise<boolean> {
  if (!(await captainHasFleetDataRequest(request))) return false;

  const response = await request.get("/api/fleet/holdings");
  if (!response.ok()) return false;

  const body = (await response.json()) as {
    rows?: Array<{ assetClass?: string; quantity?: number | null }>;
  };
  const rows = body.rows ?? [];
  return rows.some((row) => {
    const qty = row.quantity ?? 0;
    if (qty <= 0) return false;
    const ac = (row.assetClass ?? "").toLowerCase();
    // Match Radar scannable set: equities / ETFs (not pure cash / BTC).
    return (
      ac === "us_equity" ||
      ac === "eu_equity" ||
      ac === "equity" ||
      ac === "etf" ||
      ac.includes("equity")
    );
  });
}

async function rebuildFleetFromLogbook(request: APIRequestContext) {
  const response = await request.post("/api/fleet/rebuild", {
    data: { backfill: true, dryRun: false },
  });
  if (!response.ok()) {
    throw new Error(
      `Fleet rebuild failed (${response.status()}): ${await response.text()}`,
    );
  }
}

async function listAccounts(request: APIRequestContext) {
  // The proxy answers a bare 401 when the session-version read hits a
  // database blip. The cookie is still the captain session, so retry.
  let response = await request.get("/api/settings/accounts");
  for (let attempt = 0; attempt < 2 && response.status() === 401; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
    response = await request.get("/api/settings/accounts");
  }
  if (!response.ok()) {
    throw new Error(
      `Could not list accounts (${response.status()}): ${await response.text()}`,
    );
  }
  const body = (await response.json()) as {
    accounts?: Array<{ id: string; name: string; accountType: string }>;
  };
  return body.accounts ?? [];
}

/** Ensures the shared E2E brokerage account exists (API). */
export async function ensureBrokerageAccountRequest(
  request: APIRequestContext,
): Promise<string> {
  const accounts = await listAccounts(request);
  const existing = accounts.find(
    (account) => account.name === E2E_TRADE_ACCOUNT_NAME,
  );
  if (existing) return existing.id;

  const response = await request.post("/api/settings/accounts", {
    data: {
      name: E2E_TRADE_ACCOUNT_NAME,
      accountType: "bank_portfolio",
    },
  });
  if (!response.ok()) {
    throw new Error(
      `Could not create ${E2E_TRADE_ACCOUNT_NAME} (${response.status()}): ${await response.text()}`,
    );
  }
  const body = (await response.json()) as { account?: { id: string } };
  if (!body.account?.id) {
    throw new Error("Account create response missing id");
  }
  return body.account.id;
}

function buildTransactionAccountMapping(
  preview: ImportPreview,
  accountId: string,
  accounts: Array<{ id: string; name: string; accountType: string }>,
) {
  const keys = preview.transactionAccountKeys ?? [];
  const mapping = suggestTransactionAccountMapping(keys, accounts);
  for (const key of keys) {
    if (!mapping[key]) mapping[key] = accountId;
  }
  return mapping;
}

async function pollImportJob(
  request: APIRequestContext,
  jobId: string,
  timeout = IMPORT_TEST_TIMEOUT,
) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const response = await request.get(
      `/api/import?jobId=${encodeURIComponent(jobId)}`,
    );
    if (response.ok()) {
      const job = (await response.json()) as {
        status?: string;
        error?: string | null;
      };
      if (job.status === "failed") {
        throw new Error(job.error ?? "Import job failed");
      }
      if (job.status === "completed") return;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Import job ${jobId} did not complete within ${timeout}ms`);
}

/**
 * Imports the fleet workbook via API when the E2E captain has no fleet data.
 * No-op when holdings already exist (typical after first run).
 */
export async function seedFleetFixtureIfNeeded(
  request: APIRequestContext,
): Promise<void> {
  if (await captainHasFleetDataRequest(request)) {
    if (await captainHasRadarScanRequest(request)) return;
    await rebuildFleetFromLogbook(request);
    if (await captainHasRadarScanRequest(request)) return;
  }

  const accountId = await ensureBrokerageAccountRequest(request);
  const accounts = await listAccounts(request);

  const previewResponse = await request.post("/api/import?mode=preview", {
    multipart: { file: fixtureFilePayload() },
  });
  if (!previewResponse.ok()) {
    throw new Error(
      `Import preview failed (${previewResponse.status()}): ${await previewResponse.text()}`,
    );
  }
  const previewBody = (await previewResponse.json()) as {
    preview?: ImportPreview;
  };
  const preview = previewBody.preview;
  if (!preview) throw new Error("Import preview missing preview payload");

  const selectedSheets = defaultSelectedSheets(
    preview.sheets as ImportSheetInfo[],
  );
  const transactionAccountMapping = buildTransactionAccountMapping(
    preview,
    accountId,
    accounts,
  );

  const multipart: Record<
    string,
    string | ReturnType<typeof fixtureFilePayload>
  > = {
    file: fixtureFilePayload(),
    selectedSheets: JSON.stringify(selectedSheets),
    transactionAccountMapping: JSON.stringify(transactionAccountMapping),
  };
  if (preview.summary.health === "warnings") {
    multipart.acknowledgeWarnings = "true";
  }
  if (selectedSheets.includes("holdings")) {
    multipart.acknowledgeHoldingsSync = "true";
  }

  const importResponse = await request.post("/api/import", { multipart });
  if (importResponse.status() === 202) {
    const importBody = (await importResponse.json()) as { jobId?: string };
    if (!importBody.jobId) throw new Error("Import commit missing jobId");
    await pollImportJob(request, importBody.jobId);
  } else if (importResponse.status() === 422) {
    // Fixture already fully in the logbook (duplicates) — rebuild holdings only.
    const bodyText = await importResponse.text();
    const alreadyImported =
      bodyText.includes("duplicate_existing") ||
      bodyText.includes("no importable rows");
    if (!alreadyImported) {
      throw new Error(
        `Import commit failed (${importResponse.status()}): ${bodyText}`,
      );
    }
  } else {
    throw new Error(
      `Import commit failed (${importResponse.status()}): ${await importResponse.text()}`,
    );
  }

  await rebuildFleetFromLogbook(request);

  // Brief retry: bar-stats is unstable_cache'd (30s); import/rebuild revalidate
  // tags, but first read can still race under load.
  const fleetReady = await waitForFleetData(request);
  if (!fleetReady) {
    throw new Error(
      "Fleet seed import finished but bar-stats reports no fleet",
    );
  }

  if (!(await captainHasRadarScanRequest(request))) {
    throw new Error(
      "Fleet seed finished but Radar has no scannable equity holdings",
    );
  }

  // Sanity: selectedSheets round-trips the same way the import route parses it.
  const parsed = parseSelectedSheetsInput(JSON.stringify(selectedSheets));
  if (!parsed?.length) {
    throw new Error("Fleet seed produced empty selectedSheets");
  }
}

/** Rebuild + verify Radar baseline before UI specs that expect Scan fleet. */
export async function ensureFleetRadarBaseline(
  request: APIRequestContext,
): Promise<void> {
  await seedFleetFixtureIfNeeded(request);
  if (await captainHasRadarScanRequest(request)) return;
  await rebuildFleetFromLogbook(request);
  if (!(await captainHasRadarScanRequest(request))) {
    throw new Error(
      "Fleet radar baseline missing — no scannable equity holdings after rebuild",
    );
  }
}
