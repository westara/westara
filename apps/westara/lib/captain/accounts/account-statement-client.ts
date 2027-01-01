/** Browser side of the account statement: read the period, build the PDF. */

import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import type { AccountStatementPdfLabels } from "@/lib/captain/accounts/account-statement-pdf";
import { loadAccountStatementPdf } from "@/lib/captain/accounts/account-statement-pdf-lazy";
import {
  type AccountStatementDocument,
  parseAccountStatementDocument,
} from "@/lib/captain/accounts/account-statement-shared";
import { formatDate } from "@/lib/captain/core/formatters";
import type { CaptainLocale } from "@/lib/i18n/config";

/** Null when the answer or the PDF is not usable. A failed read throws. */
export async function createAccountStatementPdf(input: {
  accountId: string;
  start: string;
  end: string;
  locale: CaptainLocale;
  formatLocale: string;
  labels: AccountStatementPdfLabels;
}): Promise<{
  document: AccountStatementDocument;
  blob: Blob;
  filename: string;
} | null> {
  const payload = await captainFetchJson<unknown>(
    `/api/accounts/${input.accountId}/statement?from=${input.start}&to=${input.end}`,
  );
  const document = parseAccountStatementDocument(payload);
  if (!document) return null;
  const { buildAccountStatementPdf } = await loadAccountStatementPdf();
  const result = await buildAccountStatementPdf({
    statement: document,
    periodLabel: `${formatDate(document.periodStart, input.formatLocale)} · ${formatDate(document.periodEnd, input.formatLocale)}`,
    locale: input.locale,
    labels: input.labels,
  });
  if (!result.ok) return null;
  return {
    document,
    blob: result.build.blob,
    filename: result.build.filename,
  };
}

export function isAccountStatementTooLong(error: unknown): boolean {
  return (
    error instanceof CaptainFetchError && error.code === "STATEMENT_TOO_LONG"
  );
}
