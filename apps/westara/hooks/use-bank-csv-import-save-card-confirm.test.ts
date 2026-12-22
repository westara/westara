/**
 * #388 S3-4: the card Fleet cash confirm runs before any write. Source-order
 * guard on the save hook (rendering it needs the whole import sheet), plus
 * the helper contract: cancel → false, and nothing is fetched.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it, vi } from "vitest";

import { confirmCardFleetCash } from "@/hooks/use-bank-csv-import-save-helpers";

const here = path.dirname(fileURLToPath(import.meta.url));
const source = readFileSync(
  path.join(here, "use-bank-csv-import-save.ts"),
  "utf8",
);

function bodyOf(name: string): string {
  const start = source.indexOf(`async function ${name}(`);
  expect(start).toBeGreaterThan(-1);
  return source.slice(start);
}

const WRITES = [
  "withBusy(",
  "captainFetchJson(",
  "persistBankCsvToBudget(",
  "persistNewCategories(",
  "applyBankImportFleetCashConfirmingStale(",
  "applyBankImportFleetCashSnapshot(",
];

describe("saveToBudget: card confirm before any write (S3-4)", () => {
  const body = bodyOf("saveToBudget");
  const confirmAt = body.indexOf(
    "if (shouldApplyFleetCash && !confirmCardCash()) return;",
  );

  it("asks for the card confirm in the save path", () => {
    expect(confirmAt).toBeGreaterThan(-1);
  });

  it("no write call appears before the confirm", () => {
    expect(body.indexOf("withBusy(")).toBeGreaterThan(confirmAt);
    for (const call of WRITES) {
      const at = body.indexOf(call);
      // Absent from the save body is fine; present means after the confirm.
      if (at !== -1) expect(at, call).toBeGreaterThan(confirmAt);
    }
  });

  it("auto-Stichtag replaced the soft offer and never writes for a card", () => {
    // The "Bargeld setzen" offer is gone; card targets are refused by
    // decideBankImportAutoStichtag (requiresCardConfirm → card_account).
    expect(body.includes("fleetCashOfferTitle")).toBe(false);
    const decideAt = body.indexOf("runBankImportAutoStichtag(");
    const autoApplyAt = body.indexOf("mayRun:");
    expect(decideAt).toBeGreaterThan(confirmAt);
    expect(autoApplyAt).toBeGreaterThan(decideAt);
    // The helper decides before it writes; card targets never advance.
    const helper = readFileSync(
      path.join(
        here,
        "../lib/captain/budget/bank-import-auto-stichtag-client.ts",
      ),
      "utf8",
    );
    expect(helper.indexOf("decideBankImportAutoStichtag(")).toBeLessThan(
      helper.indexOf("applyBankImportFleetCashSnapshot("),
    );
  });

  it("S2-2/S3-7/S2-3: the auto path gets the switch, the slips signal and cents", () => {
    const call = body.slice(
      body.indexOf("runBankImportAutoStichtag("),
      body.indexOf("statementIban: parseSummary?.iban,\n        });"),
    );
    expect(call).toContain("switchIntentionallyOff:");
    expect(call).toContain("statementCardSlips:");
    // Balance and gap never go through the whole-euro formatter.
    expect(body).not.toMatch(/formatEur\(\s*autoStichtag/);
    expect(body).not.toMatch(/formatEur\(\s*Math\.abs\(integrity/);
    expect(body).toContain("formatBankImportStatementAmount(");
    // An untouched default is never remembered as off.
    expect(body).toContain("bankImportShouldRememberFleetCashPref(");
  });
});

describe("ibanGate is memoised for the footer chrome effect (#360 S3-18)", () => {
  it("evaluates the gate inside useMemo over its real inputs", () => {
    const start = source.indexOf("const ibanGate = useMemo(");
    expect(start).toBeGreaterThan(-1);
    const block = source.slice(start, source.indexOf("  );", start));
    expect(block).toContain("evaluateBankImportIbanGate(");
    for (const dep of [
      "parseSummary?.iban,",
      "ibanMultiStatement,",
      "bankImportAccountOptions,",
      "importAccountId,",
      "parseSummary?.accountName,",
    ]) {
      expect(block, dep).toContain(dep);
    }
  });
});

describe("confirmCardFleetCash: cancel → no fetch", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns false on cancel and fetches nothing", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const confirm = vi.fn(() => false);
    const ok = confirmCardFleetCash({
      requiresCardConfirm: true,
      accountName: "SYNTH Kreditkartenkonto",
      ibanLast4: "0048",
      closing: -123.45,
      asOfDate: "2030-03-31",
      formatLocale: "de-DE",
      message: () => "SYNTH confirm",
      confirm,
    });
    expect(ok).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
