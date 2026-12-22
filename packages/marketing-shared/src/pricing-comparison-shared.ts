/** Plan comparison matrix for marketing plans page — pure + entitlements catalog. */

import {
  isUnlimitedQuota,
  type PlanId,
} from "@captain/entitlements-shared/catalog-shared";
import { getPlanDefinition } from "@captain/entitlements-shared/plans-shared";

import type { MarketingLocale } from "./locale-shared";

export const MARKETING_SAAS_PLAN_IDS = [
  "saas_free",
  "saas_pro",
  "saas_family",
] as const;

export type MarketingSaasPlanId = (typeof MARKETING_SAAS_PLAN_IDS)[number];

/**
 * Decision-only comparison order (paid wedge first, then scale).
 * Budget, export, and year-end reports are Yes on every tarif — they live on
 * the Free card, not as chooser rows. Exception: `two_factor` stays a row so
 * the comparison states plainly that 2FA (authenticator app) is on every
 * tarif (opened to Free and Solo on 2026-10-01).
 */
export const PRICING_COMPARISON_ROW_IDS = [
  "bank_open_banking",
  "budget_intelligence",
  "max_ai_messages_month",
  // Investment caps (canon v1.4.1: Free 25, Solo 150, Family unlimited).
  "max_symbols",
  "max_household_members",
  "household_invites",
  "two_factor",
] as const;

export type PricingComparisonRowId =
  (typeof PRICING_COMPARISON_ROW_IDS)[number];

/**
 * Rows whose paid cells read "Coming" instead of ✓.
 * Bank connection is a limited cell, not this list and not a check.
 */
export const PRICING_COMPARISON_COMING_ROW_IDS: readonly PricingComparisonRowId[] =
  [];

/**
 * Paid cells that are on, but only in a limited way. Free stays the dash.
 * Copy is the /plans comparison row (label + cell), not a check and not Coming.
 */
export const PRICING_COMPARISON_LIMITED_ROW_IDS: readonly PricingComparisonRowId[] =
  ["bank_open_banking"];

/** Exact /plans Open Banking row. Free is the existing dash cell. */
export const PRICING_COMPARISON_OPEN_BANKING_ROW: Record<
  MarketingLocale,
  { label: string; limited: string }
> = {
  da: {
    label: "Bankforbindelse (kun læseadgang)",
    limited: "Begrænset tilgængelighed",
  },
  de: {
    label: "Bankabruf (nur lesend)",
    limited: "eingeschränkt verfügbar",
  },
  el: {
    label: "Σύνδεση τράπεζας (μόνο για ανάγνωση)",
    limited: "περιορισμένη διαθεσιμότητα",
  },
  en: {
    label: "Bank connection (read-only)",
    limited: "Limited availability",
  },
  es: {
    label: "Conexión bancaria (solo lectura)",
    limited: "disponibilidad limitada",
  },
  fr: {
    label: "Connexion bancaire (lecture seule)",
    limited: "disponibilité limitée",
  },
  it: {
    label: "Collegamento bancario (sola lettura)",
    limited: "disponibilità limitata",
  },
  nl: {
    label: "Bankkoppeling (alleen-lezen)",
    limited: "Beperkt beschikbaar",
  },
  pl: {
    label: "Połączenie z bankiem (tylko do odczytu)",
    limited: "ograniczona dostępność",
  },
  pt: {
    label: "Ligação ao banco (só de leitura)",
    limited: "disponibilidade limitada",
  },
  ru: {
    label: "Подключение к банку (только чтение)",
    limited: "Ограниченная доступность",
  },
};

/** Marketing /plans comparison cells (SPEC_MULTI_v1 pricing.note tails). In-app snippets stay on the older limited strings above. */
export const PHASE2_PLANS_BANK_LIMITED: Record<MarketingLocale, string> = {
  da: "endnu ikke generelt tilgængelig",
  de: "noch nicht allgemein verfügbar",
  el: "δεν είναι ακόμη γενικά διαθέσιμη",
  en: "not yet generally available",
  es: "aún no disponible de forma general",
  fr: "pas encore disponible de manière générale",
  it: "non ancora disponibile in generale",
  nl: "nog niet algemeen beschikbaar",
  pl: "jeszcze nie jest ogólnie dostępne",
  pt: "ainda não disponível de forma geral",
  ru: "пока не общедоступно",
};

const PRICING_COMPARISON_LIMITED_CELL_TEXT = new Set([
  ...Object.values(PRICING_COMPARISON_OPEN_BANKING_ROW).map(
    (row) => row.limited,
  ),
  ...Object.values(PHASE2_PLANS_BANK_LIMITED),
]);

export function isPricingComparisonLimitedCellText(value: string): boolean {
  return PRICING_COMPARISON_LIMITED_CELL_TEXT.has(value);
}

export function isPricingComparisonComingRow(
  rowId: PricingComparisonRowId,
): boolean {
  return PRICING_COMPARISON_COMING_ROW_IDS.includes(rowId);
}

export function isPricingComparisonLimitedRow(
  rowId: PricingComparisonRowId,
): boolean {
  return PRICING_COMPARISON_LIMITED_ROW_IDS.includes(rowId);
}

export type PricingComparisonCell =
  | { kind: "quota"; value: number }
  | { kind: "feature"; enabled: boolean };

export function isMarketingSaasPlanId(
  planId: PlanId,
): planId is MarketingSaasPlanId {
  return (MARKETING_SAAS_PLAN_IDS as readonly PlanId[]).includes(planId);
}

export function getPricingComparisonCell(
  planId: MarketingSaasPlanId,
  rowId: PricingComparisonRowId,
): PricingComparisonCell {
  const plan = getPlanDefinition(planId);

  switch (rowId) {
    case "max_household_members":
      return { kind: "quota", value: plan.quotas.max_household_members };
    case "max_ai_messages_month":
      return { kind: "quota", value: plan.quotas.max_ai_messages_month };
    case "max_symbols":
      return { kind: "quota", value: plan.quotas.max_symbols };
    case "household_invites":
      return {
        kind: "feature",
        enabled: plan.features.household_invites,
      };
    case "budget_intelligence":
      return {
        kind: "feature",
        enabled: plan.features.budget_intelligence,
      };
    case "bank_open_banking":
      return {
        kind: "feature",
        enabled: plan.features.bank_open_banking,
      };
    case "two_factor":
      return {
        kind: "feature",
        enabled: plan.features.two_factor,
      };
    default: {
      const _exhaustive: never = rowId;
      return _exhaustive;
    }
  }
}

/** Canonical paid-wedge order; unknown ids keep input order at the end. */
export function sortPricingComparisonRowIds(
  rowIds: readonly PricingComparisonRowId[] = PRICING_COMPARISON_ROW_IDS,
): PricingComparisonRowId[] {
  const requested = new Set(rowIds);
  const canonical = PRICING_COMPARISON_ROW_IDS.filter((id) =>
    requested.has(id),
  );
  const extra = rowIds.filter((id) => !PRICING_COMPARISON_ROW_IDS.includes(id));
  return [...canonical, ...extra];
}

export type PricingComparisonFormatLabels = {
  unlimited: string;
  solo: string;
  members: (count: number) => string;
  /** e.g. "200 / month" for AI request quotas. */
  aiMessages: (count: number) => string;
  included: string;
  notIncluded: string;
  /** Label for enabled cells on coming rows. */
  coming?: string;
  /** Visible text for the limited cell (not a check, not Coming). */
  limited?: string;
};

export function formatPricingComparisonCell(
  rowId: PricingComparisonRowId,
  cell: PricingComparisonCell,
  labels: PricingComparisonFormatLabels,
): string {
  if (cell.kind === "quota") {
    if (isUnlimitedQuota(cell.value)) return labels.unlimited;
    if (rowId === "max_ai_messages_month") {
      if (cell.value === 0) return labels.notIncluded;
      return labels.aiMessages(cell.value);
    }
    if (rowId === "max_symbols") return String(cell.value);
    if (rowId === "max_household_members" && cell.value === 1) {
      return labels.solo;
    }
    return labels.members(cell.value);
  }

  if (cell.enabled && isPricingComparisonLimitedRow(rowId)) {
    return labels.limited ?? "Limited availability";
  }
  if (cell.enabled && isPricingComparisonComingRow(rowId)) {
    return labels.coming ?? "Coming";
  }
  return cell.enabled ? labels.included : labels.notIncluded;
}

/** Visual for matrix cells — quotas stay text; features are ✓ / — / Coming / limited. */
export type PricingComparisonCellVisual =
  | "quota"
  | "included"
  | "excluded"
  | "coming"
  | "limited";

export function pricingComparisonCellVisual(
  rowId: PricingComparisonRowId,
  cell: PricingComparisonCell,
): PricingComparisonCellVisual {
  if (cell.kind === "quota") {
    if (rowId === "max_ai_messages_month" && cell.value === 0) {
      return "excluded";
    }
    return "quota";
  }
  if (cell.enabled && isPricingComparisonLimitedRow(rowId)) return "limited";
  if (cell.enabled && isPricingComparisonComingRow(rowId)) return "coming";
  return cell.enabled ? "included" : "excluded";
}
