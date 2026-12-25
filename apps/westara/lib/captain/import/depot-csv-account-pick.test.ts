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
import type { ImportAccountOption } from "@/lib/captain/import/import-transaction-accounts-shared";
import {
  accountsForImportTransactionPicker,
  assertImportTransactionGroupsMapped,
  ImportUnmappedTransactionGroupsError,
  resolveImportTransactionAccountId,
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

  describe("MG + OG household files (synthetic, shared settlement Giro)", () => {
    const MG_DEPOT = "70010011";
    const OG_DEPOT = "70020022";

    async function previewOfMemberCsv(depotNumber: string, holder: string) {
      const text = readFileSync(FIXTURE, "utf8")
        .replace("Depot;12340042", `Depot;${depotNumber}`)
        .replaceAll("Max Beispiel", holder);
      const name = `Depotumsaetze_${depotNumber}.csv`;
      const prepared = await prepareBrokerImportFile(
        new File([text], name, { type: "text/csv" }),
        "auto",
      );
      const parsed = parseWorkbook(await prepared.file.arrayBuffer());
      return { ...toImportPreview(parsed, name), rows: parsed.transactions };
    }

    const mg = {
      id: "mg",
      name: "MG · VR Depot",
      accountType: "bank_portfolio",
      ownerLabel: "Mia Gruen",
      ibanLast4: "0042",
      externalRef: MG_DEPOT,
    };
    const og = {
      id: "og",
      name: "OG · VR Depot",
      accountType: "bank_portfolio",
      ownerLabel: "Ole Gruen",
      externalRef: OG_DEPOT,
    };

    async function route(
      depotNumber: string,
      holder: string,
      fleet: ImportAccountOption[],
    ) {
      const preview = await previewOfMemberCsv(depotNumber, holder);
      const keys = preview.transactionAccountKeys ?? [];
      const mapping = suggestTransactionAccountMapping(
        keys,
        fleet,
        preview.sourceAccount,
      );
      const byName = new Map(fleet.map((a) => [a.name, a.id]));
      const targets = preview.rows.map((tx) =>
        resolveImportTransactionAccountId(tx, mapping, byName),
      );
      return { preview, keys, mapping, targets, byName };
    }

    it("the OG file routes every trade and dividend only to the OG depot", async () => {
      const { preview, targets } = await route(OG_DEPOT, "Ole Gruen", [mg, og]);
      expect(preview.sourceAccount?.depotNumber).toBe(OG_DEPOT);
      const types = new Set(preview.rows.map((tx) => tx.transactionType));
      expect(types.has("dividend")).toBe(true);
      expect(types.size).toBeGreaterThan(1);
      expect(targets.length).toBe(preview.rows.length);
      expect(new Set(targets)).toEqual(new Set(["og"]));
    });

    it("the MG file routes every trade and dividend only to the MG depot", async () => {
      const { targets } = await route(MG_DEPOT, "Mia Gruen", [mg, og]);
      expect(new Set(targets)).toEqual(new Set(["mg"]));
    });

    it("the OG file with an OG depot that has no stored number stays unmapped (shared Giro last 4 is not used), save blocked", async () => {
      const fleet = [mg, { ...og, externalRef: undefined }];
      const { preview, keys, mapping, byName } = await route(
        OG_DEPOT,
        "Mia Gruen",
        fleet,
      );
      expect(mapping).toEqual({});
      expect(transactionAccountMappingGate(true, keys, mapping, fleet).ok).toBe(
        false,
      );
      expect(() =>
        assertImportTransactionGroupsMapped(preview.rows, mapping, byName),
      ).toThrow(ImportUnmappedTransactionGroupsError);
    });

    it("the OG file with two depots carrying the OG number stays unmapped, save blocked", async () => {
      const fleet = [mg, og, { ...og, id: "og2", name: "OG Alt" }];
      const { preview, mapping, byName } = await route(
        OG_DEPOT,
        "Ole Gruen",
        fleet,
      );
      expect(mapping).toEqual({});
      expect(() =>
        assertImportTransactionGroupsMapped(preview.rows, mapping, byName),
      ).toThrow(ImportUnmappedTransactionGroupsError);
    });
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
