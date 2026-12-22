/** Client-safe import wizard scope, broker prep, and preview copy. */

import type { ImportPreview } from "@/lib/captain/core/types";
import type { ImportWizardStep } from "@/lib/captain/import/import-preview-shared";
import type { TransactionAccountMapping } from "@/lib/captain/import/import-transaction-accounts-shared";
import type { BrokerPresetId } from "@/lib/captain/import/parsers/broker-presets-shared";
import type { CsvColumnMapping } from "@/lib/captain/import/parsers/generic-csv-mapper";
import {
  type BrokerImportPrepResult,
  prepareBrokerImportFile,
} from "@/lib/captain/import/parsers/prepare-broker-import";

/**
 * Selection policy from the URL (optional override).
 * Default product path is always content-driven (`auto`).
 */
export type ImportWizardScope = "auto" | "logbook" | "workbook";
export type ImportWizardMode = "portfolio" | "cash";

/** @deprecated Use `import.modes.*` message keys via useImportCopy(). */
export const IMPORT_WIZARD_LOGBOOK_NOTICE_KEY = "notices.logbookScope";

export function parseImportWizardScope(raw?: string | null): ImportWizardScope {
  if (raw === "workbook") return "workbook";
  if (raw === "logbook") return "logbook";
  return "auto";
}

/** Portfolio import deep link (content-driven by default). */
export function importWizardHref(scope: ImportWizardScope = "auto"): string {
  if (scope === "auto") return "/import";
  return `/import?scope=${scope}`;
}

export type ImportUploadPrepResult = BrokerImportPrepResult;

export async function prepareImportUploadFile(
  source: File,
  options?: {
    broker?: BrokerPresetId;
    columnMapping?: CsvColumnMapping;
    cashMode?: boolean;
  },
): Promise<ImportUploadPrepResult> {
  return prepareBrokerImportFile(source, options?.broker ?? "auto", {
    columnMapping: options?.columnMapping,
    cashMode: options?.cashMode,
  });
}

export function parseImportWizardMode(raw?: string | null): ImportWizardMode {
  return raw === "cash" ? "cash" : "portfolio";
}

/**
 * Build `/import` href. Scope is only written when forced (debug / e2e).
 * Mode is only written when cash (household path).
 */
export function importWizardHrefWithMode(
  mode: ImportWizardMode = "portfolio",
  scope: ImportWizardScope = "auto",
): string {
  const params = new URLSearchParams();
  if (mode === "cash") params.set("mode", "cash");
  if (scope !== "auto") params.set("scope", scope);
  const query = params.toString();
  return query ? `/import?${query}` : "/import";
}

export function summarizeLogbookImportPreview(
  preview: ImportPreview,
  accountMapping: TransactionAccountMapping,
) {
  const total = preview.transactions;
  const duplicates =
    (preview.transactionDuplicates?.workbook ?? 0) +
    (preview.transactionDuplicates?.existing ?? 0);
  const manual = preview.transactionDuplicates?.manual ?? 0;
  const importable =
    preview.transactionDuplicates?.importable ?? preview.transactions;
  const mappedAccounts = Object.keys(accountMapping).length;

  return { total, importable, duplicates, manual, mappedAccounts };
}

export type ImportWizardStepAction =
  | { type: "reset" }
  | { type: "go"; step: ImportWizardStep }
  | { type: "preview_ready" }
  | { type: "start_import" }
  | { type: "import_done" };

export function importWizardStepReducer(
  step: ImportWizardStep,
  action: ImportWizardStepAction,
): ImportWizardStep {
  switch (action.type) {
    case "reset":
      return "choose";
    case "go":
      return action.step;
    case "preview_ready":
      return step === "choose" || step === "inspect" ? "inspect" : step;
    case "start_import":
      return "importing";
    case "import_done":
      return "complete";
    default: {
      const _exhaustive: never = action;
      return _exhaustive;
    }
  }
}

export function canAdvanceImportWizard(
  step: ImportWizardStep,
  hasPreview: boolean,
): boolean {
  if (step === "choose") return hasPreview;
  if (step === "inspect") return hasPreview;
  if (step === "confirm") return hasPreview;
  return false;
}
