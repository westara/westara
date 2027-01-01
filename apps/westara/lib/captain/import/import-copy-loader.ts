import type {
  ImportPreviewSummary,
  ImportRowFlag,
  ImportSheetKey,
} from "@/lib/captain/core/types";
import {
  IMPORT_SHEET_KEYS,
  IMPORT_WIZARD_MODE_VALUES,
  IMPORT_WIZARD_SCOPE_VALUES,
  IMPORT_WIZARD_STEP_IDS,
  type ImportCopyTranslator,
  type ImportGateReasonKey,
  type ImportPrepNotice,
  type ImportValidationErrorKey,
  importBrokerHintKey,
  importBrokerLabelKey,
  importBrokerShortLabelKey,
  importBrokerStepDetailKey,
  importBrokerStepLabelKey,
  importGateReasonKey,
  importModeDescriptionKey,
  importModeLabelKey,
  importPrepNoticeKey,
  importRowFlagKey,
  importScopeDescriptionKey,
  importScopeLabelKey,
  importSheetLabelKey,
  importSheetShortLabelKey,
  importStepLabelKey,
  importTransactionTypeKey,
  importValidationErrorKey,
  isImportRowFlagCode,
} from "@/lib/captain/import/import-copy-keys";
import type { ImportWizardStep } from "@/lib/captain/import/import-preview-shared";
import {
  type BrokerExportStep,
  type BrokerPresetId,
  brokerPresetById,
} from "@/lib/captain/import/parsers/broker-presets-shared";
import { numberFormatLocale } from "@/lib/i18n/config";
import { formatMessage } from "@/lib/i18n/message-format";

export type ImportGateReason = {
  key: ImportGateReasonKey;
  params?: Record<string, string | number>;
};

type ImportIntlTranslator = {
  (key: string): string;
  raw: (key: string) => string;
};

export function createImportTranslator(
  t: ImportIntlTranslator,
): ImportCopyTranslator {
  return (key, values) => (values ? formatMessage(t.raw(key), values) : t(key));
}

export function importPluralize(
  t: ImportCopyTranslator,
  count: number,
  oneKey: string,
  manyKey: string,
  values?: Record<string, string | number>,
): string {
  if (count === 1) return t(oneKey, values);
  return t(manyKey, { ...values, count });
}

export function formatImportGateReason(
  t: ImportCopyTranslator,
  reason: ImportGateReason,
): string {
  return t(importGateReasonKey(reason.key), reason.params);
}

export function formatImportValidationError(
  t: ImportCopyTranslator,
  key: ImportValidationErrorKey,
): string {
  return t(importValidationErrorKey(key));
}

export function formatImportPrepNotice(
  t: ImportCopyTranslator,
  notice: ImportPrepNotice,
  broker?: BrokerPresetId,
): string {
  const params = { ...notice.params };
  if (notice.key === "brokerMapped") {
    params.broker = importBrokerLabel(t, broker ?? "other");
  }
  return t(importPrepNoticeKey(notice.key), params);
}

function withLocalizedFlagParams(
  t: ImportCopyTranslator,
  params?: Record<string, string | number>,
): Record<string, string | number> | undefined {
  if (!params) return params;
  const type = params.type;
  if (typeof type !== "string") return params;
  const typeKey = importTransactionTypeKey(type);
  const label = t(typeKey);
  return {
    ...params,
    type: label && label !== typeKey ? label : type,
  };
}

export function formatImportRowFlag(
  t: ImportCopyTranslator,
  flag: ImportRowFlag,
): string {
  if (!isImportRowFlagCode(flag.code)) return flag.message;
  const key = importRowFlagKey(flag.code);
  const formatted = t(key, withLocalizedFlagParams(t, flag.params));
  if (!formatted || formatted === key) return flag.message;
  return formatted;
}

export function importStepLabel(
  t: ImportCopyTranslator,
  step: ImportWizardStep,
): string {
  return t(importStepLabelKey(step));
}

export function importSheetLabel(
  t: ImportCopyTranslator,
  sheet: ImportSheetKey,
): string {
  return t(importSheetLabelKey(sheet));
}

export function importSheetShortLabel(
  t: ImportCopyTranslator,
  sheet: ImportSheetKey,
): string {
  return t(importSheetShortLabelKey(sheet));
}

export function importHealthLabel(
  t: ImportCopyTranslator,
  health: ImportPreviewSummary["health"],
): string {
  return t(`health.${health}`);
}

export function importCommitLabel(
  t: ImportCopyTranslator,
  logbookOnly: boolean,
): string {
  return t(logbookOnly ? "commit.logbook" : "commit.fleet");
}

export function importBrokerLabel(
  t: ImportCopyTranslator,
  broker: BrokerPresetId,
): string {
  return t(importBrokerLabelKey(broker));
}

export function importBrokerShortLabel(
  t: ImportCopyTranslator,
  broker: BrokerPresetId,
): string {
  return t(importBrokerShortLabelKey(broker));
}

export function importBrokerHint(
  t: ImportCopyTranslator,
  broker: BrokerPresetId,
): string | undefined {
  const hint = t(importBrokerHintKey(broker));
  return hint === importBrokerHintKey(broker) ? undefined : hint;
}

export function importBrokerExportSteps(
  t: ImportCopyTranslator,
  broker: BrokerPresetId,
): BrokerExportStep[] {
  const preset = brokerPresetById(broker);
  return Array.from({ length: preset.exportStepCount }, (_, index) => {
    const detailKey = importBrokerStepDetailKey(broker, index);
    const detail = t(detailKey);
    return {
      label: t(importBrokerStepLabelKey(broker, index)),
      detail: detail === detailKey ? undefined : detail,
    };
  });
}

export function formatLogbookImportPreviewSummary(
  t: ImportCopyTranslator,
  total: number,
  importable: number,
  duplicates: number,
  mappedAccounts: number,
  formatLocale: string,
  manual = 0,
): string {
  return t("preview.logbookSummary", {
    total: total.toLocaleString(numberFormatLocale(formatLocale)),
    importable: importable.toLocaleString(numberFormatLocale(formatLocale)),
    duplicates: duplicates.toLocaleString(numberFormatLocale(formatLocale)),
    manual: manual.toLocaleString(numberFormatLocale(formatLocale)),
    mappedAccounts: mappedAccounts.toLocaleString(
      numberFormatLocale(formatLocale),
    ),
  });
}

export function formatLastImportAge(
  t: ImportCopyTranslator,
  at: string,
): string {
  const then = Date.parse(at);
  if (Number.isNaN(then)) return t("lastImport.recently");
  const days = Math.floor((Date.now() - then) / 86_400_000);
  if (days <= 0) return t("lastImport.today");
  if (days === 1) return t("lastImport.yesterday");
  if (days < 7) return t("lastImport.daysAgo", { days });
  if (days < 30) {
    return t("lastImport.weeksAgo", { weeks: Math.floor(days / 7) });
  }
  return t("lastImport.monthsAgo", { months: Math.floor(days / 30) });
}

export function transactionAccountKeyLabel(
  t: ImportCopyTranslator,
  key: string,
): string {
  return key === "__unassigned__" ? t("transactionAccounts.unassigned") : key;
}

export function buildImportWizardSteps(t: ImportCopyTranslator) {
  return IMPORT_WIZARD_STEP_IDS.map((id) => ({
    id,
    label: importStepLabel(t, id),
  }));
}

export function buildImportWizardModeOptions(t: ImportCopyTranslator) {
  return IMPORT_WIZARD_MODE_VALUES.map((value) => ({
    value,
    label: t(importModeLabelKey(value)),
    description: t(importModeDescriptionKey(value)),
  }));
}

export function buildImportWizardScopeOptions(t: ImportCopyTranslator) {
  return IMPORT_WIZARD_SCOPE_VALUES.map((value) => ({
    value,
    label: t(importScopeLabelKey(value)),
    description: t(importScopeDescriptionKey(value)),
  }));
}

export function buildImportSheetSpecs(t: ImportCopyTranslator) {
  return IMPORT_SHEET_KEYS.map((key) => ({
    key,
    label: importSheetLabel(t, key),
  }));
}
