import { describe, expect, it } from "vitest";

import type { OverviewFact } from "@/lib/captain/ai/overview-insights-shared";
import {
  applyOverviewStateAction,
  deriveOverviewInsights,
  firstLineAnchor,
  OVERVIEW_FACT_HIDE_MS,
  type OverviewStateMap,
  overviewFactStatus,
} from "@/lib/captain/ai/overview-insights-state-shared";
import { NOTICE_HINT_DISMISS_MS } from "@/lib/captain/notices/notices-shared";

const NOW = Date.UTC(2026, 9, 8, 10, 0, 0);
const DAY = 24 * 60 * 60 * 1000;

function fact(
  id: string,
  kind: OverviewFact["kind"],
  anchor: OverviewFact["anchor"],
): OverviewFact {
  return {
    id,
    kind,
    anchor,
    scopeKey: "me",
    values: {},
    labels: {},
    href: "/",
  };
}

const FACTS: OverviewFact[] = [
  fact("cat-00000001", "category_over_plan", "cashflow"),
  fact("sub-00000002", "subscriptions_yearly", "contracts"),
  fact("pri-00000003", "price_move_30d", "allocation"),
];

describe("overview fact state", () => {
  it("hides for 14 days, the same as notice hints", () => {
    expect(OVERVIEW_FACT_HIDE_MS).toBe(NOTICE_HINT_DISMISS_MS);
    expect(OVERVIEW_FACT_HIDE_MS).toBe(14 * DAY);
  });

  it("active facts populate both inline lines and the bell inbox", () => {
    let states: OverviewStateMap = {};
    let view = deriveOverviewInsights(FACTS, states, NOW);
    expect(view.open).toHaveLength(3);
    expect(view.inbox).toHaveLength(3);
    expect(view.lineByAnchor.cashflow?.id).toBe("cat-00000001");
    expect(view.lineByAnchor.contracts?.id).toBe("sub-00000002");
    expect(view.lineByAnchor.allocation?.id).toBe("pri-00000003");
    // Legacy moved rows stay visible in lineByAnchor and inbox until hidden.
    states = applyOverviewStateAction(states, {
      type: "move",
      factId: "cat-00000001",
      nowMs: NOW,
    });
    view = deriveOverviewInsights(FACTS, states, NOW);
    expect(view.open.map((f) => f.id)).toEqual([
      "sub-00000002",
      "pri-00000003",
    ]);
    expect(view.lineByAnchor.cashflow?.id).toBe("cat-00000001");
    expect(view.inbox).toHaveLength(3);
  });

  it("hide → gone everywhere for 14 days, back after; a new id is a new fact", () => {
    const states = applyOverviewStateAction(
      {},
      { type: "hide", factId: "pri-00000003", nowMs: NOW },
    );
    const during = deriveOverviewInsights(FACTS, states, NOW + 13 * DAY);
    expect(during.inbox.map((f) => f.id)).not.toContain("pri-00000003");
    expect(during.lineByAnchor.allocation).toBeUndefined();
    expect(overviewFactStatus(states["pri-00000003"], NOW + 15 * DAY)).toBe(
      "open",
    );
    // New number → new id → shown again even while the old one is hidden.
    const changed = [
      ...FACTS.slice(0, 2),
      fact("pri-0000000f", "price_move_30d", "allocation"),
    ];
    expect(
      deriveOverviewInsights(changed, states, NOW + DAY).open.map((f) => f.id),
    ).toContain("pri-0000000f");
  });

  it("hiding a line removes it from lineByAnchor and inbox", () => {
    const states = applyOverviewStateAction(
      {},
      { type: "hide", factId: "cat-00000001", nowMs: NOW },
    );
    const view = deriveOverviewInsights(FACTS, states, NOW);
    expect(view.inbox.map((f) => f.id)).toEqual([
      "sub-00000002",
      "pri-00000003",
    ]);
    expect(view.lineByAnchor.cashflow).toBeUndefined();
    expect(firstLineAnchor(view, ["allocation", "cashflow", "contracts"])).toBe(
      "allocation",
    );
    expect(firstLineAnchor(view, ["cashflow", "contracts", "allocation"])).toBe(
      "contracts",
    );
    // Optional filter (T3 note goes under the first *phrased* line only).
    expect(
      firstLineAnchor(
        view,
        ["allocation", "cashflow", "contracts"],
        (fact) => fact.id === "sub-00000002",
      ),
    ).toBe("contracts");
    expect(
      firstLineAnchor(view, ["allocation", "contracts"], () => false),
    ).toBeNull();
  });

  it("seen sets first_seen_at once; move keeps the first move time", () => {
    let states = applyOverviewStateAction(
      {},
      { type: "seen", factIds: ["cat-00000001"], nowMs: NOW },
    );
    states = applyOverviewStateAction(states, {
      type: "seen",
      factIds: ["cat-00000001"],
      nowMs: NOW + DAY,
    });
    expect(states["cat-00000001"]?.firstSeenAt).toBe(
      new Date(NOW).toISOString(),
    );
    states = applyOverviewStateAction(states, {
      type: "move",
      factId: "cat-00000001",
      nowMs: NOW + DAY,
    });
    states = applyOverviewStateAction(states, {
      type: "move",
      factId: "cat-00000001",
      nowMs: NOW + 2 * DAY,
    });
    expect(states["cat-00000001"]?.movedAt).toBe(
      new Date(NOW + DAY).toISOString(),
    );
  });
});
