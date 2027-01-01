import "server-only";

import { formatDate } from "@/lib/captain/core/formatters";
import {
  CASH_OPENING_NOTES_FALLBACK,
  type CashOpeningNotesKind,
  formatCashOpeningLogbookNotes,
} from "@/lib/captain/import/cash-opening-notes-shared";
import {
  type CashSnapshotErrorCode,
  isCashSnapshotError,
} from "@/lib/captain/import/cash-snapshot-errors-shared";
import type {
  ImportPrepNotice,
  ImportValidationErrorKey,
} from "@/lib/captain/import/import-copy-keys";
import {
  formatImportGateReason,
  formatImportPrepNotice,
  formatImportValidationError,
  type ImportGateReason,
} from "@/lib/captain/import/import-copy-loader";
import type { BrokerPresetId } from "@/lib/captain/import/parsers/broker-presets-shared";
import {
  type CaptainLocale,
  formatLocaleForUiLocale,
  numberFormatLocale,
} from "@/lib/i18n/config";
import { productMessagesForLocale } from "@/lib/i18n/product-messages-shared";

type ImportMessages = Record<string, unknown>;

function getNestedMessageValue(
  messages: ImportMessages,
  key: string,
): string | undefined {
  const parts = key.split(".");
  let current: unknown = messages;
  for (const part of parts) {
    if (!current || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return typeof current === "string" ? current : undefined;
}

function createServerImportTranslator(messages: ImportMessages) {
  return (key: string, values?: Record<string, string | number>) => {
    const template = getNestedMessageValue(messages, key);
    if (!template) return key;
    if (!values) return template;
    return template.replace(/\{(\w+)\}/g, (_, varName: string) =>
      String(values[varName] ?? `{${varName}}`),
    );
  };
}

export function loadImportMessages(locale: string): ImportMessages {
  return productMessagesForLocale(locale).import as ImportMessages;
}

export function formatImportGateReasonForLocale(
  locale: string,
  reason: ImportGateReason,
): string {
  const t = createServerImportTranslator(loadImportMessages(locale));
  return formatImportGateReason(t, reason);
}

export function formatImportValidationErrorForLocale(
  locale: string,
  key: ImportValidationErrorKey,
): string {
  const t = createServerImportTranslator(loadImportMessages(locale));
  return formatImportValidationError(t, key);
}

export function formatImportValidationFailedForLocale(locale: string): string {
  const t = createServerImportTranslator(loadImportMessages(locale));
  return t("gates.validationFailed");
}

export function formatImportCashBalanceUpdatedForLocale(
  locale: CaptainLocale,
  balanceEur: number,
): string {
  const t = createServerImportTranslator(loadImportMessages(locale));
  const formatLocale = formatLocaleForUiLocale(locale);
  return t("cash.balanceUpdatedMessage", {
    amount: balanceEur.toLocaleString(numberFormatLocale(formatLocale)),
  });
}

const CASH_NOTES_MESSAGE_KEY: Record<CashOpeningNotesKind, string> = {
  snapshot: "cash.logbookNotesSnapshot",
  statement_closing: "cash.logbookNotesStatementClosing",
};

/**
 * Default logbook notes for cash opening_balance (snapshot or statement closing).
 * Optional detail is the import run label / filename.
 */
export function formatImportCashLogbookNotesForLocale(
  locale: CaptainLocale,
  kind: CashOpeningNotesKind,
  detail?: string | null,
): string {
  const t = createServerImportTranslator(loadImportMessages(locale));
  const key = CASH_NOTES_MESSAGE_KEY[kind];
  const fromMessages = t(key);
  const baseLabel =
    fromMessages && fromMessages !== key
      ? fromMessages
      : CASH_OPENING_NOTES_FALLBACK[kind];
  return formatCashOpeningLogbookNotes({ baseLabel, detail });
}

/** Default display name for cash opening_balance rows (EN/DE). */
export function formatImportCashLogbookNameForLocale(
  locale: CaptainLocale,
): string {
  const t = createServerImportTranslator(loadImportMessages(locale));
  const fromMessages = t("cash.defaultAccountName");
  if (fromMessages && fromMessages !== "cash.defaultAccountName") {
    return fromMessages;
  }
  return "Cash";
}

export type ImportApiErrorKey =
  | "missingFile"
  | "fileTooLarge"
  | "rateLimit"
  | "missingJobId"
  | "notFound"
  | "brokerConversionFailed"
  | "cashRequiredFields"
  | "snapshotFailed"
  | "cashCsvParseFailed"
  | "cashCsvCommitGuard"
  | "balanceMustBePositive"
  | "dateMustBeIso"
  | "accountNotFound"
  | "cashAccountOnly"
  | "cashAccountNotEur"
  | "cardAccountNotPositive"
  | "cardStatementOnGiro"
  | "ibanNotMatched"
  | "fxRateMissing"
  | "staleAsOf"
  | "serverError";

export type ImportApiMessageKey = "importStarted" | "portfolioImportStarted";

const CASH_SNAPSHOT_API_KEYS: Record<CashSnapshotErrorCode, ImportApiErrorKey> =
  {
    balanceMustBePositive: "balanceMustBePositive",
    dateMustBeIso: "dateMustBeIso",
    accountNotFound: "accountNotFound",
    cashAccountOnly: "cashAccountOnly",
    cashAccountNotEur: "cashAccountNotEur",
    cardAccountNotPositive: "cardAccountNotPositive",
    cardStatementOnGiro: "cardStatementOnGiro",
    ibanNotMatched: "ibanNotMatched",
    fxRateMissing: "fxRateMissing",
    staleAsOf: "staleAsOf",
  };

export function formatImportApiErrorForLocale(
  locale: string,
  key: ImportApiErrorKey,
  values?: Record<string, string | number>,
): string {
  const t = createServerImportTranslator(loadImportMessages(locale));
  return t(`api.${key}`, values);
}

export function formatImportApiMessageForLocale(
  locale: string,
  key: ImportApiMessageKey,
  values?: Record<string, string | number>,
): string {
  const t = createServerImportTranslator(loadImportMessages(locale));
  return t(`api.${key}`, values);
}

export function formatImportPrepNoticeForLocale(
  locale: string,
  notice: ImportPrepNotice,
  broker?: BrokerPresetId,
): string {
  const t = createServerImportTranslator(loadImportMessages(locale));
  return formatImportPrepNotice(t, notice, broker);
}

export function formatImportRateLimitErrorForLocale(
  locale: string,
  max: number,
  windowMs: number,
): string {
  const minutes = Math.max(1, Math.ceil(windowMs / 60_000));
  return formatImportApiErrorForLocale(locale, "rateLimit", { max, minutes });
}

/**
 * One previous cash figure for the opening note. Not a history stack.
 * Amount (2 decimals, no € — the template carries it) and short date use
 * the note locale's product format: DE "vorher 80,01 € @ 07.09.2026" (#360 S3-8).
 */
export function formatImportCashOpeningPreviousForLocale(
  locale: CaptainLocale,
  input: { amount: number; date: string },
): string {
  const formatLocale = formatLocaleForUiLocale(locale);
  const amount = new Intl.NumberFormat(numberFormatLocale(formatLocale), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(input.amount);
  const date = formatDate(input.date, formatLocale);
  const t = createServerImportTranslator(loadImportMessages(locale));
  const template = t("cash.openingPrevious");
  const text =
    template && template !== "cash.openingPrevious"
      ? template
      : "previously {amount}\u00a0€ @ {date}";
  return text.replaceAll("{amount}", amount).replaceAll("{date}", date);
}

export function formatImportCashSnapshotErrorForLocale(
  locale: string,
  err: unknown,
): string {
  if (isCashSnapshotError(err)) {
    const key = CASH_SNAPSHOT_API_KEYS[err.code];
    return formatImportApiErrorForLocale(locale, key);
  }
  return formatImportApiErrorForLocale(locale, "snapshotFailed");
}
