export type LedgerPositionEvent = {
  /** Transaction id when replaying persisted logbook events. */
  id?: string;
  transactionType: string;
  quantity: number;
  /**
   * Trade price in instrument / trade currency (may differ from portfolio base).
   * Never use raw for portfolio-base cost without FX conversion.
   */
  price: number | null;
  /** Amount in portfolio base currency at transaction date. */
  amountEur: number;
  /** Fee in trade / native currency when known. */
  fee?: number;
  /** ISO currency of the trade price and fee. Absent on older callers. */
  currency?: string | null;
  /**
   * Fee in portfolio base (prefer for base P&L / cost).
   * Null = known-missing base (do not invent from native FX units).
   */
  feeBase?: number | null;
  /** Tax in trade / native currency when known. */
  tax?: number;
  /**
   * Tax in portfolio base (prefer for base P&L).
   * Null = known-missing base (do not invent from native FX units).
   */
  taxBase?: number | null;
  transactionDate: string;
  createdAt?: string | Date | null;
  notes?: string | null;
  /** Broker / chain import key when present (watch-only outs do not realize). */
  externalRef?: string | null;
};
