/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useOverviewInsights } from "@/hooks/use-overview-insights";
import type { OverviewInsightsPayload } from "@/lib/captain/bridge/overview-insights-payload-shared";
import { resetOverviewInsightsStoreForTests } from "@/lib/captain/bridge/overview-insights-store";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const payload: OverviewInsightsPayload = {
  scopeKey: "all",
  facts: [
    {
      id: "cat-04df1e98",
      kind: "category_over_plan",
      scopeKey: "all",
      values: { over: 120 },
      labels: { categoryKey: "groceries" },
      href: "/budget/spend",
      anchor: "cashflow",
    },
  ],
  states: [],
  display: { "cat-04df1e98": { number: "120" } },
  fingerprint: "fp",
  freshness: null,
  anchorOrder: ["cashflow"],
  timeZone: "Europe/Berlin",
  nowMs: Date.parse("2026-10-19T08:00:00.000Z"),
};

function Probe({ action }: { action: "move" | "hide" }) {
  const { view, move, hide } = useOverviewInsights(payload);
  return createElement(
    "button",
    {
      type: "button",
      onClick: () => {
        const id = view.inbox[0]?.id;
        if (!id) return;
        if (action === "hide") hide(id);
        else move(id);
      },
    },
    action === "hide" ? String(view.inbox.length) : String(view.open.length),
  );
}

describe("useOverviewInsights", () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeEach(() => {
    resetOverviewInsightsStoreForTests();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true })),
    );
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    resetOverviewInsightsStoreForTests();
    vi.unstubAllGlobals();
  });

  it("hides a fact before the page seed effect fills the store", () => {
    act(() => {
      root.render(createElement(Probe, { action: "hide" }));
    });
    const button = host.querySelector("button");
    expect(button?.textContent).toBe("1");
    act(() => {
      button?.click();
    });
    expect(button?.textContent).toBe("0");
  });

  it("moves a fact before the page seed effect fills the store", () => {
    act(() => {
      root.render(createElement(Probe, { action: "move" }));
    });
    const button = host.querySelector("button");
    expect(button?.textContent).toBe("1");
    act(() => {
      button?.click();
    });
    expect(button?.textContent).toBe("0");
  });
});
