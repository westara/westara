/**
 * Client remount keys for budget RSC pages.
 *
 * Do NOT include rows.length / transactions.length — bulk apply-scope and
 * transaction CRUD change those counts and would remount mid-optimistic update.
 */

export function budgetForecastPageRemountKey(
  year: number,
  person = "all",
): string {
  return `${year}:${person}`;
}

export function budgetSpendPageRemountKey(
  year: number,
  month: number | "all",
  person = "all",
  accountId = "",
): string {
  return accountId
    ? `${year}:${month}:${person}:${accountId}`
    : `${year}:${month}:${person}`;
}
