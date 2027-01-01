/** @vitest-environment happy-dom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BudgetDraftFromActualsPanel } from "@/components/captain/budget/budget-draft-from-actuals-panel";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import en from "@/messages/en.json";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/providers/captain-contracts-provider", () => ({
  useCaptainContracts: () => ({ contractsEnabled: false }),
}));
vi.mock("@/hooks/use-format-locale", () => ({
  useFormatLocale: () => "en-GB",
}));
vi.mock(
  "@/components/captain/budget/budget-draft-from-actuals-preview",
  () => ({ BudgetDraftFromActualsPreview: () => null }),
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const groceries = (year: number, month: number): BudgetEntryRow => ({
  id: `${year}-${month}`,
  year,
  month,
  category: "Groceries",
  flow: "expense",
  entryKind: "variable",
  recurrence: null,
  planned: 0,
  actual: 300,
  variance: 300,
  notes: null,
});

describe("what the plan draft is based on", () => {
  let root: Root;
  let host: HTMLElement;
  beforeEach(() => {
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
  });

  async function open(rows: BudgetEntryRow[]) {
    await act(async () =>
      root.render(
        <QueryClientProvider client={new QueryClient()}>
          <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
            <BudgetDraftFromActualsPanel
              embedded
              year={2027}
              onYearChange={() => {}}
              rows={rows}
              currentYear={2027}
              currentMonth={1}
              onApplied={() => {}}
            />
          </NextIntlClientProvider>
        </QueryClientProvider>,
      ),
    );
    const note = host.querySelector('[data-testid="budget-draft-basis"]');
    if (!note) throw new Error("no note");
    return note;
  }

  it("says how many months it has, and never blocks the draft", async () => {
    const note = await open([9, 10, 11, 12].map((m) => groceries(2026, m)));
    expect(note.textContent).toContain("Based on 4 of 12 months");
    expect(note.textContent).toContain("Yearly costs");
    expect(note.querySelector("a")?.getAttribute("href")).toBe(
      "/budget/spend?import=1",
    );
    const apply = [...host.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Apply to forecast"),
    );
    expect(apply?.disabled).toBe(false);
  });

  it("only confirms a full year", async () => {
    const note = await open(
      Array.from({ length: 12 }, (_, i) => groceries(2026, i + 1)),
    );
    expect(note.textContent).toContain("Based on a full year");
    expect(note.textContent).not.toContain("Yearly costs");
    expect(note.querySelector("a")).toBeNull();
  });

  it("names the running month when there is nothing else", async () => {
    const note = await open([groceries(2027, 1)]);
    expect(note.textContent).toContain("Based on this month only");
  });
});
