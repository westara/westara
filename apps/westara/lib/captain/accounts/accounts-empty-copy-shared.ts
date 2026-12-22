/** Focus-aware Accounts empty / create-sheet copy keys. */

import {
  type BankAisEmptyBankOffer,
  bankAisEmptyBankOffer,
} from "@/lib/captain/bank-ais/bank-ais-chrome-shared";
import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";

export type AccountsFocusCopyVariant = "unified" | "household" | "portfolio";

/** Map captain focus → copy variant for empty state and create sheet. */
export function accountsFocusCopyVariant(
  focus: CaptainFocus,
): AccountsFocusCopyVariant {
  if (focus === "household") return "household";
  if (focus === "portfolio") return "portfolio";
  return "unified";
}

/**
 * Resolve empty-state description by focus.
 * `description` is the unified default; household/portfolio override when set.
 */
export function resolveAccountsEmptyDescription(
  copy: {
    description: string;
    descriptionHousehold?: string;
    descriptionPortfolio?: string;
  },
  focus: CaptainFocus,
): string {
  const variant = accountsFocusCopyVariant(focus);
  if (variant === "household" && copy.descriptionHousehold) {
    return copy.descriptionHousehold;
  }
  if (variant === "portfolio" && copy.descriptionPortfolio) {
    return copy.descriptionPortfolio;
  }
  return copy.description;
}

/**
 * Empty registry CTAs. Pass the known platform + entitlement flags — never
 * default to "not configured" and fetch, or Manuelles Konto hinzufügen paints
 * gold then flips to outline after /api/bank-ais/status.
 * Solo trial / Solo / Family always get a bank path (live Connect, upgrade,
 * or unavailable). Free + AIS off omits it.
 */
export function accountsEmptyCtaLayout(
  openBankingConfigured: boolean,
  openBankingEntitled: boolean,
): {
  bankOffer: BankAisEmptyBankOffer;
  showBankConnect: boolean;
  /**
   * Live sync is off: offer the file import the note promises, not a
   * „Bank verbinden“ that cannot connect (2026-12-22).
   */
  showStatementImport: boolean;
  manualVariant: "gold" | "outline";
} {
  const bankOffer = bankAisEmptyBankOffer({
    configured: openBankingConfigured,
    entitled: openBankingEntitled,
  });
  const showBankConnect = bankOffer === "connect";
  return {
    bankOffer,
    showBankConnect,
    showStatementImport: bankOffer === "unavailable",
    manualVariant: showBankConnect ? "outline" : "gold",
  };
}

/** Resolve create-sheet description by focus. */
export function resolveAccountsCreateDescription(
  copy: {
    descriptionCreate: string;
    descriptionCreateHousehold?: string;
    descriptionCreatePortfolio?: string;
  },
  focus: CaptainFocus,
): string {
  const variant = accountsFocusCopyVariant(focus);
  if (variant === "household" && copy.descriptionCreateHousehold) {
    return copy.descriptionCreateHousehold;
  }
  if (variant === "portfolio" && copy.descriptionCreatePortfolio) {
    return copy.descriptionCreatePortfolio;
  }
  return copy.descriptionCreate;
}
