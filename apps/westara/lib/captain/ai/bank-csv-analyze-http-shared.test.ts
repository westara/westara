import { describe, expect, it } from "vitest";

import { bankCsvAnalyzeKeepsParsedRows } from "@/lib/captain/ai/bank-csv-analyze-http-shared";

describe("bankCsvAnalyzeKeepsParsedRows", () => {
  it("keeps the parsed rows on 429", () => {
    expect(
      bankCsvAnalyzeKeepsParsedRows({ status: 429, code: "RATE_LIMITED" }),
    ).toBe(true);
    expect(bankCsvAnalyzeKeepsParsedRows({ status: 429, code: null })).toBe(
      true,
    );
  });

  it("does not treat a server error as a quiet keep", () => {
    expect(
      bankCsvAnalyzeKeepsParsedRows({ status: 500, code: "INTERNAL" }),
    ).toBe(false);
    expect(bankCsvAnalyzeKeepsParsedRows({ status: 200, code: null })).toBe(
      false,
    );
  });
});
