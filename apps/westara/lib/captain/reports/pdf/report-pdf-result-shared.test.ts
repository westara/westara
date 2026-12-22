import { describe, expect, it } from "vitest";

import {
  isReportPdfErrorCode,
  reportPdfErrorCodeFromUnknown,
  reportPdfFail,
  reportPdfOk,
} from "@/lib/captain/reports/pdf/report-pdf-result-shared";
import { reportPdfToastForResult } from "@/lib/captain/reports/pdf/report-pdf-ui-shared";
import {
  firstValidationFailure,
  validateNonEmptyRows,
  validateReportPdfChromeLabels,
  validateReportPdfLocale,
} from "@/lib/captain/reports/pdf/report-pdf-validate-shared";

describe("reportPdf result helpers", () => {
  it("builds ok and fail results", () => {
    const ok = reportPdfOk(
      { blob: new Blob(), filename: "a.pdf", byteLength: 10 },
      {
        kind: "closed",
        filename: "a.pdf",
        byteLength: 10,
        durationMs: 1,
        rowCount: 2,
        locale: "en",
      },
    );
    expect(ok.ok).toBe(true);
    const fail = reportPdfFail("empty_rows", "none", { kind: "closed" });
    expect(fail.ok).toBe(false);
    if (!fail.ok) expect(fail.error.code).toBe("empty_rows");
  });

  it("detects error codes", () => {
    expect(isReportPdfErrorCode("empty_rows")).toBe(true);
    expect(isReportPdfErrorCode("nope")).toBe(false);
    expect(reportPdfErrorCodeFromUnknown(new Error("No rows empty"))).toBe(
      "empty_rows",
    );
    expect(reportPdfErrorCodeFromUnknown(new Error("boom"))).toBe(
      "render_failed",
    );
  });
});

describe("validation", () => {
  it("rejects bad locale and empty rows", () => {
    expect(validateReportPdfLocale("sv", "closed")?.error.code).toBe(
      "invalid_locale",
    );
    expect(validateNonEmptyRows(0, "dividends", "empty")?.error.code).toBe(
      "empty_rows",
    );
    expect(
      firstValidationFailure(
        validateReportPdfLocale("en", "closed"),
        validateNonEmptyRows(0, "closed", "empty"),
      )?.error.code,
    ).toBe("empty_rows");
  });

  it("requires chrome labels", () => {
    const fail = validateReportPdfChromeLabels({}, "year_end_aum");
    expect(fail?.error.code).toBe("invalid_labels");
    expect(fail?.error.details).toMatchObject({
      missing: expect.arrayContaining(["brand", "footer"]),
    });
  });
});

describe("reportPdfToastForResult", () => {
  const copy = {
    nothingToExport: "Nothing",
    pdfDownloaded: "Downloaded",
    pdfFailed: "Failed",
  };

  it("maps success and empty", () => {
    expect(
      reportPdfToastForResult(
        reportPdfOk(
          { blob: new Blob(), filename: "x.pdf", byteLength: 1 },
          {
            kind: "closed",
            filename: "x.pdf",
            byteLength: 1,
            durationMs: 1,
            rowCount: 1,
            locale: "en",
          },
        ),
        copy,
      ),
    ).toEqual({ type: "success", message: "Downloaded" });

    expect(
      reportPdfToastForResult(reportPdfFail("empty_rows", "none"), copy)
        .message,
    ).toBe("Nothing");
  });
});
