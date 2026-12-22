import { HOUSEHOLD_PERSON_QUERY } from "@/lib/household/ledger-scope-shared";

function withPerson(
  path: string,
  params: URLSearchParams,
  person: string | null,
) {
  if (person) params.set(HOUSEHOLD_PERSON_QUERY, person);
  const query = params.toString().replaceAll("%2C", ",");
  return query ? `${path}?${query}` : path;
}

/** Cash page or budget page, keeping the household person filter. */
export function fireCardPageHref(
  page: "cash" | "budget",
  person: string | null,
): string {
  return withPerson(`/${page}`, new URLSearchParams(), person);
}

/** Activity for one account, all years. */
export function fireAccountLogbookHref(
  accountId: string,
  person: string | null,
): string {
  const params = new URLSearchParams();
  params.set("accounts", accountId);
  return withPerson("/log", params, person);
}

/**
 * Logbook links for the fee breakdown. The logbook filters by calendar
 * year, so a 12-month window opens on the years it touches.
 */
export function fireFeeLogbookHref(
  filter:
    | { kind: "trades" }
    | { kind: "bookings" }
    | { kind: "account"; accountId: string },
  years: readonly number[],
  person: string | null,
): string {
  const params = new URLSearchParams();
  if (filter.kind === "trades") params.set("types", "buy,sell");
  else if (filter.kind === "bookings") params.set("types", "fee");
  else {
    // Only that account's fee-bearing rows, like the two kind rows above.
    params.set("accounts", filter.accountId);
    params.set("types", "buy,sell,fee");
  }
  if (years.length > 0) params.set("years", years.join(","));
  return withPerson("/log", params, person);
}
