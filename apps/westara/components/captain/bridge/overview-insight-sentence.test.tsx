/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import {
  OverviewInsightSentence,
  useOverviewAskSentence,
} from "@/components/captain/bridge/overview-insight-sentence";
import type { OverviewFact } from "@/lib/captain/ai/overview-insights-shared";
import { writeBridgeWealthAmountsHidden } from "@/lib/captain/bridge/bridge-wealth-privacy-shared";
import type { OverviewInsightDisplay } from "@/lib/captain/bridge/overview-insights-payload-shared";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const messages = JSON.parse(
  readFileSync(path.resolve(__dirname, "../../../messages/en.json"), "utf8"),
) as Record<string, unknown>;

const fact: OverviewFact = {
  id: "week",
  kind: "week_spend_composition",
  scopeKey: "me",
  values: { pct: 18, move: -42.5, move2: 12.4 },
  labels: {},
  href: "/budget",
  anchor: "cashflow",
};

const display: OverviewInsightDisplay = {
  number: "18%",
  category: "Groceries",
  category2: "Transport",
  move: "−42,50 €",
  move2: "+12,40 €",
};

function AskText({
  item,
  insightDisplay,
}: {
  item: OverviewFact;
  insightDisplay: OverviewInsightDisplay;
}) {
  const ask = useOverviewAskSentence();
  return <span data-ask="">{ask(item, insightDisplay)}</span>;
}

const roots: Root[] = [];

function mount(
  hidden: boolean,
  item: OverviewFact = fact,
  insightDisplay: OverviewInsightDisplay = display,
): HTMLDivElement {
  writeBridgeWealthAmountsHidden(hidden);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  roots.push(root);
  act(() => {
    root.render(
      <NextIntlClientProvider
        locale="en"
        messages={messages}
        timeZone="Europe/Berlin"
      >
        <OverviewInsightSentence fact={item} display={insightDisplay} />
        <AskText item={item} insightDisplay={insightDisplay} />
      </NextIntlClientProvider>,
    );
  });
  return host;
}

afterEach(() => {
  for (const root of roots) act(() => root.unmount());
  roots.length = 0;
  document.body.replaceChildren();
  writeBridgeWealthAmountsHidden(false);
});

describe("OverviewInsightSentence week spend", () => {
  it("says the change once, with more, and no repeated comparison", () => {
    const host = mount(false);
    expect(host.querySelector("[data-ask]")?.textContent).toBe(
      "Spending was 18% more this week than last week, mainly Groceries -42,50 € and Transport +12,40 €.",
    );
  });

  it("says less when spending went down", () => {
    const lessFact: OverviewFact = {
      ...fact,
      values: { pct: -12, move: -42.5 },
    };
    const lessDisplay: OverviewInsightDisplay = {
      ...display,
      number: "12%",
    };
    const host = mount(false, lessFact, lessDisplay);
    const ask = host.querySelector("[data-ask]")?.textContent ?? "";
    expect(ask).toContain("12% less this week than last week");
    expect(ask).not.toContain("more");
  });

  it("shows the euro changes when amounts are visible", () => {
    const host = mount(false);
    const text = host.textContent ?? "";
    expect(text).toContain("42,50");
    expect(text).toContain("12,40");
    expect(text).toContain("Groceries");
    expect(host.querySelector("[data-ask]")?.textContent).toContain("42,50");
  });

  it("hides the euro changes when amounts are hidden", () => {
    const host = mount(true);
    const sentence = host.querySelector("span:not([data-ask])");
    const ask = host.querySelector("[data-ask]")?.textContent ?? "";
    const visible = sentence?.textContent ?? "";
    expect(visible).toContain("Groceries");
    expect(visible).toContain("Transport");
    expect(visible).not.toContain("42,50");
    expect(visible).not.toContain("12,40");
    expect(visible).not.toContain("18%");
    expect(ask).not.toContain("42,50");
    expect(ask).not.toContain("12,40");
    expect(ask).not.toContain("18%");
    expect(ask).toContain("••••");
  });
});
