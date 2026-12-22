const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function parseCommaSeparatedValues(
  raw: string | null | undefined,
): string[] {
  if (!raw?.trim()) return [];
  return raw
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

export function encodeCommaSeparated(
  values: readonly (string | number)[],
): string | undefined {
  if (values.length === 0) return undefined;
  return values.map(String).join(",");
}

export function parseLogbookAccountIdsFromSearchParams(params: {
  accounts?: string | null;
  accountId?: string | null;
}): string[] {
  const fromList = parseCommaSeparatedValues(params.accounts).filter((id) =>
    UUID_RE.test(id),
  );
  if (fromList.length > 0) return fromList;

  const fromSingle = params.accountId?.trim();
  if (fromSingle && UUID_RE.test(fromSingle)) return [fromSingle];
  return [];
}

export function parseLogbookAccountIdsFromParams(
  params: { accounts?: string | null; accountId?: string | null },
  validIds: ReadonlySet<string>,
): string[] {
  return parseLogbookAccountIdsFromSearchParams(params).filter((id) =>
    validIds.has(id),
  );
}

export function parseLogbookYearsFromSearchParams(
  params: { years?: string | null; year?: string | null },
  parseYear: (value: string | number | null | undefined) => number | undefined,
): number[] {
  const fromList = [
    ...new Set(
      parseCommaSeparatedValues(params.years)
        .map((entry) => parseYear(entry))
        .filter((year): year is number => year != null),
    ),
  ].sort((a, b) => b - a);
  if (fromList.length > 0) return fromList;

  const fromSingle = parseYear(params.year ?? undefined);
  return fromSingle != null ? [fromSingle] : [];
}

export function parseLogbookYearsFromParams(
  params: { years?: string | null; year?: string | null },
  validYears: ReadonlySet<number>,
  parseYear: (value: string | number | null | undefined) => number | undefined,
): number[] {
  return parseLogbookYearsFromSearchParams(params, parseYear).filter((year) =>
    validYears.has(year),
  );
}

/**
 * Empty selection means “all” (no filter) in data — but only **explicit**
 * selections show as checked. The All control (or empty state) carries the
 * “everything” meaning so Clear never looks like “select every box”.
 */
export function isMultiFilterOptionChecked(
  selected: readonly string[],
  value: string,
): boolean {
  return selected.includes(value);
}

/**
 * Attention filters (needs-feed, issues, off-plan) whose match set can hit 0
 * after a successful mutation. Do not apply the filter once nothing matches —
 * otherwise the table empties and the control that created it may already be gone.
 */
export function shouldRetainAttentionFilter(
  wanted: boolean,
  matchCount: number,
): boolean {
  return wanted && matchCount > 0;
}

/**
 * Keep the control visible while the filter is on, even at count 0.
 * Gate *offers* on matchCount; never gate *active* state on matchCount alone.
 */
export function showAttentionFilterControl(
  wanted: boolean,
  matchCount: number,
): boolean {
  return wanted || matchCount > 0;
}

/**
 * Show a section that a filter emptied — hide only when the pool itself is empty.
 * Alle + leftover needs-feed must not look like “we only have cash.”
 */
export function shouldShowFilteredSection(options: {
  visibleCount: number;
  poolCount: number;
  hasActiveFilters: boolean;
}): boolean {
  if (options.visibleCount > 0) return true;
  return options.hasActiveFilters && options.poolCount > 0;
}

/**
 * Empty selection means “all” (no filter).
 * - First check from empty → filter to that value only.
 * - Unchecking the last value → empty (all).
 * - Selecting every option → normalize to empty (all).
 */
export function toggleMultiFilterValue<T extends string | number>(
  selected: readonly T[],
  value: T,
  allValues: readonly T[],
): T[] {
  if (selected.length === 0) {
    // No filter → start a filter on this single option (not “all except this”).
    return [value];
  }
  if (selected.includes(value)) {
    const next = selected.filter((entry) => entry !== value);
    return next;
  }
  const next = [...selected, value];
  return next.length === allValues.length ? [] : next;
}

export type YearRangeLabelOptions = {
  allLabel?: string;
  yearsCountLabel?: (count: number) => string;
};

export type AccountSelectionLabelOptions = {
  allLabel?: string;
  accountsCountLabel?: (count: number) => string;
  maxNames?: number;
};

export function formatYearRangeLabel(
  years: readonly number[],
  allLabelOrOptions: string | YearRangeLabelOptions = "All years",
): string {
  const options =
    typeof allLabelOrOptions === "string"
      ? { allLabel: allLabelOrOptions }
      : allLabelOrOptions;
  const allLabel = options.allLabel ?? "All years";
  if (years.length === 0) return allLabel;
  const sorted = [...years].sort((a, b) => a - b);
  if (sorted.length === 1) return String(sorted[0]);
  const consecutive = sorted.every((year, index) => {
    if (index === 0) return true;
    const previous = sorted[index - 1];
    return previous != null && year === previous + 1;
  });
  if (consecutive) {
    return `${sorted[0]}–${sorted[sorted.length - 1]}`;
  }
  if (sorted.length === 2) return `${sorted[0]}, ${sorted[1]}`;
  return options.yearsCountLabel?.(sorted.length) ?? `${sorted.length} years`;
}

export function formatAccountSelectionLabel(
  names: readonly string[],
  allLabelOrOptions: string | AccountSelectionLabelOptions = "All accounts",
  maxNamesArg = 2,
): string {
  const options: AccountSelectionLabelOptions =
    typeof allLabelOrOptions === "string"
      ? { allLabel: allLabelOrOptions, maxNames: maxNamesArg }
      : allLabelOrOptions;
  const allLabel = options.allLabel ?? "All accounts";
  const maxNames = options.maxNames ?? maxNamesArg;
  if (names.length === 0) return allLabel;
  if (names.length === 1) return names[0] ?? allLabel;
  if (names.length <= maxNames) return names.join(", ");
  return (
    options.accountsCountLabel?.(names.length) ?? `${names.length} accounts`
  );
}

export function hasLogbookAccountsInUrl(params: {
  accounts?: string | null;
  accountId?: string | null;
}): boolean {
  return Boolean(params.accounts?.trim() || params.accountId?.trim());
}

export function hasLogbookYearsInUrl(params: {
  years?: string | null;
  year?: string | null;
}): boolean {
  return Boolean(params.years?.trim() || params.year?.trim());
}

export function hasLogbookTypesInUrl(params: {
  types?: string | null;
  transactionType?: string | null;
}): boolean {
  return Boolean(params.types?.trim() || params.transactionType?.trim());
}

const LOGBOOK_SCOPE_URL_KEYS = [
  "accounts",
  "accountId",
  "query",
  "years",
  "year",
  "types",
  "transactionType",
  "transaction",
  "feed",
] as const;

const FLEET_SCOPE_URL_KEYS = ["accounts", "accountId", "highlight"] as const;

/** Remove logbook list filters and deep-link params that re-apply scope after clear. */
export function clearLogbookScopeUrlParams(params: URLSearchParams): void {
  for (const key of LOGBOOK_SCOPE_URL_KEYS) {
    params.delete(key);
  }
}

/** Remove fleet table filters and highlight deep links. */
export function clearFleetScopeUrlParams(params: URLSearchParams): void {
  for (const key of FLEET_SCOPE_URL_KEYS) {
    params.delete(key);
  }
}

/** Sync server-derived initial filters into the URL once; after that URL is authoritative. */
export function buildLogbookInitialFilterUrlPatch(input: {
  searchParams: {
    accounts: string | null;
    accountId: string | null;
    years: string | null;
    year: string | null;
    types: string | null;
    transactionType: string | null;
    query: string | null;
  };
  initialAccountIds: readonly string[];
  initialYears: readonly number[];
  initialTypeFilters: readonly string[];
  initialQuery?: string;
  validAccountIds: ReadonlySet<string>;
  validYears: ReadonlySet<number>;
  normalizeQuery?: (query: string) => string | undefined;
}): {
  accountFilters?: string[];
  yearFilters?: number[];
  typeFilters?: string[];
  query?: string;
} | null {
  const patch: {
    accountFilters?: string[];
    yearFilters?: number[];
    typeFilters?: string[];
    query?: string;
  } = {};
  const { searchParams } = input;

  if (
    input.initialAccountIds.length > 0 &&
    !hasLogbookAccountsInUrl(searchParams)
  ) {
    const accountFilters = input.initialAccountIds.filter((id) =>
      input.validAccountIds.has(id),
    );
    if (accountFilters.length > 0) {
      patch.accountFilters = accountFilters;
    }
  }

  if (input.initialYears.length > 0 && !hasLogbookYearsInUrl(searchParams)) {
    const yearFilters = input.initialYears.filter((year) =>
      input.validYears.has(year),
    );
    if (yearFilters.length > 0) {
      patch.yearFilters = yearFilters;
    }
  }

  if (
    input.initialTypeFilters.length > 0 &&
    !hasLogbookTypesInUrl(searchParams)
  ) {
    patch.typeFilters = [...input.initialTypeFilters];
  }

  const normalizedQuery =
    input.normalizeQuery?.(input.initialQuery ?? "") ?? "";
  if (normalizedQuery && !searchParams.query?.trim()) {
    patch.query = normalizedQuery;
  }

  return Object.keys(patch).length > 0 ? patch : null;
}
