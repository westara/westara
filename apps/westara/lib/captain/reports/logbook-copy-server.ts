import "server-only";

import {
  type CaptainLocale,
  DEFAULT_CAPTAIN_LOCALE,
  formatLocaleForUiLocale,
  normalizeCaptainLocale,
  numberFormatLocale,
} from "@/lib/i18n/config";
import { formatMessage } from "@/lib/i18n/message-format";
import { productMessagesForLocale } from "@/lib/i18n/product-messages-shared";

export const LOGBOOK_BULK_PATCH_API_ERROR_CODES = {
  NO_SCOPE: "api.noScope",
  TICKER_REQUIRED: "api.tickerRequired",
  ACCOUNT_REQUIRED: "api.accountRequired",
} as const;

export type LogbookBulkPatchApiErrorCode =
  | (typeof LOGBOOK_BULK_PATCH_API_ERROR_CODES)[keyof typeof LOGBOOK_BULK_PATCH_API_ERROR_CODES]
  | "api.invalidPayload"
  | "api.noTransactionsMatch"
  | "api.invalidTicker"
  | "api.accountNotFound"
  | "api.updateFailed";

function resolveCaptainLocale(locale: string): CaptainLocale {
  return normalizeCaptainLocale(locale) ?? DEFAULT_CAPTAIN_LOCALE;
}

function getLogbookMessage(locale: string, key: string): string {
  const captainLocale = resolveCaptainLocale(locale);
  const root = productMessagesForLocale(captainLocale);
  const parts = key.split(".");
  let current: unknown = root.logbook;
  for (const part of parts) {
    if (!current || typeof current !== "object") return key;
    current = (current as Record<string, unknown>)[part];
  }
  return typeof current === "string" ? current : key;
}

export function resolveLogbookBulkPatchZodErrorCode(
  err: unknown,
): LogbookBulkPatchApiErrorCode {
  if (!(err && typeof err === "object" && "issues" in err)) {
    return "api.invalidPayload";
  }
  const issues = (err as { issues: { message?: string }[] }).issues;
  for (const issue of issues) {
    if (issue.message?.startsWith("api.")) {
      return issue.message as LogbookBulkPatchApiErrorCode;
    }
  }
  return "api.invalidPayload";
}

export function formatLogbookBulkPatchApiErrorForLocale(
  locale: string,
  code: LogbookBulkPatchApiErrorCode,
): string {
  return getLogbookMessage(locale, `bulk.${code}`);
}

export function formatLogbookBulkPatchTooManyForLocale(
  locale: string,
  resolved: number,
  max: number,
): string {
  const captainLocale = resolveCaptainLocale(locale);
  const formatLocale = formatLocaleForUiLocale(captainLocale);
  return formatMessage(getLogbookMessage(locale, "bulk.patchTooMany"), {
    resolved: resolved.toLocaleString(numberFormatLocale(formatLocale)),
    max: max.toLocaleString(numberFormatLocale(formatLocale)),
  });
}
