import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { statementSleeveTotalsByAccount } from "@/lib/captain/statements/statement-query";

/**
 * Own-book Übersicht reads (one member, or Me) go through `withUserDb`, which
 * keeps a transaction open until the callback returns. FX and the follow-up
 * connections have to run after that callback.
 */
function readUnder(rel: string): string {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

function functionBody(source: string, name: string): string {
  const asyncAt = source.indexOf(`export async function ${name}`);
  const syncAt = source.indexOf(`export function ${name}`);
  const start = asyncAt >= 0 ? asyncAt : syncAt;
  expect(start, name).toBeGreaterThan(-1);
  const next = source.indexOf("\nexport ", start + name.length);
  return next === -1 ? source.slice(start) : source.slice(start, next);
}

function ledgerCallback(body: string): string {
  const at = body.indexOf("withHouseholdLedgerDb(");
  expect(at).toBeGreaterThan(-1);
  const brace = body.indexOf("{", at);
  expect(brace).toBeGreaterThan(-1);
  let depth = 0;
  for (let i = brace; i < body.length; i++) {
    const ch = body[i];
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return body.slice(brace + 1, i);
    }
  }
  throw new Error("unclosed ledger callback");
}

describe("own-book ledger reads commit before FX", () => {
  it("loads illiquid rows, then FX, on the one-member path", () => {
    const body = functionBody(
      readUnder("lib/captain/accounts/illiquid-wealth.ts"),
      "getIlliquidWealthContribution",
    );
    const callback = ledgerCallback(body);
    expect(callback).not.toContain("getFxRatesToBase");
    expect(body.indexOf("getFxRatesToBase")).toBeGreaterThan(
      body.indexOf("withHouseholdLedgerDb("),
    );
    expect(body.indexOf("await getFxRatesToBase")).toBeGreaterThan(
      body.lastIndexOf("if (!loaded) return empty"),
    );
  });

  it("keeps profile, FX, closings, and sleeve conversion outside account settings", () => {
    const body = functionBody(
      readUnder("lib/captain/accounts/accounts-settings-query.ts"),
      "getAccountsSettings",
    );
    const callback = ledgerCallback(body);
    for (const call of [
      "getFxRatesToBase",
      "getCaptainProfile",
      "getLatestClosingByAccountIds",
      "revealRowsAccountBookFields",
      "statementSleeveTotalsByAccount",
    ]) {
      expect(callback, call).not.toContain(call);
    }
    expect(callback).toContain("loadStatementSleeveTotalInputs");
    expect(callback).toContain("loadReceivableBooks");
    const fxAt = body.indexOf("getFxRatesToBase");
    expect(fxAt).toBeGreaterThan(body.indexOf("withHouseholdLedgerDb("));
    expect(body.indexOf("getLatestClosingByAccountIds")).toBeGreaterThan(fxAt);
  });

  it("converts sleeve marks only from rates the caller already has", () => {
    const body = functionBody(
      readUnder("lib/captain/statements/statement-query.ts"),
      "statementSleeveTotalsByAccount",
    );
    expect(body).not.toContain("getFxRatesToBase");
    expect(body).not.toContain("withHouseholdLedgerDb");

    const totals = statementSleeveTotalsByAccount(
      [
        {
          accountId: "depot",
          currency: "USD",
          includeInTotal: true,
          valueNative: 100,
        },
        {
          accountId: "depot",
          currency: "USD",
          includeInTotal: false,
          valueNative: 50,
        },
        {
          accountId: "empty",
          currency: "EUR",
          includeInTotal: true,
          valueNative: null,
        },
      ],
      "EUR",
      new Map([
        ["EUR", 1],
        ["USD", 0.9],
      ]),
    );
    expect(totals.get("depot")).toEqual({ value: 90, count: 1 });
    expect(totals.has("empty")).toBe(false);
  });
});
