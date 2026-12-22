/** Message key identifiers for the `import` i18n namespace. */

import type { ImportSheetKey } from "@/lib/captain/core/types";
import type { ImportWizardStep } from "@/lib/captain/import/import-preview-shared";
import type {
  ImportWizardMode,
  ImportWizardScope,
} from "@/lib/captain/import/import-wizard-shared";
import type { BrokerPresetId } from "@/lib/captain/import/parsers/broker-presets-shared";

export const IMPORT_WIZARD_STEP_IDS = [
  "choose",
  "inspect",
  "confirm",
  "importing",
  "complete",
] as const satisfies readonly ImportWizardStep[];

export const IMPORT_WIZARD_MODE_VALUES = [
  "portfolio",
  "cash",
] as const satisfies readonly ImportWizardMode[];

/** User/docs labels still cover forced scopes only — product default is content-driven. */
export const IMPORT_WIZARD_SCOPE_VALUES = [
  "logbook",
  "workbook",
] as const satisfies readonly Exclude<ImportWizardScope, "auto">[];

export const IMPORT_SHEET_KEYS = [
  "accounts",
  "holdings",
  "transactions",
  "closed",
  "dividends",
  "budget",
  "aum",
  "momentum",
] as const satisfies readonly ImportSheetKey[];

export const BROKER_PRESET_IDS = [
  "auto",
  "etoro",
  "robinhood",
  "volksbank",
  "comdirect",
  "consorsbank",
  "trade_republic",
  "interactive_brokers",
  "degiro",
  "other",
] as const satisfies readonly BrokerPresetId[];

export type ImportGateReasonKey =
  | "selectAtLeastOneTab"
  | "fixBlockingIssuesOne"
  | "fixBlockingIssuesMany"
  | "fixBlockingIssuesCommitOne"
  | "fixBlockingIssuesCommitMany"
  | "holdingsSelectedNoRows"
  | "holdingsSelectedNoRowsCommit"
  | "noImportableRows"
  | "noImportableRowsPickTab"
  | "reviewWarnings"
  | "confirmHoldingsSync"
  | "createAccountFirst"
  | "linkTransactionGroups"
  | "resolveAmbiguousInstruments";

export type ImportValidationErrorKey =
  | "csvEmpty"
  | "csvInvalid"
  | "csvNeedsDateColumn"
  | "csvNeedsTypeColumn"
  | "bankStatementFile"
  | "depotbestandNotTrades"
  | "robinhoodEuQuantity"
  | "robinhoodNoRows"
  | "notRobinhoodFile"
  | "jsonEmpty"
  | "invalidJson"
  | "invalidXls"
  | "unsupportedFormats"
  | "invalidXlsx";

export const IMPORT_PREP_NOTICE_KEYS = [
  "westaraReady",
  "westaraRestore",
  "brokerMapped",
  "csvMapped",
  "etoroMapped",
  "etoroMappedSkipped",
  "robinhoodMapped",
  "robinhoodMappedSkipped",
] as const;

export type ImportPrepNoticeKey = (typeof IMPORT_PREP_NOTICE_KEYS)[number];

export type ImportPrepNotice = {
  key: ImportPrepNoticeKey;
  params?: Record<string, string | number>;
};

export const IMPORT_ROW_FLAG_CODES = [
  "info_ticker_inferred",
  "info_account_assignment_required",
  "info_workbook_account",
  "suspicious_zero_qty",
  "suspicious_amount_mismatch",
  "suspicious_fee_exceeds_amount",
  "suspicious_tax_exceeds_amount",
  "suspicious_future_date",
  "suspicious_future_payment_date",
  "info_fx_default",
  "info_stock_split",
  "info_stock_split_ratio",
  "suspicious_negative_qty",
  "suspicious_market_value_mismatch",
  "suspicious_cost_basis_mismatch",
  "info_derived_value",
  "suspicious_close_before_open",
  "suspicious_realized_pnl_mismatch",
  "suspicious_holding_days_mismatch",
  "suspicious_withholding_exceeds_gross",
  "duplicate_workbook",
  "duplicate_existing",
  "duplicate_manual",
  "suspicious_aum_holdings_drift",
] as const;

export type ImportRowFlagCode = (typeof IMPORT_ROW_FLAG_CODES)[number];

const IMPORT_ROW_FLAG_CODE_SET = new Set<string>(IMPORT_ROW_FLAG_CODES);

export function isImportRowFlagCode(code: string): code is ImportRowFlagCode {
  return IMPORT_ROW_FLAG_CODE_SET.has(code);
}

export type ImportCopyTranslator = (
  key: string,
  values?: Record<string, string | number>,
) => string;

export function importStepLabelKey(step: ImportWizardStep): string {
  return `steps.${step}`;
}

export function importModeLabelKey(mode: ImportWizardMode): string {
  return `modes.${mode}.label`;
}

export function importModeDescriptionKey(mode: ImportWizardMode): string {
  return `modes.${mode}.description`;
}

export function importScopeLabelKey(scope: ImportWizardScope): string {
  return `scopes.${scope}.label`;
}

export function importScopeDescriptionKey(scope: ImportWizardScope): string {
  return `scopes.${scope}.description`;
}

export function importSheetLabelKey(sheet: ImportSheetKey): string {
  return `sheets.${sheet}`;
}

export function importSheetShortLabelKey(sheet: ImportSheetKey): string {
  return `sheetsShort.${sheet}`;
}

export function importBrokerLabelKey(broker: BrokerPresetId): string {
  return `brokers.${broker}.label`;
}

export function importBrokerShortLabelKey(broker: BrokerPresetId): string {
  return `brokers.${broker}.shortLabel`;
}

export function importBrokerHintKey(broker: BrokerPresetId): string {
  return `brokers.${broker}.hint`;
}

export function importBrokerStepLabelKey(
  broker: BrokerPresetId,
  index: number,
): string {
  return `brokers.${broker}.steps.${index}.label`;
}

export function importBrokerStepDetailKey(
  broker: BrokerPresetId,
  index: number,
): string {
  return `brokers.${broker}.steps.${index}.detail`;
}

export function importGateReasonKey(key: ImportGateReasonKey): string {
  return `gates.${key}`;
}

export function importValidationErrorKey(
  key: ImportValidationErrorKey,
): string {
  return `validation.${key}`;
}

export function importPrepNoticeKey(key: ImportPrepNoticeKey): string {
  return `prep.${key}`;
}

export function importRowFlagKey(code: ImportRowFlagCode): string {
  return `rowFlags.${code}`;
}

export function importTransactionTypeKey(type: string): string {
  return `transactionTypes.${type}`;
}
