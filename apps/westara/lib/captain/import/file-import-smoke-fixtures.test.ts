import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { parseCamt } from "@/lib/captain/ai/bank-csv-parsers";
import { parseEtoroCsvWithMeta } from "@/lib/captain/import/parsers/etoro-parser";
import { parseGenericCsv } from "@/lib/captain/import/parsers/generic-csv-mapper";
import { parseIbkrCsvWithMeta } from "@/lib/captain/import/parsers/ibkr-parser";
import { prepareBrokerImportFile } from "@/lib/captain/import/parsers/prepare-broker-import";

const FIXTURES = join(import.meta.dirname, "fixtures");

function readFixture(name: string): string {
  return readFileSync(join(FIXTURES, name), "utf8");
}

describe("file import smoke fixtures", () => {
  it("parses the generic CSV as one EUR buy", async () => {
    const text = readFixture("file-import-smoke-generic.csv");
    const parsed = parseGenericCsv(text);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]).toMatchObject({
      Type: "Buy",
      Symbol: "E2ECSV",
      Qty: 4,
      Price: 25,
      Amount: 100,
      Currency: "EUR",
      "External Ref": "e2e-csv-1",
    });

    const file = new File([text], "file-import-smoke-generic.csv", {
      type: "text/csv",
    });
    const prep = await prepareBrokerImportFile(file, "auto");
    expect(prep.broker).toBe("other");
    expect(prep.rowCount).toBe(1);
  });

  it("parses the eToro activity CSV as one EUR open", async () => {
    const text = readFixture("file-import-smoke-etoro.csv");
    const parsed = parseEtoroCsvWithMeta(text);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.skipped).toEqual({
      cfd: 0,
      leverage: 0,
      copy: 0,
      unmapped: 0,
    });
    expect(parsed.rows[0]).toMatchObject({
      Type: "Buy",
      Symbol: "E2EETR",
      Qty: 3,
      Price: 10,
      Amount: 30,
      Currency: "EUR",
      "External Ref": "etoro:pos:748291003:open",
    });

    const file = new File([text], "file-import-smoke-etoro.csv", {
      type: "text/csv",
    });
    const prep = await prepareBrokerImportFile(file, "auto");
    expect(prep.broker).toBe("etoro");
    expect(prep.rowCount).toBe(1);
  });

  it("parses the IBKR Flex CSV as one EUR buy", async () => {
    const text = readFixture("file-import-smoke-ibkr.csv");
    const parsed = parseIbkrCsvWithMeta(text);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]).toMatchObject({
      Type: "Buy",
      Symbol: "E2EIBK",
      Qty: 5,
      Price: 8,
      Amount: 40,
      Currency: "EUR",
      "External Ref": "ibkr:U4481001:exe:e2e-ibkr-exec-1",
    });

    const file = new File([text], "file-import-smoke-ibkr.csv", {
      type: "text/csv",
    });
    const prep = await prepareBrokerImportFile(file, "auto");
    expect(prep.broker).toBe("interactive_brokers");
    expect(prep.rowCount).toBe(1);
  });

  it("parses the CAMT.053 statement as two balanced bookings", () => {
    const parsed = parseCamt(readFixture("file-import-smoke-camt053.xml"));
    expect(parsed.format).toBe("camt053");
    expect(parsed.errors).toEqual([]);
    expect(parsed.statement).toMatchObject({
      opening: 100,
      closing: 127.5,
      currency: "EUR",
      iban: "DE89370400440532013000",
    });
    expect(parsed.transactions).toEqual([
      expect.objectContaining({
        date: "2026-01-12",
        amount: 12.5,
        flow: "expense",
        description: expect.stringContaining("E2ECAMT GROCER"),
      }),
      expect.objectContaining({
        date: "2026-01-13",
        amount: 40,
        flow: "income",
        description: expect.stringContaining("E2ECAMT SALARY"),
      }),
    ]);
  });
});
