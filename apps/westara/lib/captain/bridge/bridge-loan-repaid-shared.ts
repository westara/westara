/**
 * Übersicht Finanzierung card (2026-12-20): how much of the
 * household's loans is repaid. Only loans with a typed Darlehensbetrag and a
 * known Restschuld count; without one the card hides (no sample numbers).
 */

export type BridgeLoanRepaidRow = {
  id?: string;
  accountType: string;
  isActive?: boolean;
  /** True only when Konten shows a known Restschuld on `totalValue`. */
  loanBalanceKnown?: boolean;
  /** Signed Restschuld in portfolio base (negative on a loan). */
  totalValue: number;
  /** Darlehensbetrag in portfolio base; null when unset or no FX rate. */
  originalPrincipalBase?: number | null;
  /** Darlehensbetrag as typed (native); null when unset. */
  originalPrincipal?: number | null;
  /** On a Sachwert: the loan that financed it. */
  linkedLoanAccountId?: string | null;
  /** On a Sachwert: Your value in portfolio base; null when unset or no FX rate. */
  yourValueBase?: number | null;
};

/** Sachwert types that are real estate (a building or land). */
const REAL_ESTATE_TYPES = new Set(["home", "property"]);

export type BridgeLoanRepaid = {
  /** Repaid share in percent points (0–100). */
  repaidPct: number;
  /** Restschuld across the counted loans (unsigned, base). */
  remaining: number;
  /** Darlehensbetrag across the counted loans (base). */
  original: number;
  loanCount: number;
  /**
   * Real estate financed by the counted loans, minus what is still owed on
   * those loans („Immobilie abzüglich Restschuld“). Null when no counted
   * loan is linked to a property with a value.
   */
  propertyEquity: { value: number; propertyCount: number } | null;
};

/** Null when no active loan has both a Darlehensbetrag and a known Restschuld. */
export function bridgeLoanRepaid(
  rows: readonly BridgeLoanRepaidRow[],
): BridgeLoanRepaid | null {
  let remaining = 0;
  let original = 0;
  let loanCount = 0;
  /** Restschuld of each counted loan, by id, for the property line. */
  const countedRemaining = new Map<string, number>();
  for (const row of rows) {
    if (row.accountType !== "loan") continue;
    if (row.isActive === false) continue;
    if (row.loanBalanceKnown !== true) continue;
    const amount = row.originalPrincipalBase;
    if (amount == null || !Number.isFinite(amount) || amount <= 0) continue;
    if (!Number.isFinite(row.totalValue)) continue;
    remaining += Math.abs(row.totalValue);
    original += amount;
    loanCount += 1;
    if (row.id) countedRemaining.set(row.id, Math.abs(row.totalValue));
  }
  if (loanCount === 0 || original <= 0) return null;
  const share = 1 - remaining / original;
  return {
    repaidPct: Math.min(Math.max(share, 0), 1) * 100,
    remaining,
    original,
    loanCount,
    propertyEquity: bridgePropertyEquity(rows, countedRemaining),
  };
}

function bridgePropertyEquity(
  rows: readonly BridgeLoanRepaidRow[],
  countedRemaining: ReadonlyMap<string, number>,
): BridgeLoanRepaid["propertyEquity"] {
  let value = 0;
  let debt = 0;
  let propertyCount = 0;
  const loansUsed = new Set<string>();
  for (const row of rows) {
    if (!REAL_ESTATE_TYPES.has(row.accountType)) continue;
    if (row.isActive === false) continue;
    const loanId = row.linkedLoanAccountId;
    if (!loanId || loansUsed.has(loanId)) continue;
    const loanRemaining = countedRemaining.get(loanId);
    if (loanRemaining == null) continue;
    const worth = row.yourValueBase;
    if (worth == null || !Number.isFinite(worth)) continue;
    value += worth;
    debt += loanRemaining;
    propertyCount += 1;
    loansUsed.add(loanId);
  }
  if (propertyCount === 0) return null;
  return { value: value - debt, propertyCount };
}

/**
 * Split a „{pct} getilgt“ template around the figure, so the percent can be
 * drawn as a figure and the words stay where the locale puts them.
 */
export function splitPctTemplate(template: string): {
  before: string;
  after: string;
} {
  const at = template.indexOf("{pct}");
  if (at < 0) return { before: "", after: ` ${template.trim()}` };
  return {
    before: template.slice(0, at),
    after: template.slice(at + "{pct}".length),
  };
}

export type BridgeLoanPrincipalMissing = {
  /** The first such loan; the prompt opens it on Konten. */
  accountId: string;
  /** Active loans with a known Restschuld but no Darlehensbetrag. */
  count: number;
};

/**
 * Loans the Finanzierung card cannot count yet: active, Restschuld known,
 * no Darlehensbetrag typed (2026-12-22). A typed amount without an FX rate
 * is not missing, so it is not asked for again.
 */
export function bridgeLoanPrincipalMissing(
  rows: readonly BridgeLoanRepaidRow[],
): BridgeLoanPrincipalMissing | null {
  let first: string | null = null;
  let count = 0;
  for (const row of rows) {
    if (row.accountType !== "loan") continue;
    if (row.isActive === false) continue;
    if (row.loanBalanceKnown !== true) continue;
    if (!row.id) continue;
    const typed =
      row.originalPrincipal !== undefined
        ? row.originalPrincipal
        : row.originalPrincipalBase;
    if (typed != null && Number.isFinite(typed) && typed > 0) continue;
    first ??= row.id;
    count += 1;
  }
  return first ? { accountId: first, count } : null;
}

/** Konten, loans only, with that loan's overview open. */
export function bridgeLoanPrincipalHref(accountId: string): string {
  const query = new URLSearchParams({ slice: "loan", account: accountId });
  return `/accounts?${query.toString()}`;
}
