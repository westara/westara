import { describe, expect, it } from "vitest";

import {
  buildOverviewPhrasingItems,
  overviewPhrasingSystemPrompt,
  overviewPhrasingUserPrompt,
} from "@/lib/captain/ai/overview-insights-prompt-shared";
import type { OverviewFact } from "@/lib/captain/ai/overview-insights-shared";

const base = { scopeKey: "all", href: "/budget/spend", labels: {} };
const FACTS: OverviewFact[] = [
  {
    ...base,
    id: "cat-00000001",
    kind: "category_over_plan",
    anchor: "cashflow",
    values: { amount: 120 },
    labels: { categoryKey: "groceries" },
    period: { year: 2026, month: 9 },
  },
  {
    ...base,
    id: "cat-00000009",
    kind: "category_over_plan",
    anchor: "cashflow",
    values: { amount: 50 },
    labels: { customCategory: "Tom Hobby" },
    period: { year: 2026, month: 9 },
  },
  {
    ...base,
    id: "sub-00000002",
    kind: "subscriptions_yearly",
    anchor: "contracts",
    values: { amount: 240 },
  },
  {
    ...base,
    id: "pri-00000003",
    kind: "price_move_30d",
    anchor: "allocation",
    values: { amount: -13674.72 },
    labels: { positionName: "Strategy" },
  },
];

const options = {
  currency: "EUR",
  formatLocale: "de-DE",
  builtInCategoryLabel: (key: string) =>
    key === "groceries" ? "Lebensmittel" : null,
};

describe("overview phrasing payload", () => {
  it("sends only id, kind, built-in label, month and the finished number", () => {
    const items = buildOverviewPhrasingItems(FACTS, options);
    expect(items.map((item) => item.id)).toEqual([
      "cat-00000001",
      "sub-00000002",
    ]);
    for (const item of items) {
      expect(Object.keys(item).sort()).toEqual(
        expect.arrayContaining(["id", "kind", "number"]),
      );
      for (const key of Object.keys(item)) {
        expect(["id", "kind", "number", "category", "month"]).toContain(key);
      }
    }
    expect(items[0]).toMatchObject({
      category: "Lebensmittel",
      month: "September",
    });
    const prompt = overviewPhrasingUserPrompt(items, "de");
    expect(prompt).not.toContain("Tom");
    expect(prompt).not.toContain("Hobby");
    expect(prompt).not.toContain("Strategy");
    expect(prompt).not.toMatch(/DE\d{2}|IBAN|href|scope/i);
  });

  it("sends habit facts as numbers and a built-in category, never a payee or title", () => {
    const habit: OverviewFact[] = [
      {
        ...base,
        id: "wee-00000004",
        kind: "week_spend_composition",
        anchor: "cashflow",
        values: { pct: -84.7, left: 2, entered: 1 },
      },
      {
        ...base,
        id: "cat-00000005",
        kind: "category_pace_soft_cap",
        anchor: "cashflow",
        values: { amount: 80 },
        labels: { categoryKey: "groceries" },
      },
      {
        ...base,
        id: "con-00000006",
        kind: "contracts_due_cluster",
        anchor: "contracts",
        values: { amount: 140, due: 2, days: 14 },
      },
    ];
    const items = buildOverviewPhrasingItems(habit, options);
    const prompt = overviewPhrasingUserPrompt(items, "en");
    expect(items.map((item) => item.kind)).toEqual([
      "category_pace_soft_cap",
      "contracts_due_cluster",
    ]);
    expect(items[0]).toMatchObject({ category: "Lebensmittel" });
    expect(items[0]).not.toHaveProperty("month");
    expect(prompt).not.toMatch(/payee|Netflix|REWE|Allianz|title/i);
    expect(prompt).not.toContain("left");
    for (const item of items) {
      for (const key of Object.keys(item)) {
        expect(["id", "kind", "number", "category", "month"]).toContain(key);
      }
    }
  });

  it("system prompts carry the rules in DE and EN", () => {
    const de = overviewPhrasingSystemPrompt("de");
    expect(de).toMatch(/höchstens 120 Zeichen/);
    expect(de).toMatch(/dein, deine/);
    expect(de).toMatch(/solltest, empfehlen, absetzbar, zu viel/);
    const en = overviewPhrasingSystemPrompt("en");
    expect(en).toMatch(/at most 120 characters/);
    expect(en).toMatch(/"your"/);
    expect(en).toMatch(/should, recommend, deductible, too much/);
  });
});
