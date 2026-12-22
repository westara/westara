/**
 * Volksbank Depotumsätze CSV on /import: the target depot is shown (preset or
 * picker) before commit. Synthetic file (fixtures/volksbank-depot-sample.csv).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  parseWorkbook,
  toImportPreview,
} from "@/lib/captain/import/import-parser";
import {
  accountsForImportTransactionPicker,
  suggestTransactionAccountMapping,
  transactionAccountMappingGate,
  workbookAccountNeedsExplicitPick,
} from "@/lib/captain/import/import-transaction-accounts-shared";
import { prepareBrokerImportFile } from "@/lib/captain/import/parsers/prepare-broker-import";

const FIXTURE = join(
  import.meta.dirname,
  "fixtures/volksbank-depot-sample.csv",
);

async function previewOfDepotCsv() {
  const text = readFileSync(FIXTURE, "utf8");
  const file = new File([text], "Depotumsaetze_12340042.csv", {
    type: "text/csv",
  });
  const prepared = await prepareBrokerImportFile(file, "auto");
  return toImportPreview(
    parseWorkbook(await prepared.file.arrayBuffer()),
    "Depotumsaetze_12340042.csv",
  );
}

const depot = (id: string, name: string, externalRef?: string) => ({
  id,
  name,
  accountType: "bank_portfolio",
  externalRef,
});
const giro = { id: "giro", name: "Giro", accountType: "bank_cash" };

function resolve(accounts: ReturnType<typeof depot>[] | (typeof giro)[]) {
  return previewOfDepotCsv().then((preview) => {
    const keys = preview.transactionAccountKeys ?? [];
    const mapping = suggestTransactionAccountMapping(
      keys,
      accounts,
      preview.sourceAccount,
    );
    return {
      preview,
      keys,
      mapping,
      gate: transactionAccountMappingGate(true, keys, mapping, accounts),
    };
  });
}

describe("zhRtbzA depot CSV account pick", () => {
  it("zhRtbzA depot happy: the preview carries the depot group and identity, the one depot that carries the file depot number is preset", async () => {
    const fleet = [depot("d1", "VR Depot", "12340042"), giro];
    const { preview, keys, mapping, gate } = await resolve(fleet);
    expect(keys).toEqual(["Volksbank Depot"]);
    expect(preview.sourceAccount?.depotNumber).toBe("12340042");
    // The picker offers the depot, never the Giro.
    expect(
      accountsForImportTransactionPicker(keys[0] ?? "", fleet).map((a) => a.id),
    ).toEqual(["d1"]);
    expect(mapping["Volksbank Depot"]).toBe("d1");
    expect(gate.ok).toBe(true);
  });

  it("zhRtbzA depot happy: the depot number in the file picks the matching depot of two", async () => {
    const { mapping, gate } = await resolve([
      depot("d1", "VR Depot", "99990001"),
      depot("d2", "VR Depot Max", "12340042"),
    ]);
    expect(mapping["Volksbank Depot"]).toBe("d2");
    expect(gate.ok).toBe(true);
  });

  it("zhRtbzA depot edge: several depots and no signal: nothing is preset, commit is blocked until picked", async () => {
    const fleet = [depot("d1", "Depot A"), depot("d2", "Depot B")];
    const { keys, mapping, gate } = await resolve(fleet);
    expect(mapping["Volksbank Depot"]).toBeUndefined();
    expect(
      workbookAccountNeedsExplicitPick(keys[0] ?? "", fleet, mapping),
    ).toBe(true);
    expect(gate.ok).toBe(false);
    expect(gate.reason?.key).toBe("linkTransactionGroups");
    expect(
      transactionAccountMappingGate(
        true,
        keys,
        { "Volksbank Depot": "d2" },
        fleet,
      ).ok,
    ).toBe(true);
  });

  it("zhRtbzA depot edge: one depot without a stored number is offered in the picker, not preset", async () => {
    const fleet = [depot("d1", "VR Depot"), giro];
    const { keys, mapping, gate } = await resolve(fleet);
    expect(
      accountsForImportTransactionPicker(keys[0] ?? "", fleet).map((a) => a.id),
    ).toEqual(["d1"]);
    expect(mapping["Volksbank Depot"]).toBeUndefined();
    expect(gate.ok).toBe(false);
    expect(
      transactionAccountMappingGate(
        true,
        keys,
        { "Volksbank Depot": "d1" },
        fleet,
      ).ok,
    ).toBe(true);
  });

  it("zhRtbzA depot edge: a stated depot number that matches no depot is not guessed onto the only depot", async () => {
    const { mapping, gate } = await resolve([
      depot("d1", "VR Depot", "55550000"),
    ]);
    expect(mapping["Volksbank Depot"]).toBeUndefined();
    expect(gate.ok).toBe(false);
  });

  it("zhRtbzA depot edge: no depot account: the sheet says so, the Giro is never a target", async () => {
    const { keys, mapping, gate } = await resolve([giro]);
    expect(mapping["Volksbank Depot"]).toBeUndefined();
    expect(accountsForImportTransactionPicker(keys[0] ?? "", [giro])).toEqual(
      [],
    );
    expect(gate).toEqual({ ok: false, reason: { key: "createAccountFirst" } });
  });
});
