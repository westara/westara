/**
 * Actuals empty-first composition.
 *
 * A period with no bookings is a decision surface (import / log / connect),
 * not a workbench of zero KPIs, flow chips, and coaching cards.
 */

export function isActualsPeriodEmpty(args: {
  transactionCount: number;
  categoryFilter?: string | null;
  accountFilter?: string | null;
  hasMore?: boolean;
  search?: string | null;
  flowFilter?: string | null;
  offPlanOnly?: boolean;
}): boolean {
  const search = args.search?.trim() ?? "";
  const flow = args.flowFilter ?? "all";
  return (
    args.transactionCount === 0 &&
    !args.categoryFilter &&
    !args.accountFilter &&
    !args.hasMore &&
    search.length === 0 &&
    flow !== "income" &&
    flow !== "expense" &&
    !args.offPlanOnly
  );
}
