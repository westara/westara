import { describe, expect, it } from "vitest";

import {
  applyCategoryPickerKey,
  BUDGET_CATEGORY_RECENTS_MAX,
  buildCategoryPickerModel,
  type CategoryPickerCandidate,
  categoryPickerQueryMatches,
  categorySearchSynonyms,
  clampCategoryPickerIndex,
  parseBudgetCategoryRecents,
  pushBudgetCategoryRecent,
  recentValuesForFlow,
} from "@/lib/captain/budget/budget-category-picker-shared";

function candidate(
  value: string,
  name: string,
  groupId: string,
  group: string,
): CategoryPickerCandidate {
  return {
    value,
    name,
    meta: "",
    groupId,
    group,
    synonyms: categorySearchSynonyms(value),
    icon: true,
  };
}

const utilities = candidate("Utilities", "Nebenkosten", "fixed", "Fix");
const rent = candidate("Rent", "Miete", "fixed", "Fix");
const groceries = candidate(
  "Groceries",
  "Lebensmittel",
  "variable",
  "Flexible Ausgaben",
);
const transfer = candidate(
  "Account transfer",
  "Kontotransfer",
  "variable",
  "Flexible Ausgaben",
);

const options = [utilities, rent, groceries, transfer];

describe("categoryPickerQueryMatches", () => {
  it("matches Nebenkosten from neben and the utilities synonym", () => {
    expect(categoryPickerQueryMatches("neben", utilities)).toBe(true);
    expect(
      categoryPickerQueryMatches("neben", {
        ...utilities,
        name: "Utilities",
        synonyms: categorySearchSynonyms("Utilities"),
      }),
    ).toBe(true);
    expect(categoryPickerQueryMatches("neben", rent)).toBe(false);
  });

  it("matches Überweisung from ueber and über on account transfer", () => {
    expect(categoryPickerQueryMatches("ueber", transfer)).toBe(true);
    expect(categoryPickerQueryMatches("über", transfer)).toBe(true);
    expect(categoryPickerQueryMatches("ueber", utilities)).toBe(false);
    expect(
      categoryPickerQueryMatches("ueber", {
        ...transfer,
        name: "Account transfer",
      }),
    ).toBe(true);
  });

  it("still finds Mobilität when the query is the old word Transport", () => {
    const mobility = candidate(
      "Transport",
      "Mobilität",
      "variable",
      "Flexible Ausgaben",
    );
    expect(categoryPickerQueryMatches("transport", mobility)).toBe(true);
    expect(categoryPickerQueryMatches("mobilität", mobility)).toBe(true);
    expect(categoryPickerQueryMatches("mobilitaet", mobility)).toBe(true);
    expect(categoryPickerQueryMatches("sprit", mobility)).toBe(true);
  });

  it("includes every category in a matching parent group", () => {
    expect(categoryPickerQueryMatches("flexib", groceries)).toBe(true);
    expect(categoryPickerQueryMatches("flexib", transfer)).toBe(true);
    expect(categoryPickerQueryMatches("flexib", utilities)).toBe(false);
  });
});

describe("buildCategoryPickerModel", () => {
  const trailing = [
    candidate("__custom__", "Eigene Kategorie anlegen…", "trailing", ""),
  ];

  it("pins the suggestion, then recents, and does not repeat them in groups", () => {
    const model = buildCategoryPickerModel({
      options,
      trailing,
      query: "",
      recentValues: ["Rent", "Utilities"],
      suggestionValue: "Groceries",
      recentLabel: "Zuletzt verwendet",
      createLabel: "Kategorie anlegen",
    });
    expect(model.rows.map((row) => row.key)).toEqual([
      "suggestion:Groceries",
      "recent:Rent",
      "recent:Utilities",
      "option:Account transfer",
      "trailing:__custom__",
    ]);
    expect(model.sections[0]).toMatchObject({ kind: "suggestion" });
    expect(model.sections[1]).toMatchObject({
      kind: "recent",
      label: "Zuletzt verwendet",
    });
    expect(model.rows.filter((row) => row.value === "Groceries")).toHaveLength(
      1,
    );
  });

  it("filters recents and hides a suggestion that does not match", () => {
    const model = buildCategoryPickerModel({
      options,
      trailing: [],
      query: "neben",
      recentValues: ["Rent", "Utilities"],
      suggestionValue: "Groceries",
      recentLabel: "Recent",
      createLabel: "Create category",
    });
    expect(model.rows.map((row) => row.value)).toEqual(["Utilities"]);
    expect(model.rows[0]?.suggestion).toBe(false);
  });

  it("shows the create row only when nothing matches and creating is allowed", () => {
    const missed = buildCategoryPickerModel({
      options,
      trailing,
      query: "zzz",
      recentValues: [],
      recentLabel: "Recent",
      createLabel: "Kategorie anlegen",
    });
    expect(missed.rows.map((row) => row.key)).toEqual(["create:__custom__"]);
    expect(missed.rows[0]?.name).toBe("Kategorie anlegen");

    const named = buildCategoryPickerModel({
      options,
      trailing,
      query: "eigene",
      recentValues: [],
      recentLabel: "Recent",
      createLabel: "Kategorie anlegen",
    });
    expect(named.rows.map((row) => row.key)).toEqual(["trailing:__custom__"]);

    const closed = buildCategoryPickerModel({
      options,
      trailing,
      query: "",
      recentValues: [],
      recentLabel: "Recent",
      createLabel: "Kategorie anlegen",
    });
    expect(closed.rows.at(-1)?.key).toBe("trailing:__custom__");

    const noCreate = buildCategoryPickerModel({
      options,
      trailing: [],
      query: "zzz",
      recentValues: [],
      recentLabel: "Recent",
      createLabel: "Kategorie anlegen",
    });
    expect(noCreate.rows).toEqual([]);
  });

  it("does not offer create when a pinned recent still matches", () => {
    const model = buildCategoryPickerModel({
      options,
      trailing,
      query: "neben",
      recentValues: ["Utilities"],
      recentLabel: "Recent",
      createLabel: "Kategorie anlegen",
    });
    expect(model.rows.map((row) => row.key)).toEqual(["match:Utilities"]);
  });

  it("lists the best match first: re finds Restaurants, not Childcare", () => {
    const named = (value: string, group: string) =>
      candidate(value, value, group, group);
    const catalog = [
      named("Rent", "fixed"),
      named("Childcare & School", "fixed"),
      named("Entertainment & Sport", "variable"),
      named("Subscriptions", "variable"),
      named("Traveling", "variable"),
      named("Restaurants", "variable"),
      named("Home & Repairs", "one_time"),
    ];
    const search = (query: string) =>
      buildCategoryPickerModel({
        options: catalog,
        trailing: [],
        query,
        recentValues: ["Subscriptions", "Traveling"],
        suggestionValue: "Restaurants",
        recentLabel: "Recent",
        createLabel: "Create",
      }).rows.map((row) => row.value);
    // "reise" is a hidden search word for Traveling, so it comes last.
    expect(search("re")).toEqual([
      "Rent",
      "Restaurants",
      "Home & Repairs",
      "Traveling",
    ]);
    expect(search("res")).toEqual(["Restaurants"]);
    expect(search("stream")).toEqual(["Subscriptions"]);
    expect(search("&")).toEqual([
      "Childcare & School",
      "Entertainment & Sport",
      "Home & Repairs",
    ]);
    expect(search("(")).toEqual([]);
    expect(search("re-")).toEqual([]);
  });
});

describe("budget category recents", () => {
  it("keeps five per flow, newest first, and drops empties and duplicates", () => {
    let rows = pushBudgetCategoryRecent([], { value: "  ", flow: "expense" });
    expect(rows).toEqual([]);
    for (const value of ["A", "B", "C", "D", "E", "F"]) {
      rows = pushBudgetCategoryRecent(rows, { value, flow: "expense" });
    }
    rows = pushBudgetCategoryRecent(rows, { value: "Rent", flow: "income" });
    rows = pushBudgetCategoryRecent(rows, { value: "C", flow: "expense" });
    expect(
      rows.filter((row) => row.flow === "expense").map((row) => row.value),
    ).toEqual(["C", "F", "E", "D", "B"]);
    expect(recentValuesForFlow(rows, "income")).toEqual(["Rent"]);
    expect(rows.filter((row) => row.flow === "expense")).toHaveLength(
      BUDGET_CATEGORY_RECENTS_MAX,
    );
  });

  it("parses storage and ignores unknown flows", () => {
    const raw = JSON.stringify([
      { value: "Rent", flow: "expense" },
      { value: "", flow: "expense" },
      { value: "Salary", flow: "other" },
      { value: "Rent", flow: "expense" },
      { value: "Groceries", flow: "income" },
    ]);
    expect(parseBudgetCategoryRecents(raw)).toEqual([
      { value: "Rent", flow: "expense" },
      { value: "Groceries", flow: "income" },
    ]);
    expect(parseBudgetCategoryRecents("not-json")).toEqual([]);
    expect(
      recentValuesForFlow(
        parseBudgetCategoryRecents(raw),
        "expense",
        new Set(["Groceries"]),
      ),
    ).toEqual([]);
  });
});

describe("applyCategoryPickerKey", () => {
  const closed = { open: false, query: "", activeIndex: 0, rowCount: 4 };

  it("opens from a letter on the closed trigger and ignores shortcuts", () => {
    expect(applyCategoryPickerKey(closed, "n", { fromTrigger: true })).toEqual({
      open: true,
      query: "n",
      activeIndex: 0,
      selectIndex: null,
      preventDefault: true,
    });
    expect(
      applyCategoryPickerKey(closed, "ü", { fromTrigger: true }).query,
    ).toBe("ü");
    expect(
      applyCategoryPickerKey(closed, "n", {
        fromTrigger: true,
        meta: true,
      }).preventDefault,
    ).toBe(false);
  });

  it("moves, selects, and closes while open", () => {
    const open = { open: true, query: "ne", activeIndex: 0, rowCount: 3 };
    expect(applyCategoryPickerKey(open, "ArrowDown").activeIndex).toBe(1);
    expect(applyCategoryPickerKey(open, "ArrowUp").activeIndex).toBe(0);
    expect(
      applyCategoryPickerKey({ ...open, activeIndex: 5 }, "ArrowDown")
        .activeIndex,
    ).toBe(2);
    expect(applyCategoryPickerKey(open, "End").activeIndex).toBe(2);
    expect(applyCategoryPickerKey(open, "Home").activeIndex).toBe(0);
    const entered = applyCategoryPickerKey(open, "Enter");
    expect(entered.selectIndex).toBe(0);
    expect(entered.preventDefault).toBe(true);
    expect(applyCategoryPickerKey(open, "Escape")).toMatchObject({
      open: false,
      preventDefault: true,
    });
    expect(applyCategoryPickerKey(open, "e").preventDefault).toBe(false);
    expect(clampCategoryPickerIndex(-1, 3)).toBe(0);
    expect(clampCategoryPickerIndex(9, 0)).toBe(0);
  });

  it("opens with an empty query from arrow or enter on the trigger", () => {
    expect(
      applyCategoryPickerKey(closed, "ArrowDown", { fromTrigger: true }),
    ).toMatchObject({ open: true, query: "", preventDefault: true });
    expect(
      applyCategoryPickerKey(closed, "Enter", { fromTrigger: true })
        .selectIndex,
    ).toBeNull();
  });
});
