import { describe, expect, it } from "vitest";

import {
  formatLogbookProvenanceSourceLine,
  parseBankAisProviderId,
  resolveLogbookImportProvenance,
} from "@/lib/captain/reports/logbook-import-provenance-shared";

describe("resolveLogbookImportProvenance", () => {
  it("labels BANKSapi depot snapshots as Open Banking", () => {
    expect(
      resolveLogbookImportProvenance({
        hasImportHash: true,
        externalRef: "bankais:banksapi:sec:acc-1::prod-1:pos:tx-1",
      }),
    ).toMatchObject({
      channel: "open_banking",
      providerBrand: "BANKSapi",
      orderId: null,
    });
  });

  it("labels finAPI depot snapshots as Open Banking without the hash", () => {
    expect(
      resolveLogbookImportProvenance({
        hasImportHash: true,
        externalRef: "bankais:finapi:sec:3590848:pos:4149940",
      }),
    ).toEqual({
      channel: "open_banking",
      providerBrand: "finAPI",
      orderId: null,
      longRef: false,
    });
  });

  it("labels a CSV SHA hash as file/import with no fake order id", () => {
    const hash = "a".repeat(64);
    expect(
      resolveLogbookImportProvenance({
        hasImportHash: true,
        externalRef: hash,
        importHash: hash,
      }),
    ).toMatchObject({
      channel: "import",
      providerBrand: null,
      orderId: null,
    });
  });

  it("keeps a broker Auftrags-Nr. on file imports", () => {
    expect(
      resolveLogbookImportProvenance({
        hasImportHash: true,
        externalRef: "69616100000",
      }),
    ).toMatchObject({
      channel: "import",
      orderId: "69616100000",
      longRef: false,
    });
  });

  it("hides the Westara account id on a watch-only UTXO plug", () => {
    expect(
      resolveLogbookImportProvenance({
        externalRef: "btc:reconcile:774a35b6-6221-4177-9112-3c6881674a8e",
      }),
    ).toMatchObject({
      channel: "watch_only",
      orderId: null,
      longRef: false,
    });
  });

  it("keeps a watch-only chain ref", () => {
    const ref =
      "btc:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa:in:0";
    expect(
      resolveLogbookImportProvenance({
        hasImportHash: true,
        externalRef: ref,
      }),
    ).toMatchObject({
      channel: "watch_only",
      orderId: ref,
      longRef: true,
    });
  });

  it("maps eToro refs to direct_api without showing the full hash", () => {
    expect(
      resolveLogbookImportProvenance({
        hasImportHash: true,
        externalRef: "etoro:pos:1001:close",
      }),
    ).toMatchObject({
      channel: "direct_api",
      providerBrand: "eToro",
      orderId: "1001",
      longRef: false,
    });
  });

  it("returns null for a manual row", () => {
    expect(
      resolveLogbookImportProvenance({
        hasImportHash: false,
        externalRef: null,
      }),
    ).toBeNull();
  });
});

describe("parseBankAisProviderId / source line", () => {
  it("reads the vendor from a depot hash", () => {
    expect(
      parseBankAisProviderId("bankais:finapi:sec:3590848:pos:4149940"),
    ).toBe("finapi");
    expect(parseBankAisProviderId("bankais:banksapi:tx-1")).toBe("banksapi");
  });

  it("joins channel and vendor without a Quelle row", () => {
    expect(formatLogbookProvenanceSourceLine("Open Banking", "finAPI")).toBe(
      "Open Banking · finAPI",
    );
    expect(formatLogbookProvenanceSourceLine("Datei-Import", null)).toBe(
      "Datei-Import",
    );
  });
});
