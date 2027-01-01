import {
  formatNumberForGermanInput,
  parseGermanPriceInput,
} from "@/lib/captain/core/number-input-shared";
import {
  previousMonthEndIso,
  type StatementCadence,
  type StatementLine,
  statementTodayIso,
} from "@/lib/captain/statements/statement-shared";

export type StatementSheetTab = "reports" | "details";
export type StatementReportMode = "browse" | "new";

export type ReportEditorState =
  | { kind: "closed" }
  | { kind: "new" }
  | { kind: "edit"; asOf: string };

export type StatementSheetTarget =
  | { mode: "create"; accountId?: string; defaultName?: string }
  | {
      mode: "line";
      line: StatementLine;
      initialTab?: StatementSheetTab;
      initialReportMode?: StatementReportMode;
    };

export function cadenceTranslationKey(cadence: StatementCadence) {
  switch (cadence) {
    case "monthly":
      return "statement.cadenceMonthly" as const;
    case "quarterly":
      return "statement.cadenceQuarterly" as const;
    case "yearly":
      return "statement.cadenceYearly" as const;
    case "none":
      return "statement.cadenceNone" as const;
  }
}

/**
 * A stored or computed amount as field text, to the cent. A raw product such
 * as `12.345` would be read back as thousands.
 */
export function statementMoneyText(value: number | null | undefined): string {
  return formatNumberForGermanInput(value, {
    minFractionDigits: 2,
    maxFractionDigits: 2,
    grouping: false,
  });
}

/** Price per unit: up to six decimals, `1,095` is not 1095. Same as Kurs. */
export const STATEMENT_NAV_FORMAT = {
  minFractionDigits: 0,
  maxFractionDigits: 6,
  trimTrailingZeros: true,
  parseValue: parseGermanPriceInput,
} as const;

/** Pick a fresh default report date that avoids colliding with the latest mark. */
export function defaultNextReportDate(
  latestAsOf: string | null | undefined,
): string {
  const today = statementTodayIso();
  const prevEnd = previousMonthEndIso(today);
  if (!latestAsOf || prevEnd > latestAsOf) return prevEnd;
  return today;
}

export type StatementSheetFieldIds = {
  name: string;
  depot: string;
  newDepot: string;
  manager: string;
  value: string;
  asOf: string;
  kennung: string;
  shares: string;
  nav: string;
  cost: string;
  cadence: string;
  notes: string;
};

export function statementSheetFieldIds(
  fieldPrefix: string,
): StatementSheetFieldIds {
  return {
    name: `${fieldPrefix}-name`,
    depot: `${fieldPrefix}-depot`,
    newDepot: `${fieldPrefix}-new-depot`,
    manager: `${fieldPrefix}-manager`,
    value: `${fieldPrefix}-value`,
    asOf: `${fieldPrefix}-as-of`,
    kennung: `${fieldPrefix}-kennung`,
    shares: `${fieldPrefix}-shares`,
    nav: `${fieldPrefix}-nav`,
    cost: `${fieldPrefix}-cost`,
    cadence: `${fieldPrefix}-cadence`,
    notes: `${fieldPrefix}-notes`,
  };
}

/** Form values and setters shared by the create form and the Details tab. */
export type StatementFormFields = {
  ids: StatementSheetFieldIds;
  valueCurrency: string;
  isStrategy: boolean;
  showMix: boolean;
  name: string;
  setName: (value: string) => void;
  manager: string;
  setManager: (value: string) => void;
  kennung: string;
  setKennung: (value: string) => void;
  cost: string;
  setCost: (value: string) => void;
  setCostTouched: (value: boolean) => void;
  cadence: StatementCadence;
  setCadence: (value: StatementCadence) => void;
  notes: string;
  setNotes: (value: string) => void;
  equity: string;
  setEquity: (value: string) => void;
  bond: string;
  setBond: (value: string) => void;
  other: string;
  setOther: (value: string) => void;
  shares: string;
  setShares: (value: string) => void;
  setSharesTouched: (value: boolean) => void;
  nav: string;
  setNav: (value: string) => void;
  setNavTouched: (value: boolean) => void;
};
