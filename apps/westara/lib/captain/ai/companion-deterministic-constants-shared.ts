/** Thresholds for Phase-1 companion facts and nudges (no LLM). */

export const EXPENSE_90D_FACTS_MAX = 3;

/** Category mover: minimum increase vs previous 90 days (base currency). */
export const CATEGORY_MOVER_MIN_DELTA = 50;
/** Category mover: previous window must have at least this spend. */
export const CATEGORY_MOVER_MIN_PREVIOUS = 25;

/** Uncategorized inbox lines before the backlog nudge. */
export const UNCATEGORIZED_BACKLOG_MIN_COUNT = 8;

/** Newest booking older than this triggers stale-data nudge. */
export const STALE_BOOKING_MAX_AGE_DAYS = 21;

/** Month pace: spent share must exceed elapsed month share by at least this. */
export const BUDGET_PACE_LEAD_SHARE = 0.12;
/** Month pace: ignore nudges until at least this share of the month has elapsed. */
export const BUDGET_PACE_MIN_ELAPSED_SHARE = 0.2;
/** Month pace: ignore tiny plans. */
export const BUDGET_PACE_MIN_PLANNED = 100;
/** Month pace: need some real spend before nudging. */
export const BUDGET_PACE_MIN_ACTUAL = 50;

/** New recurring: minimum total spend this quarter before surfacing. */
export const NEW_RECURRING_MIN_QUARTER_EUROS = 50;
