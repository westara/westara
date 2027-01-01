import { readFileSync } from "node:fs";
import path from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { SavingsGoalCard } from "@/lib/captain/budget/savings-goals-shared";

import { SavingsGoalsClient } from "./savings-goals-client";

vi.mock("next/navigation", () => ({
  usePathname: () => "/budget/goals",
  useRouter: () => ({
    push: () => undefined,
    refresh: () => undefined,
    replace: () => undefined,
  }),
  useSearchParams: () => new URLSearchParams(),
}));

const messages = JSON.parse(
  readFileSync(
    path.join(path.resolve(__dirname, "../../.."), "messages", "de.json"),
    "utf8",
  ),
);

const goal: SavingsGoalCard = {
  id: "g1",
  name: "test",
  target: 2_234_234,
  currency: "EUR",
  targetDate: "2027-04-01",
  current: 0.1,
  percent: 0,
  status: "on_track",
  perMonth: 558_559,
  lump: null,
  accountIds: ["a"],
  accountLabels: ["Sparkonto"],
  sharing: null,
  balanceIncomplete: false,
};

function render(card: SavingsGoalCard = goal): string {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider
        locale="de"
        messages={messages}
        timeZone="Europe/Berlin"
      >
        <SavingsGoalsClient
          goals={[card]}
          pots={[]}
          currency="EUR"
          canWrite={false}
          limit={20}
          count={1}
          limitReason="cap"
        />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

function renderEmpty(canWrite = true): string {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider
        locale="de"
        messages={messages}
        timeZone="Europe/Berlin"
      >
        <SavingsGoalsClient
          goals={[]}
          pots={[]}
          currency="EUR"
          canWrite={canWrite}
          limit={1}
          count={0}
          limitReason="upgrade"
        />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("SavingsGoalsClient copy", () => {
  it("says which other goal counts the same money", () => {
    const sharing = { count: 1, goal: "uk", whole: true };
    expect(render({ ...goal, sharing })).toContain(
      "Dieses Geld zählt auch für das Ziel „uk“",
    );
    expect(
      render({ ...goal, sharing: { ...sharing, count: 3, whole: false } }),
    ).toContain("Ein Teil davon zählt auch für 3 andere Ziele");
  });

  it("keeps the amount templates instead of printing the key path", () => {
    const html = render();
    expect(html).toContain("von");
    expect(html).toContain("Noch");
    expect(html).toContain("pro Monat");
    expect(html).not.toContain("pages.savingsGoals");
    expect(html).toContain("0,10");
    expect(html).toContain("2.234.234,00");
    expect(html).not.toContain("var(--captain-gold)");
  });

  it("keeps one quiet + Goal pill in the header on every size", () => {
    const html = renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider
          locale="de"
          messages={messages}
          timeZone="Europe/Berlin"
        >
          <SavingsGoalsClient
            goals={[goal]}
            pots={[]}
            currency="EUR"
            canWrite
            limit={20}
            count={1}
            limitReason="cap"
          />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
    expect(html).not.toContain("savings-goal-add-phone");
    expect(html).toContain('data-testid="savings-goal-add"');
    expect(html).toContain("captain-quiet-outline");
    expect(html).toContain('aria-label="Sparziel anlegen"');
  });

  it("shows the empty picture before the first goal", () => {
    const html = renderEmpty();
    expect(html).toContain('data-illustration="no-goals"');
    expect(html).toContain("Noch kein Sparziel");
    expect(html).toContain("Der Ring zeigt");
    expect(html).toContain("savings-goal-empty-add");
    expect(renderEmpty(false)).not.toContain("savings-goal-empty-add");
  });

  it("names one pot and links it to that account", () => {
    const html = render({
      ...goal,
      pots: [
        {
          id: "a",
          name: "Sparkonto",
          balance: 0.1,
          href: "/budget/spend?month=all&accountId=a",
        },
      ],
    });
    expect(html).toContain("savings-goal-pot");
    expect(html).toContain("/budget/spend?month=all&amp;accountId=a");
    expect(html).toContain("Sparkonto");
    expect(html).not.toContain("Sparkonto ");
  });

  it("shows each pot balance when a goal uses more than one account", () => {
    const html = render({
      ...goal,
      accountLabels: ["Tagesgeld", "Festgeld"],
      pots: [
        {
          id: "cash",
          name: "Tagesgeld",
          balance: 8000,
          href: "/budget/spend?month=all&accountId=cash",
        },
        {
          id: "depot",
          name: "Festgeld",
          balance: 4800,
          href: "/log?accountId=depot",
        },
      ],
    });
    expect(html).toContain("8.000,00");
    expect(html).toContain("4.800,00");
    expect(html).toContain("/log?accountId=depot");
  });

  it("draws the date tick when today is partway to the target", () => {
    const html = render({ ...goal, percent: 40, pacePercent: 25 });
    expect(html).toContain('data-testid="savings-goal-pace-tick"');
  });

  it("draws the gold arc once progress is above zero", () => {
    const html = render({ ...goal, percent: 65, current: 1_000 });
    expect(html).toContain("var(--captain-gold)");
  });
});
