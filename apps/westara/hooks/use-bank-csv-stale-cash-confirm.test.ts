/**
 * #360 S3-6: the stale-force confirm in the import sheet is an AlertDialog
 * gate, not `window.confirm`. Cancel never forces; the server 409 stays the guard.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it, vi } from "vitest";

import { createStaleCashConfirmGate } from "@/hooks/use-bank-csv-stale-cash-confirm";
import { applyBankImportFleetCashConfirmingStale } from "@/lib/captain/budget/bank-import-fleet-cash-shared";

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (file: string) => readFileSync(path.join(here, file), "utf8");

describe("createStaleCashConfirmGate", () => {
  it("resolves with the dialog answer, exactly once", async () => {
    const gate = createStaleCashConfirmGate();
    const yes = gate.request();
    gate.settle(true);
    gate.settle(false);
    await expect(yes).resolves.toBe(true);

    const no = gate.request();
    gate.settle(false);
    gate.settle(true);
    await expect(no).resolves.toBe(false);
  });

  it("a newer request answers the older one with no", async () => {
    const gate = createStaleCashConfirmGate();
    const first = gate.request();
    const second = gate.request();
    gate.settle(true);
    await expect(first).resolves.toBe(false);
    await expect(second).resolves.toBe(true);
  });

  it("cancelAll (unmount) answers no", async () => {
    const gate = createStaleCashConfirmGate();
    const pending = gate.request();
    gate.cancelAll();
    await expect(pending).resolves.toBe(false);
  });
});

describe("409 staleAsOf through the dialog gate", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function jsonResponse(status: number, body: unknown): Response {
    return new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }

  const input = {
    accountId: "acct-synth-1",
    balanceEur: 80.01,
    asOfDate: "2023-09-07",
    fallbackError: "failed",
  };

  function stubFetch() {
    const bodies: unknown[] = [];
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return bodies.length === 1
        ? jsonResponse(409, { code: "staleAsOf", error: "newer" })
        : jsonResponse(200, {
            ok: true,
            result: { balanceEur: 80.01, asOfDate: "2023-09-07" },
          });
    });
    vi.stubGlobal("fetch", fetchMock);
    return { bodies, fetchMock };
  }

  it("dialog cancel → no force call, 409 stays the result", async () => {
    const { fetchMock } = stubFetch();
    const gate = createStaleCashConfirmGate();
    const result = applyBankImportFleetCashConfirmingStale(input, () => {
      const answer = gate.request();
      gate.settle(false);
      return answer;
    });
    await expect(result).resolves.toMatchObject({
      ok: false,
      code: "staleAsOf",
      status: 409,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("dialog force → one retry with force: true", async () => {
    const { bodies } = stubFetch();
    const gate = createStaleCashConfirmGate();
    const result = await applyBankImportFleetCashConfirmingStale(input, () => {
      const answer = gate.request();
      gate.settle(true);
      return answer;
    });
    expect(result.ok).toBe(true);
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toMatchObject({ force: true });
  });
});

describe("source guard: window.confirm only for the card confirm", () => {
  it("the save hook never calls window.confirm and routes stale via the sheet", () => {
    const save = read("use-bank-csv-import-save.ts");
    expect(save).not.toContain("window.confirm");
    expect(save).toContain(
      "() => confirmStaleCash(copy.saveSection.fleetCashStaleConfirm)",
    );
  });

  it("helpers keep window.confirm only as the private card default", () => {
    const helpers = read("use-bank-csv-import-save-helpers.ts");
    expect(helpers.match(/window\.confirm/g)).toHaveLength(1);
    expect(helpers).toContain("function nativeCardConfirm(");
    expect(helpers).not.toContain("export function nativeCardConfirm(");
    expect(helpers).not.toContain("confirmStaleFleetCash");
  });

  it("the sheet mounts the dialog", () => {
    expect(
      read("../components/captain/intelligence/bank-csv-supercharger.tsx"),
    ).toContain("<BankCsvStaleCashDialog confirm={imp.staleCashConfirm} />");
  });
});
