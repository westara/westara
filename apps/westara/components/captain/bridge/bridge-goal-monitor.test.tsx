import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { BridgeGoalMonitor } from "@/components/captain/bridge/bridge-goal-monitor";
import type { SavingsGoalCard } from "@/lib/captain/budget/savings-goals-shared";

const messages = JSON.parse(
  readFileSync(
    path.join(path.resolve(__dirname, "../../.."), "messages", "de.json"),
    "utf8",
  ),
);

function goal(overrides: Partial<SavingsGoalCard> = {}): SavingsGoalCard {
  return {
    id: "g1",
    name: "Notgroschen",
    target: 20000,
    currency: "EUR",
    targetDate: "2027-03-01",
    current: 12800,
    percent: 64,
    status: "on_track",
    perMonth: 1200,
    lump: null,
    accountIds: ["a1"],
    accountLabels: ["Tagesgeld"],
    sharedCount: null,
    balanceIncomplete: false,
    ...overrides,
  };
}

function render(goals: SavingsGoalCard[], person: string | null = null) {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale="de"
      messages={messages}
      timeZone="Europe/Berlin"
    >
      <BridgeGoalMonitor goals={goals} person={person} />
    </NextIntlClientProvider>,
  );
}

describe("BridgeGoalMonitor", () => {
  it("draws an open goal as a gold ring with the gap under the percent", () => {
    const html = render([goal()]);
    expect(html).toContain("bridge-goal-monitor");
    expect(html).toContain("bridge-chapter--goals");
    expect(html).toContain("Notgroschen");
    expect(html).toContain("Sparziele");
    expect(html).toContain("64\u00a0%");
    expect(html).toContain("12.800,00");
    expect(html).toContain("20.000,00");
    expect(html).toContain("7.200,00");
    expect(html).toContain("Noch ");
    expect(html).not.toContain("pro Monat");
    expect(html).toContain("var(--captain-gold)");
    expect(html).toContain('href="/budget/goals"');
    expect(html).toContain('data-count="1"');
    expect(html).not.toContain("bridge-goal-monitor-all");
    expect(html).not.toContain("captain-kpi-meter");
    expect(html).not.toContain("var(--captain-positive)");
  });

  it("marks a reached goal in green and skips the remaining pill", () => {
    const html = render([
      goal({ status: "reached", percent: 100, current: 20000, perMonth: null }),
    ]);
    expect(html).toContain("Ziel erreicht");
    expect(html).toContain("bridge-goal-monitor__pill--met");
    expect(html).toContain("var(--captain-positive)");
    expect(html).not.toContain("bridge-goal-monitor__pill--left");
    expect(html).not.toContain("var(--captain-gold)");
  });

  it("mutes a missed date and keeps the person filter on the ring", () => {
    const html = render(
      [
        goal({
          status: "date_passed",
          percent: 40,
          perMonth: null,
          lump: null,
        }),
      ],
      "sam",
    );
    expect(html).toContain("Datum vorbei");
    expect(html).toContain("var(--muted-foreground)");
    expect(html).toContain("person=sam");
    expect(html).not.toContain("bridge-goal-monitor__pill--left");
    expect(html).not.toContain("bridge-goal-monitor-all");
  });

  it("shows three rings and links Alle when another goal exists", () => {
    const html = render([
      goal({ id: "a", name: "Alpha" }),
      goal({ id: "b", name: "Beta", targetDate: "2027-04-01" }),
      goal({ id: "c", name: "Gamma", targetDate: "2027-05-01" }),
      goal({ id: "d", name: "Delta", targetDate: "2027-06-01" }),
    ]);
    expect(html).toContain("Alpha");
    expect(html).toContain("Beta");
    expect(html).toContain("Gamma");
    expect(html).not.toContain("Delta");
    expect(html).toContain('data-count="3"');
    expect(html).toContain("bridge-goal-monitor-all");
    expect(html).toContain("Alle");
  });
});
