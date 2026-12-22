import { describe, expect, it } from "vitest";

import { CaptainFetchError } from "@/lib/api/captain-fetch-shared";
import { receiptPreviewErrorCopy } from "@/lib/captain/budget/budget-receipt-client-shared";
import { BudgetTransactionApiError } from "@/lib/captain/budget/budget-transactions-client-shared";

const COPY = {
  couldNotMatch: "Could not match that receipt",
  noMatchDetail:
    "No unmatched Amazon debit uniquely matches the amounts in that file",
  wrongFileDetail: "Use an Amazon Order History.csv from Request your data",
  emptyFileDetail: "No usable Amazon orders in that file",
};

describe("receiptPreviewErrorCopy", () => {
  it("does not repeat the title as the detail", () => {
    const err = new BudgetTransactionApiError(
      "Could not match that receipt",
      409,
      { code: "RECEIPT_NO_MATCH" },
    );
    expect(receiptPreviewErrorCopy(err, COPY)).toEqual({
      title: COPY.couldNotMatch,
      detail: COPY.noMatchDetail,
    });
  });

  it("maps a wrong-file domain code", () => {
    const err = new CaptainFetchError(
      "Use an Amazon order-history CSV (Order History).",
      { status: 400, code: "RECEIPT_NOT_AMAZON" },
    );
    expect(receiptPreviewErrorCopy(err, COPY).detail).toBe(
      COPY.wrongFileDetail,
    );
  });

  it("maps an empty-file domain code", () => {
    const err = new CaptainFetchError("No usable Amazon orders in that file.", {
      status: 400,
      code: "RECEIPT_EMPTY",
    });
    expect(receiptPreviewErrorCopy(err, COPY).detail).toBe(
      COPY.emptyFileDetail,
    );
  });

  it("does not treat a network failure as a no-match", () => {
    const err = new CaptainFetchError("Failed to fetch", { status: 0 });
    expect(receiptPreviewErrorCopy(err, COPY)).toEqual({
      title: COPY.couldNotMatch,
      detail: "Failed to fetch",
    });
  });
});
