import {
  isPhysicalPreciousMetalForm,
  isPreciousMetal,
  type PhysicalPreciousMetalForm,
  type PreciousMetal,
} from "@/lib/captain/bridge/precious-metal-class-shared";
import {
  illiquidModuleAllowsContribution,
  normalizeIlliquidEnabled,
} from "@/lib/captain/core/illiquid-preference-shared";

export const ILLIQUID_ACCOUNT_TYPES = [
  "home",
  "property",
  "vehicle",
  "valuable",
] as const;

/** Undeveloped land is still stored as `home`. Absent means a building. */
export const LAND_SITE_KIND = "land" as const;

export const LAND_USES = [
  "arable",
  "grass",
  "forest",
  "building_plot",
  "other",
] as const;

export type LandUse = (typeof LAND_USES)[number];

export type LandAreaUnit = "m2" | "ha";

/**
 * Art, jewelry, and machinery. Still stored as `valuable`.
 * Absent means the precious-metal row. Never account type `other`.
 */
export const MISC_ITEM_KIND = "misc" as const;

export const MISC_KINDS = ["art", "jewelry", "machinery", "other"] as const;

export type MiscKind = (typeof MISC_KINDS)[number];

const LAND_USE_SET = new Set<string>(LAND_USES);
const MISC_KIND_SET = new Set<string>(MISC_KINDS);
const LAND_M2_PER_HA = 10_000;
const LAND_AREA_M2_MAX = 1_000_000_000;

export type IlliquidAccountType = (typeof ILLIQUID_ACCOUNT_TYPES)[number];

const ILLIQUID_SET = new Set<string>(ILLIQUID_ACCOUNT_TYPES);

export function isIlliquidAccountType(
  accountType: string | null | undefined,
): boolean {
  return ILLIQUID_SET.has(accountType ?? "");
}

/**
 * Add/Edit picker — `property` is the same UI type as `home` (real estate).
 * Stored `property` rows still match {@link isIlliquidAccountType}.
 */
export function isIlliquidPickerAccountType(
  accountType: string | null | undefined,
): boolean {
  return isIlliquidAccountType(accountType) && accountType !== "property";
}

/** Form select value — existing `property` rows edit as real estate (`home`). */
export function illiquidFormAccountType<T extends string>(
  accountType: T,
): T | "home" {
  return accountType === "property" ? "home" : accountType;
}

/** I4: all illiquid types off by default. Insert of illiquid only. */
export function illiquidIncludeInTotalDefault(
  _accountType: string | null | undefined,
): boolean {
  return false;
}

/**
 * Sachwert create is born as home before a row is chosen. The first pick
 * takes that type's include default. A later change keeps the toggle (I4).
 */
export function illiquidIncludeForTypePick(input: {
  firstPick: boolean;
  fromType: string | null | undefined;
  toType: string | null | undefined;
  current: boolean;
}): boolean {
  if (input.firstPick) return illiquidIncludeInTotalDefault(input.toType);
  return nextIlliquidIncludeInTotal(input);
}

/**
 * First visible Sachwert pick. Land is stored as home, so the include
 * default cannot follow account type alone. A later change keeps the toggle.
 */
export function illiquidIncludeForFormPick(input: {
  firstPick: boolean;
  toPick: string | null | undefined;
  current: boolean;
}): boolean {
  if (!input.firstPick) return input.current;
  return false;
}

/**
 * Create stamps the value date to the local day the row is added.
 * A stored date, including on edit, is left as it is.
 */
export function illiquidCreateValueAsOf(input: {
  accountType: string | null | undefined;
  current: string;
  today: string;
}): string {
  if (!isIlliquidAccountType(input.accountType)) return input.current;
  if (input.current.trim()) return input.current;
  return input.today;
}

/** Currency row only when the book or the value is not EUR. */
export function illiquidCurrencyFieldVisible(
  baseCode: string,
  nativeCurrency: string,
): boolean {
  const base = baseCode.trim().toUpperCase() || "EUR";
  const native = nativeCurrency.trim().toUpperCase() || base;
  return base !== "EUR" || native !== "EUR";
}

/**
 * I4 — defaults apply when entering the four types. Changing among the four
 * keeps the current toggle (create form and edit).
 */
export function nextIlliquidIncludeInTotal(input: {
  fromType: string | null | undefined;
  toType: string | null | undefined;
  current: boolean;
}): boolean {
  if (!isIlliquidAccountType(input.toType)) return input.current;
  if (isIlliquidAccountType(input.fromType)) return input.current;
  return illiquidIncludeInTotalDefault(input.toType);
}

export function illiquidWriteBlocked(
  illiquidEnabled: boolean,
  accountType: string | null | undefined,
): boolean {
  return (
    isIlliquidAccountType(accountType) &&
    !illiquidModuleAllowsContribution(illiquidEnabled)
  );
}

/** Effective illiquid type touched by an account PATCH (stored or next). */
export function illiquidTypeForAccountPatch(input: {
  storedAccountType: string | null | undefined;
  patchAccountType?: string | null | undefined;
}): string | null {
  if (isIlliquidAccountType(input.patchAccountType)) {
    return input.patchAccountType ?? null;
  }
  if (isIlliquidAccountType(input.storedAccountType)) {
    return input.storedAccountType ?? null;
  }
  return null;
}

/**
 * Loan row: stored `loan`, or leftover `other` that is not a membership remote.
 * Membership is never a loan. Empty / manual `other` still counts until backfill.
 */
export function isLoanEligibleOther(input: {
  accountType: string | null | undefined;
  remoteKind?: string | null;
}): boolean {
  if (input.accountType === "membership") return false;
  if (input.accountType === "loan") return true;
  if (input.accountType !== "other") return false;
  const kind = input.remoteKind?.trim().toLowerCase() ?? "";
  if (kind === "membership") return false;
  if (kind === "loan") return true;
  return kind.length === 0;
}

/**
 * Restschuld may be stored only on `loan`. Leftover `other` is not eligible:
 * the loan check rejects it, so the domain rejects before INSERT/UPDATE.
 */
export function remainingPrincipalWriteAllowed(input: {
  accountType: string | null | undefined;
  remoteKind?: string | null;
}): boolean {
  return input.accountType === "loan";
}

export type AccountTypeColumnClears = {
  remainingPrincipal?: null;
  remainingPrincipalAsOf?: null;
  originalPrincipal?: null;
  yourValue?: null;
  valueAsOf?: null;
  purchaseAmount?: null;
  purchaseDate?: null;
  linkedLoanAccountId?: null;
  illiquidMeta?: null;
  includeInTotal?: boolean;
};

/**
 * Columns that must be nulled (or re-defaulted) when account_type changes so
 * CHECKs cannot 500. Restschuld stays only on `loan`, including a change
 * from `loan` to leftover `other`. Linked loan columns belong to the four
 * illiquid types.
 */
export function accountTypeColumnClears(input: {
  fromType: string;
  toType: string;
}): AccountTypeColumnClears {
  const out: AccountTypeColumnClears = {};
  const fromHoldsPrincipal =
    input.fromType === "loan" || input.fromType === "other";
  if (fromHoldsPrincipal && input.toType !== "loan") {
    out.remainingPrincipal = null;
    out.remainingPrincipalAsOf = null;
    out.originalPrincipal = null;
  }
  if (
    isIlliquidAccountType(input.fromType) &&
    !isIlliquidAccountType(input.toType)
  ) {
    out.yourValue = null;
    out.valueAsOf = null;
    out.purchaseAmount = null;
    out.purchaseDate = null;
    out.linkedLoanAccountId = null;
    out.illiquidMeta = null;
    out.includeInTotal = false;
  }
  if (
    isIlliquidAccountType(input.toType) &&
    !isIlliquidAccountType(input.fromType)
  ) {
    out.includeInTotal = illiquidIncludeInTotalDefault(input.toType);
  }
  return out;
}

/** List Wert for illiquid: your value when set, else null (UI em dash). Never Istwerte. */
export function illiquidListDisplayValue(input: {
  yourValue?: number | string | null;
}): number | null {
  const n = parseOptionalNonNegativeAmount(input.yourValue);
  return n;
}

export function parseOptionalNonNegativeAmount(
  raw: number | string | null | undefined,
): number | null {
  if (raw == null || raw === "") return null;
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

export type IlliquidPhysicalMeta = {
  livingSpaceM2?: number;
  yearBuilt?: number;
  mileageKm?: number;
  /** Precious-metal notes. They do not set your_value. */
  metal?: PreciousMetal;
  form?: PhysicalPreciousMetalForm;
  weightGrams?: number;
  /** Per-mille, 1–1000. 999 stays 999. */
  fineness?: number;
  /** Set only for undeveloped land. The row stays `home`. */
  siteKind?: typeof LAND_SITE_KIND;
  landUse?: LandUse;
  /** Square metres. A note. It does not set your_value. */
  landAreaM2?: number;
  /** Art, jewelry, or machinery. The row stays `valuable`. */
  itemKind?: typeof MISC_ITEM_KIND;
  miscKind?: MiscKind;
};

const FINENESS_MIN = 1;
const FINENESS_MAX = 1000;

const YEAR_BUILT_MIN = 1800;
const YEAR_BUILT_MAX = 2100;

export function parseOptionalYearBuilt(
  raw: number | string | null | undefined,
): number | null {
  if (raw == null || raw === "") return null;
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isInteger(n) || n < YEAR_BUILT_MIN || n > YEAR_BUILT_MAX) {
    return null;
  }
  return n;
}

function parseOptionalFineness(
  raw: number | string | null | undefined,
): number | null {
  if (raw == null || raw === "") return null;
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isInteger(n) || n < FINENESS_MIN || n > FINENESS_MAX) {
    return null;
  }
  return n;
}

function parseOptionalMetal(raw: unknown): PreciousMetal | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim().toLowerCase();
  return isPreciousMetal(value) ? value : null;
}

function parseOptionalPhysicalForm(
  raw: unknown,
): PhysicalPreciousMetalForm | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim().toLowerCase();
  if (!isPhysicalPreciousMetalForm(value)) return null;
  return value;
}

function parseOptionalLandUse(raw: unknown): LandUse | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim().toLowerCase();
  return LAND_USE_SET.has(value) ? (value as LandUse) : null;
}

function parseOptionalMiscKind(raw: unknown): MiscKind | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim().toLowerCase();
  return MISC_KIND_SET.has(value) ? (value as MiscKind) : null;
}

function parseLandAreaM2(raw: unknown): number | null {
  const n = parseOptionalNonNegativeAmount(
    raw as number | string | null | undefined,
  );
  if (n == null || n <= 0 || n > LAND_AREA_M2_MAX) return null;
  return Math.round(n);
}

export function isLandSite(
  meta: IlliquidPhysicalMeta | null | undefined,
): boolean {
  return meta?.siteKind === LAND_SITE_KIND;
}

export function isMiscItem(
  meta: IlliquidPhysicalMeta | null | undefined,
): boolean {
  return meta?.itemKind === MISC_ITEM_KIND;
}

/** Hectares when the area is at least 1 ha and lands on 0.01 ha. */
export function landAreaDisplay(m2: number): {
  amount: number;
  unit: LandAreaUnit;
} {
  const hundredths = m2 / 100;
  const haClean =
    m2 >= LAND_M2_PER_HA &&
    Math.abs(hundredths - Math.round(hundredths)) < 1e-6;
  if (haClean) {
    return {
      amount: Math.round((m2 / LAND_M2_PER_HA) * 100) / 100,
      unit: "ha",
    };
  }
  return { amount: m2, unit: "m2" };
}

export function landAreaM2FromInput(
  amount: number | null,
  unit: string | null | undefined,
): number | null {
  if (amount == null || !(amount > 0)) return null;
  const m2 = unit === "ha" ? amount * LAND_M2_PER_HA : amount;
  return parseLandAreaM2(m2);
}

export function landAreaFormFields(m2: number | null | undefined): {
  landArea: string;
  landAreaUnit: LandAreaUnit;
} {
  if (m2 == null || !(m2 > 0)) return { landArea: "", landAreaUnit: "ha" };
  const display = landAreaDisplay(m2);
  return { landArea: String(display.amount), landAreaUnit: display.unit };
}

/** Keep the typed area when the captain switches m² and ha. */
export function landAreaInputForUnit(
  amount: number | null,
  fromUnit: LandAreaUnit,
  toUnit: LandAreaUnit,
): string {
  if (amount == null || !(amount > 0)) return "";
  if (fromUnit === toUnit) return String(amount);
  const m2 = landAreaM2FromInput(amount, fromUnit);
  if (m2 == null) return "";
  if (toUnit === "ha")
    return String(Math.round((m2 / LAND_M2_PER_HA) * 100) / 100);
  return String(m2);
}

export function formatLandAreaAmount(m2: number, locale: string): string {
  const display = landAreaDisplay(m2);
  const formatted = new Intl.NumberFormat(locale, {
    maximumFractionDigits: display.unit === "ha" ? 2 : 0,
    minimumFractionDigits: 0,
  }).format(display.amount);
  return display.unit === "ha" ? `${formatted} ha` : `${formatted} m²`;
}

export function parseIlliquidPhysicalMeta(raw: unknown): IlliquidPhysicalMeta {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const source = raw as Record<string, unknown>;
  const livingSpaceM2 = parseOptionalNonNegativeAmount(
    source.livingSpaceM2 as number | string | null | undefined,
  );
  const yearBuilt = parseOptionalYearBuilt(
    source.yearBuilt as number | string | null | undefined,
  );
  const mileageKm = parseOptionalNonNegativeAmount(
    source.mileageKm as number | string | null | undefined,
  );
  const metal = parseOptionalMetal(source.metal);
  const form = parseOptionalPhysicalForm(source.form);
  const weightGrams = parseOptionalNonNegativeAmount(
    source.weightGrams as number | string | null | undefined,
  );
  const fineness = parseOptionalFineness(
    source.fineness as number | string | null | undefined,
  );
  const landUse = parseOptionalLandUse(source.landUse);
  const landAreaM2 = parseLandAreaM2(source.landAreaM2);
  const miscKind = parseOptionalMiscKind(source.miscKind);
  const siteRaw =
    typeof source.siteKind === "string"
      ? source.siteKind.trim().toLowerCase()
      : "";
  const itemRaw =
    typeof source.itemKind === "string"
      ? source.itemKind.trim().toLowerCase()
      : "";
  const out: IlliquidPhysicalMeta = {};
  if (livingSpaceM2 != null) out.livingSpaceM2 = livingSpaceM2;
  if (yearBuilt != null) out.yearBuilt = yearBuilt;
  if (mileageKm != null) out.mileageKm = mileageKm;
  if (metal) out.metal = metal;
  if (form) out.form = form;
  if (weightGrams != null) out.weightGrams = weightGrams;
  if (fineness != null) out.fineness = fineness;
  if (siteRaw === LAND_SITE_KIND) out.siteKind = LAND_SITE_KIND;
  if (landUse) out.landUse = landUse;
  if (landAreaM2 != null) out.landAreaM2 = landAreaM2;
  if (itemRaw === MISC_ITEM_KIND) out.itemKind = MISC_ITEM_KIND;
  if (miscKind) out.miscKind = miscKind;
  return out;
}

/**
 * Metal and form keys for a precious-metal list whisper.
 * Both, metal only, or form only. Nothing when unset.
 */
export function valuablePreciousMetalWhisperKeys(
  meta: IlliquidPhysicalMeta | null | undefined,
): { metal?: PreciousMetal; form?: PhysicalPreciousMetalForm } | null {
  if (!meta?.metal && !meta?.form) return null;
  const out: { metal?: PreciousMetal; form?: PhysicalPreciousMetalForm } = {};
  if (meta.metal) out.metal = meta.metal;
  if (meta.form) out.form = meta.form;
  return out;
}

/** Keep only keys that belong on this type. Empty → null (clear jsonb). */
export function illiquidPhysicalMetaForType(
  meta: IlliquidPhysicalMeta,
  accountType: string | null | undefined,
): IlliquidPhysicalMeta | null {
  const out: IlliquidPhysicalMeta = {};
  if (accountType === "home" || accountType === "property") {
    if (meta.siteKind === LAND_SITE_KIND) {
      out.siteKind = LAND_SITE_KIND;
      if (meta.landUse) out.landUse = meta.landUse;
      if (meta.landAreaM2 != null && meta.landAreaM2 > 0) {
        out.landAreaM2 = meta.landAreaM2;
      }
    } else {
      if (meta.livingSpaceM2 != null) out.livingSpaceM2 = meta.livingSpaceM2;
      if (meta.yearBuilt != null) out.yearBuilt = meta.yearBuilt;
    }
  }
  if (accountType === "vehicle" && meta.mileageKm != null) {
    out.mileageKm = meta.mileageKm;
  }
  if (accountType === "valuable") {
    if (meta.itemKind === MISC_ITEM_KIND) {
      out.itemKind = MISC_ITEM_KIND;
      if (meta.miscKind) out.miscKind = meta.miscKind;
    } else {
      if (meta.metal) out.metal = meta.metal;
      if (meta.form) out.form = meta.form;
      if (meta.weightGrams != null) out.weightGrams = meta.weightGrams;
      if (meta.fineness != null) out.fineness = meta.fineness;
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}

export { illiquidModuleAllowsContribution, normalizeIlliquidEnabled };
