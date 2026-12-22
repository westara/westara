import { describe, expect, it } from "vitest";

import { budgetPdfShareToastForResult } from "@/lib/captain/budget/budget-pdf-share-toast-shared";
import { reportPdfFail } from "@/lib/captain/reports/pdf/report-pdf-result-shared";

const copy = {
  nothingToExport: "Nothing",
  pdfDownloaded: "Downloaded",
  pdfFailed: "Failed",
  pdfShared: "Shared",
  pdfShareFailed: "Share failed",
};

describe("budgetPdfShareToastForResult", () => {
  it("maps shared delivery to success", () => {
    const toast = budgetPdfShareToastForResult(
      { ok: true, delivery: "shared" },
      copy,
    );
    expect(toast).toEqual({ type: "success", message: "Shared" });
  });

  it("stays silent on abort", () => {
    expect(
      budgetPdfShareToastForResult({ ok: false, aborted: true }, copy),
    ).toEqual({ type: "silent" });
  });

  it("maps share codes to shareFailed", () => {
    expect(
      budgetPdfShareToastForResult(
        { ok: false, code: "share_unsupported" },
        copy,
      ),
    ).toEqual({ type: "error", message: "Share failed" });
    expect(
      budgetPdfShareToastForResult({ ok: false, code: "share_failed" }, copy),
    ).toEqual({ type: "error", message: "Share failed" });
  });

  it("maps PDF build failures via report toast", () => {
    const fail = reportPdfFail("empty_rows", "none", { kind: "budget" });
    expect(budgetPdfShareToastForResult(fail, copy)).toEqual({
      type: "error",
      message: "Nothing",
    });
  });
});
