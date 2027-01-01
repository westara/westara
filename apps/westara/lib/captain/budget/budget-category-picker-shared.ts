/**
 * Searchable category combobox — match, order, recents, keyboard.
 * UI renders this. Saved category values stay the caller's.
 */

import type {
  BudgetCategoryOption,
  BudgetEntryKind,
  BudgetFlow,
} from "@/lib/captain/budget/budget-categories-shared";
import { foldEuropeanLetters } from "@/lib/captain/core/european-letters-shared";

/** Shown under "Zuletzt verwendet". Newer picks push older ones out. */
export const BUDGET_CATEGORY_RECENTS_MAX = 5;

export const BUDGET_CATEGORY_RECENTS_KEY = "captain.budget.category-recents";

/**
 * Extra search terms for the canonical category value.
 * Not shown. Folded at match time so "ueber" hits "Überweisung".
 */
export const BUDGET_CATEGORY_SEARCH_SYNONYMS: Readonly<
  Record<string, readonly string[]>
> = {
  Rent: ["miete", "wohnung", "housing", "rent", "loyer"],
  Groceries: ["lebensmittel", "supermarkt", "einkauf", "groceries"],
  Utilities: ["nebenkosten", "strom", "gas", "wasser", "internet", "utilities"],
  "Childcare & School": ["kita", "schule", "childcare", "school"],
  Transport: ["verkehr", "öpnv", "sprit", "tanken", "transport", "mobilität"],
  Insurance: ["versicherung", "insurance"],
  "Health & Medical": [
    "arzt",
    "zahnarzt",
    "apotheke",
    "medizin",
    "gesundheit",
    "health",
    "salud",
    "santé",
    "salute",
    "saúde",
    "gezondheid",
    "helbred",
    "zdrowie",
    "υγεία",
    "здоровье",
  ],
  "Personal Care": [
    "drogerie",
    "kosmetik",
    "pflege",
    "friseur",
    "haircut",
    "beauty",
    "cosmetics",
    "drugstore",
    "spa",
    "wellness",
  ],
  Donations: ["spende", "donation"],
  "Entertainment & Sport": ["freizeit", "sport", "hobby", "entertainment"],
  Restaurants: ["restaurant", "café", "cafe", "essen gehen"],
  Subscriptions: ["abo", "abos", "streaming", "subscription"],
  Traveling: ["reise", "urlaub", "flug", "travel"],
  Clothing: ["kleidung", "clothing"],
  Savings: ["sparen", "rücklage", "savings"],
  "Debt Repayment": ["kredit", "rate", "schuld", "debt"],
  "Gifts & Events": ["geschenk", "geburtstag", "gift"],
  "Home & Repairs": ["reparatur", "handwerker", "repairs"],
  Projects: ["projekt", "renovierung"],
  Fees: ["gebühr", "gebuehr", "bankgebühr", "fees"],
  "Account transfer": [
    "überweisung",
    "umbuchung",
    "sepa",
    "kontotransfer",
    "transfer",
    "virement",
  ],
  Miscellaneous: ["sonstiges", "misc"],
  Other: ["nicht zugeordnet", "uncategorized"],
  "Salary — Full-time": ["gehalt", "lohn", "vollzeit", "salary"],
  "Salary — Part-time": ["gehalt", "teilzeit", "salary"],
  "Dividends & Interest": ["dividende", "zinsen", "dividends"],
  "Government Benefits": ["kindergeld", "rente", "pension", "leistung"],
  "Capital Returns": ["kapitalertrag"],
  "Other Income": ["bonus", "nebeneinkommen"],
  "Transfers In": ["eingang", "familie"],
  "Asset Sale Proceeds": ["verkauf", "sale"],
  Refunds: ["erstattung", "rückerstattung", "refund"],
};

const GROUP_ORDER = ["fixed", "variable", "one_time", "none"] as const;

export type BudgetCategoryRecentEntry = {
  value: string;
  flow: BudgetFlow;
};

export type CategoryPickerCandidate = {
  value: string;
  name: string;
  meta: string;
  groupId: string;
  group: string;
  synonyms: readonly string[];
  icon: boolean;
};

export type CategoryPickerFlatRow = CategoryPickerCandidate & {
  key: string;
  suggestion: boolean;
};

export type CategoryPickerSection =
  | { kind: "suggestion"; row: CategoryPickerFlatRow }
  | { kind: "recent"; label: string; rows: CategoryPickerFlatRow[] }
  | { kind: "loose"; rows: CategoryPickerFlatRow[] }
  | { kind: "group"; id: string; label: string; rows: CategoryPickerFlatRow[] };

export type CategoryPickerModel = {
  sections: CategoryPickerSection[];
  rows: CategoryPickerFlatRow[];
};

export function categorySearchSynonyms(value: string): readonly string[] {
  return BUDGET_CATEGORY_SEARCH_SYNONYMS[value] ?? [];
}

export function categoryPickerGroupId(
  kind: BudgetEntryKind | null | undefined,
): string {
  return kind ?? "none";
}

type CategorySearchFields = Pick<
  CategoryPickerCandidate,
  "name" | "synonyms" | "group"
>;

/** One or two letters say how a word starts. Inside a word they hit noise. */
const INSIDE_WORD_MIN_LENGTH = 3;

/** True when a word in `text` begins with `q`. */
function startsWord(text: string, q: string): boolean {
  let at = text.indexOf(q);
  while (at >= 0) {
    if (at === 0 || !/[\p{L}\p{N}]/u.test(text[at - 1] ?? "")) return true;
    at = text.indexOf(q, at + 1);
  }
  return false;
}

/**
 * How well a category fits what was typed, 0 is best, null is no match:
 * the name starts with it, a word in the name does, a search word does, it is
 * somewhere inside, or only the parent group matches. Accents do not count.
 */
export function categorySearchRank(
  query: string,
  candidate: CategorySearchFields,
): number | null {
  const q = foldEuropeanLetters(query.trim());
  if (!q) return 0;
  const name = foldEuropeanLetters(candidate.name);
  const synonyms = candidate.synonyms.map(foldEuropeanLetters);
  const group = foldEuropeanLetters(candidate.group);
  if (name.startsWith(q)) return 0;
  if (startsWord(name, q)) return 1;
  if (synonyms.some((word) => startsWord(word, q))) return 2;
  if (q.length < INSIDE_WORD_MIN_LENGTH) return null;
  if ([name, ...synonyms].some((word) => word.includes(q))) return 3;
  return group.includes(q) ? 4 : null;
}

export function categoryPickerQueryMatches(
  query: string,
  candidate: CategorySearchFields,
): boolean {
  return categorySearchRank(query, candidate) != null;
}

/** Best match first. Equal matches keep the order they came in. */
export function rankCategorySearch<T>(
  query: string,
  items: readonly T[],
  fieldsOf: (item: T) => CategorySearchFields,
): T[] {
  return items
    .flatMap((item) => {
      const rank = categorySearchRank(query, fieldsOf(item));
      return rank == null ? [] : [{ item, rank }];
    })
    .sort((a, b) => a.rank - b.rank)
    .map(({ item }) => item);
}

export function parseBudgetCategoryRecents(
  raw: string | null | undefined,
): BudgetCategoryRecentEntry[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return capRecentFlows(parsed.flatMap(parseRecentEntry));
  } catch {
    return [];
  }
}

export function pushBudgetCategoryRecent(
  current: readonly BudgetCategoryRecentEntry[],
  entry: BudgetCategoryRecentEntry,
  max = BUDGET_CATEGORY_RECENTS_MAX,
): BudgetCategoryRecentEntry[] {
  const value = entry.value.trim();
  if (!value || (entry.flow !== "expense" && entry.flow !== "income")) {
    return capRecentFlows(current, max);
  }
  const next = [
    { value, flow: entry.flow },
    ...current.filter(
      (row) => !(row.value === value && row.flow === entry.flow),
    ),
  ];
  return capRecentFlows(next, max);
}

export function recentValuesForFlow(
  current: readonly BudgetCategoryRecentEntry[],
  flow: BudgetFlow,
  allowed?: ReadonlySet<string>,
): string[] {
  const out: string[] = [];
  for (const row of current) {
    if (row.flow !== flow) continue;
    if (allowed && !allowed.has(row.value)) continue;
    out.push(row.value);
    if (out.length >= BUDGET_CATEGORY_RECENTS_MAX) break;
  }
  return out;
}

export function budgetCategoryOptionsForPickerValues(
  values: readonly string[],
  catalog: readonly BudgetCategoryOption[],
): BudgetCategoryOption[] {
  const byValue = new Map(catalog.map((row) => [row.value, row]));
  return values.map(
    (value) =>
      byValue.get(value) ?? {
        value,
        defaultKind: null,
        defaultRecurrence: null,
        hint: "",
      },
  );
}

export function buildCategoryPickerModel(input: {
  options: readonly CategoryPickerCandidate[];
  emptyOption?: CategoryPickerCandidate | null;
  trailing: readonly CategoryPickerCandidate[];
  query: string;
  recentValues: readonly string[];
  suggestionValue?: string | null;
  recentLabel: string;
  createLabel: string;
}): CategoryPickerModel {
  const query = input.query.trim();
  if (query) return buildCategorySearchModel({ ...input, query });
  const byValue = new Map(input.options.map((row) => [row.value, row]));
  const pinned = new Set<string>();
  const sections: CategoryPickerSection[] = [];
  const rows: CategoryPickerFlatRow[] = [];

  const suggestionValue = input.suggestionValue?.trim() ?? "";
  const suggestion = suggestionValue ? byValue.get(suggestionValue) : undefined;
  if (suggestion) {
    const row = toRow(suggestion, "suggestion", true);
    sections.push({ kind: "suggestion", row });
    rows.push(row);
    pinned.add(suggestion.value);
  }

  const recentRows: CategoryPickerFlatRow[] = [];
  for (const value of input.recentValues) {
    if (pinned.has(value)) continue;
    const candidate = byValue.get(value);
    if (!candidate) continue;
    recentRows.push(toRow(candidate, "recent", false));
    pinned.add(value);
    if (recentRows.length >= BUDGET_CATEGORY_RECENTS_MAX) break;
  }
  if (recentRows.length > 0) {
    sections.push({
      kind: "recent",
      label: input.recentLabel,
      rows: recentRows,
    });
    rows.push(...recentRows);
  }

  const loose: CategoryPickerFlatRow[] = [];
  if (input.emptyOption) {
    loose.push(toRow(input.emptyOption, "empty", false));
  }

  const grouped = new Map<string, CategoryPickerFlatRow[]>();
  for (const candidate of input.options) {
    if (pinned.has(candidate.value)) continue;
    const row = toRow(candidate, "option", false);
    const bucket = grouped.get(candidate.groupId) ?? [];
    bucket.push(row);
    grouped.set(candidate.groupId, bucket);
  }

  if (loose.length > 0) {
    sections.push({ kind: "loose", rows: loose });
    rows.push(...loose);
  }

  const groupIds = [...grouped.keys()].sort(compareGroupId);
  for (const id of groupIds) {
    const groupRows = grouped.get(id) ?? [];
    if (groupRows.length === 0) continue;
    sections.push({
      kind: "group",
      id,
      label: groupRows[0]?.group ?? "",
      rows: groupRows,
    });
    rows.push(...groupRows);
  }

  if (input.trailing.length > 0) {
    const trailingRows = input.trailing.map((row) =>
      toRow(row, "trailing", false),
    );
    sections.push({ kind: "loose", rows: trailingRows });
    rows.push(...trailingRows);
  }

  return { sections, rows };
}

/** While someone types: one list, best match first, no group headings. */
function buildCategorySearchModel(input: {
  options: readonly CategoryPickerCandidate[];
  emptyOption?: CategoryPickerCandidate | null;
  trailing: readonly CategoryPickerCandidate[];
  query: string;
  suggestionValue?: string | null;
  createLabel: string;
}): CategoryPickerModel {
  const { query, trailing } = input;
  const suggested = input.suggestionValue?.trim();
  const found = rankCategorySearch(
    query,
    input.emptyOption ? [input.emptyOption, ...input.options] : input.options,
    (row) => row,
  ).map((row) => toRow(row, "match", row.value === suggested));
  const actions = trailing
    .filter((row) => categoryPickerQueryMatches(query, row))
    .map((row) => toRow(row, "trailing", false));
  const rows = [...found, ...actions];
  if (rows.length === 0 && trailing[0]) {
    rows.push(
      toRow({ ...trailing[0], name: input.createLabel }, "create", false),
    );
  }
  return { sections: rows.length > 0 ? [{ kind: "loose", rows }] : [], rows };
}

export type CategoryPickerKeyState = {
  open: boolean;
  query: string;
  activeIndex: number;
  rowCount: number;
};

export type CategoryPickerKeyResult = {
  open: boolean;
  query: string;
  activeIndex: number;
  selectIndex: number | null;
  preventDefault: boolean;
};

/** Closed-trigger typeahead and open-list arrows / Enter / Esc. */
export function applyCategoryPickerKey(
  state: CategoryPickerKeyState,
  key: string,
  mods: {
    meta?: boolean;
    ctrl?: boolean;
    alt?: boolean;
    fromTrigger?: boolean;
  } = {},
): CategoryPickerKeyResult {
  const base: CategoryPickerKeyResult = {
    open: state.open,
    query: state.query,
    activeIndex: state.activeIndex,
    selectIndex: null,
    preventDefault: false,
  };
  if (!state.open && mods.fromTrigger) {
    if (isTypeaheadKey(key, mods)) {
      return {
        open: true,
        query: key,
        activeIndex: 0,
        selectIndex: null,
        preventDefault: true,
      };
    }
    if (key === "ArrowDown" || key === "ArrowUp" || key === "Enter") {
      return {
        open: true,
        query: "",
        activeIndex: 0,
        selectIndex: null,
        preventDefault: true,
      };
    }
    return base;
  }
  if (!state.open) return base;
  if (state.rowCount <= 0) {
    if (key === "Escape") {
      return { ...base, open: false, preventDefault: true };
    }
    return base;
  }
  const last = state.rowCount - 1;
  if (key === "ArrowDown") {
    return {
      ...base,
      activeIndex: Math.min(state.activeIndex + 1, last),
      preventDefault: true,
    };
  }
  if (key === "ArrowUp") {
    return {
      ...base,
      activeIndex: Math.max(state.activeIndex - 1, 0),
      preventDefault: true,
    };
  }
  if (key === "Home") {
    return { ...base, activeIndex: 0, preventDefault: true };
  }
  if (key === "End") {
    return { ...base, activeIndex: last, preventDefault: true };
  }
  if (key === "Enter") {
    return {
      ...base,
      selectIndex: clampIndex(state.activeIndex, state.rowCount),
      preventDefault: true,
    };
  }
  if (key === "Escape") {
    return { ...base, open: false, preventDefault: true };
  }
  return base;
}

export function clampCategoryPickerIndex(
  index: number,
  rowCount: number,
): number {
  if (rowCount <= 0) return 0;
  return Math.min(Math.max(index, 0), rowCount - 1);
}

function clampIndex(index: number, rowCount: number): number {
  return clampCategoryPickerIndex(index, rowCount);
}

function isTypeaheadKey(
  key: string,
  mods: { meta?: boolean; ctrl?: boolean; alt?: boolean },
): boolean {
  if (mods.meta || mods.ctrl || mods.alt) return false;
  if (key.length !== 1) return false;
  return /[\p{L}\p{N}]/u.test(key);
}

function toRow(
  candidate: CategoryPickerCandidate,
  prefix: string,
  suggestion: boolean,
): CategoryPickerFlatRow {
  return {
    ...candidate,
    key: `${prefix}:${candidate.value}`,
    suggestion,
  };
}

function compareGroupId(a: string, b: string): number {
  const ai = GROUP_ORDER.indexOf(a as (typeof GROUP_ORDER)[number]);
  const bi = GROUP_ORDER.indexOf(b as (typeof GROUP_ORDER)[number]);
  const ar = ai === -1 ? GROUP_ORDER.length : ai;
  const br = bi === -1 ? GROUP_ORDER.length : bi;
  if (ar !== br) return ar - br;
  return a.localeCompare(b);
}

function parseRecentEntry(value: unknown): BudgetCategoryRecentEntry[] {
  if (!value || typeof value !== "object") return [];
  const row = value as { value?: unknown; flow?: unknown };
  if (typeof row.value !== "string" || !row.value.trim()) return [];
  if (row.flow !== "expense" && row.flow !== "income") return [];
  return [{ value: row.value.trim(), flow: row.flow }];
}

function capRecentFlows(
  rows: readonly BudgetCategoryRecentEntry[],
  max = BUDGET_CATEGORY_RECENTS_MAX,
): BudgetCategoryRecentEntry[] {
  const counts: Record<BudgetFlow, number> = { expense: 0, income: 0 };
  const seen = new Set<string>();
  const out: BudgetCategoryRecentEntry[] = [];
  for (const row of rows) {
    if (row.flow !== "expense" && row.flow !== "income") continue;
    const value = row.value.trim();
    if (!value) continue;
    const key = `${row.flow}\0${value}`;
    if (seen.has(key)) continue;
    if (counts[row.flow] >= max) continue;
    seen.add(key);
    counts[row.flow] += 1;
    out.push({ value, flow: row.flow });
  }
  return out;
}
