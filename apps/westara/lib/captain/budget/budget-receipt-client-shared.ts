/** Client fetch for Amazon receipt → split preview. */

import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import type { AmazonReceiptProposal } from "@/lib/captain/budget/budget-receipt-match-shared";
import { BudgetTransactionApiError } from "@/lib/captain/budget/budget-transactions-client-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

function errorCode(err: unknown): string | undefined {
  if (err instanceof BudgetTransactionApiError) return err.code;
  if (err instanceof CaptainFetchError) return err.code;
  return undefined;
}

function toReceiptError(
  err: unknown,
  fallback: string,
  fallbackCode?: string,
): BudgetTransactionApiError {
  if (err instanceof BudgetTransactionApiError) return err;
  if (err instanceof CaptainFetchError) {
    return new BudgetTransactionApiError(err.message || fallback, err.status, {
      requestId: err.requestId,
      code: err.code ?? fallbackCode,
    });
  }
  if (err instanceof Error) {
    return new BudgetTransactionApiError(err.message || fallback, 0, {
      code: fallbackCode,
    });
  }
  return new BudgetTransactionApiError(fallback, 0, { code: fallbackCode });
}

export type ReceiptPreviewErrorCopy = {
  couldNotMatch: string;
  noMatchDetail: string;
  wrongFileDetail: string;
  emptyFileDetail: string;
};

/** Title plus a distinct hint — never repeat the same sentence twice. */
export function receiptPreviewErrorCopy(
  err: unknown,
  copy: ReceiptPreviewErrorCopy,
): { title: string; detail: string | null } {
  const code = errorCode(err);
  const message =
    err instanceof Error && err.message.trim() ? err.message.trim() : "";
  let detail: string | null = null;
  if (code === "RECEIPT_NOT_AMAZON" || /order-history/i.test(message)) {
    detail = copy.wrongFileDetail;
  } else if (code === "RECEIPT_EMPTY" || /no usable amazon/i.test(message)) {
    detail = copy.emptyFileDetail;
  } else if (code === "RECEIPT_NO_MATCH" || /uniquely matches/i.test(message)) {
    detail = copy.noMatchDetail;
  } else if (message && message !== copy.couldNotMatch) {
    detail = message;
  }
  return {
    title: copy.couldNotMatch,
    detail: detail === copy.couldNotMatch ? null : detail,
  };
}

export async function previewAmazonReceiptClient(
  input: {
    csvText: string;
    identityId?: string;
    year?: number;
    month?: number;
  },
  person?: string | null,
): Promise<AmazonReceiptProposal[]> {
  try {
    const data = await captainFetchJson<{
      proposals?: AmazonReceiptProposal[];
      proposal?: AmazonReceiptProposal | null;
    }>(withHouseholdPersonQuery("/api/budget/receipts/preview", person), {
      method: "POST",
      body: JSON.stringify(input),
    });
    const proposals = data.proposals ?? (data.proposal ? [data.proposal] : []);
    if (proposals.length === 0) {
      throw new BudgetTransactionApiError("Could not match that receipt", 409, {
        code: "RECEIPT_NO_MATCH",
      });
    }
    return proposals;
  } catch (err) {
    throw toReceiptError(err, "Could not match that receipt");
  }
}

export async function applyAmazonReceiptClient(
  input: AmazonReceiptProposal,
  person?: string | null,
): Promise<void> {
  try {
    await captainFetchJson(
      withHouseholdPersonQuery("/api/budget/receipts/apply", person),
      {
        method: "POST",
        body: JSON.stringify({
          identityId: input.identityId,
          kind: input.kind,
          parts: input.parts,
          remainderCategory: input.remainderCategory,
          remainderNotes: input.remainderNotes,
          lines: input.lines,
        }),
      },
    );
  } catch (err) {
    throw toReceiptError(err, "Could not apply that receipt");
  }
}

export async function commitAmazonReceiptClient(
  input: { identityId: string; lines: AmazonReceiptProposal["lines"] },
  person?: string | null,
): Promise<void> {
  try {
    await captainFetchJson(
      withHouseholdPersonQuery("/api/budget/receipts/commit", person),
      { method: "POST", body: JSON.stringify(input) },
    );
  } catch (err) {
    throw toReceiptError(err, "Could not save receipt evidence");
  }
}
