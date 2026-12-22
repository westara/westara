import {
  type AccountsSurfaceView,
  parseAccountsSurfaceView,
} from "@/lib/captain/accounts/accounts-page-shared";
import { isIlliquidAccountType } from "@/lib/captain/accounts/illiquid-shared";
import {
  type BridgeAccountSummaryId,
  bridgeAccountSummaryId,
  illiquidSummaryId,
} from "@/lib/captain/bridge/bridge-account-card-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export { bridgeDesignatedPortemonnaiePresent } from "@/lib/captain/bridge/bridge-account-card-shared";

/**
 * Übersicht Konten type line. Finer than the net-worth ring:
 * Giro, Sparen, and Portemonnaie are not one Bargeld filter,
 * and Karten are not every Schulden row.
 */
export const ACCOUNTS_SLICE_QUERY = "slice";

const ACCOUNTS_SLICES = [
  "giro",
  "savings",
  "bausparen",
  "card",
  "cashOnHand",
  "depot",
  "bitcoin",
  "loan",
  "membership",
  "other",
  "illiquidHome",
  "illiquidVehicle",
  "illiquidValuable",
  "illiquidMisc",
  "illiquid",
  "receivable",
] as const satisfies readonly BridgeAccountSummaryId[];

type AccountsSliceMissing = Exclude<
  BridgeAccountSummaryId,
  (typeof ACCOUNTS_SLICES)[number]
>;

function assertAccountsSlicesCoverCard(
  _ok: AccountsSliceMissing extends never ? true : AccountsSliceMissing,
): void {}

assertAccountsSlicesCoverCard(true);

const ACCOUNTS_SLICE_SET: ReadonlySet<string> = new Set(ACCOUNTS_SLICES);

export function parseAccountsSlice(
  value: string | null | undefined,
): BridgeAccountSummaryId | null {
  const raw = value?.trim() ?? "";
  if (!ACCOUNTS_SLICE_SET.has(raw)) return null;
  return raw as BridgeAccountSummaryId;
}

/** A repeated `?key=` arrives as an array; the first one wins. */
export function firstAccountsSearchParam(
  value: string | string[] | undefined,
): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function accountsSliceIsIlliquid(
  slice: BridgeAccountSummaryId,
): boolean {
  return slice.startsWith("illiquid");
}

/** A type line picks its own surface. `view` applies only when there is no slice. */
export function accountsSurfaceForQuery(
  view: string | null | undefined,
  slice: BridgeAccountSummaryId | null,
): AccountsSurfaceView {
  if (slice && accountsSliceIsIlliquid(slice)) return "illiquid";
  if (slice) return "registry";
  return parseAccountsSurfaceView(view);
}

/** Konten filtered to the same type line the Übersicht card just showed. */
export function accountsSliceHref(
  slice: BridgeAccountSummaryId,
  person?: string | null,
): string {
  const params = new URLSearchParams();
  if (accountsSliceIsIlliquid(slice)) params.set("view", "illiquid");
  params.set(ACCOUNTS_SLICE_QUERY, slice);
  return withHouseholdPersonQuery(
    `/accounts?${params.toString()}`,
    person ?? null,
  );
}

/** Drop `slice` and keep person and the illiquid view. */
export function accountsHrefWithoutSlice(search: string): string {
  const params = new URLSearchParams(
    search.startsWith("?") ? search.slice(1) : search,
  );
  params.delete(ACCOUNTS_SLICE_QUERY);
  const query = params.toString();
  return query.length > 0 ? `/accounts?${query}` : "/accounts";
}

export type AccountsSliceRow = {
  accountType: string;
  aisRemoteKind?: string | null;
  hasBankLink?: boolean;
  institutionName?: string | null;
  ibanLast4?: string | null;
  isPortemonnaie?: boolean | null;
  illiquidMeta?: { itemKind?: string | null } | null;
};

/** Same classifier as the Übersicht row. A Sparkonto flag alone does not split Giro. */
export function accountMatchesAccountsSlice(
  row: AccountsSliceRow,
  slice: BridgeAccountSummaryId,
  book?: { designatedPortemonnaie?: boolean },
): boolean {
  if (row.accountType === "receivable") return slice === "receivable";
  if (isIlliquidAccountType(row.accountType)) {
    if (slice === "illiquid") return true;
    return (
      illiquidSummaryId(row.accountType, row.illiquidMeta?.itemKind ?? null) ===
      slice
    );
  }
  return bridgeAccountSummaryId(row, book) === slice;
}

/** Query key that opens one account's overview on Konten (2026-12-22). */
export const ACCOUNTS_OPEN_ACCOUNT_QUERY = "account";

/** The account `?account=` asks Konten to open, if any. */
export function accountsDeepLinkAccountId(
  search: string | null | undefined,
): string | null {
  const id = new URLSearchParams(search ?? "")
    .get(ACCOUNTS_OPEN_ACCOUNT_QUERY)
    ?.trim();
  return id ? id : null;
}

/** The same Konten address without `?account=`, once it has opened. */
export function accountsHrefWithoutDeepLink(
  pathname: string,
  search: string | null | undefined,
): string {
  const query = new URLSearchParams(search ?? "");
  query.delete(ACCOUNTS_OPEN_ACCOUNT_QUERY);
  const qs = query.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}
