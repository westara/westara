/**
 * Income & expenses shows one of two lists: the categories (where did it go)
 * or the bookings (work through them). The address keeps the choice, so a
 * reload, a link or the next month opens the same list.
 */

import { BUDGET_INBOX_SEARCH_QUERY } from "@/lib/captain/budget/budget-inbox-search-shared";
import { BUDGET_SPEND_TX_QUERY } from "@/lib/captain/budget/budget-period-shared";

export type BudgetSpendView = "categories" | "bookings";

export const BUDGET_SPEND_VIEW_QUERY = "view";

type QueryReader = { get: (name: string) => string | null };

/** What the page opens without a `view` in the address. */
function impliedBudgetSpendView(params: QueryReader): BudgetSpendView {
  const asksForBookings = [
    BUDGET_INBOX_SEARCH_QUERY,
    BUDGET_SPEND_TX_QUERY,
    "accountId",
  ].some((name) => Boolean(params.get(name)?.trim()));
  return asksForBookings ? "bookings" : "categories";
}

/** A picked category always shows its bookings. */
export function resolveBudgetSpendView(params: QueryReader): BudgetSpendView {
  if (params.get("category")?.trim()) return "bookings";
  const asked = params.get(BUDGET_SPEND_VIEW_QUERY);
  if (asked === "categories" || asked === "bookings") return asked;
  return impliedBudgetSpendView(params);
}

/** Address with the view, left out where the page would open it anyway. */
export function withBudgetSpendView(
  href: string,
  view: BudgetSpendView,
): string {
  const url = new URL(href, "https://westara.local");
  url.searchParams.delete(BUDGET_SPEND_VIEW_QUERY);
  if (resolveBudgetSpendView(url.searchParams) !== view) {
    url.searchParams.set(BUDGET_SPEND_VIEW_QUERY, view);
  }
  return `${url.pathname}${url.search}${url.hash}`;
}
