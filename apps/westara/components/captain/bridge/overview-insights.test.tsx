/**
 * Übersicht insight components (P3): inline B1 lines and Hinweise bell inbox.
 * Static markup only (no jsdom in the repo); browser checks live in
 * `e2e/overview-insights.spec.ts`. Synthetic household Mara + Tom.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { formatOverviewFactNumber } from "@/lib/captain/ai/overview-insights-copy-shared";
import {
  buildOverviewFacts,
  type OverviewFact,
} from "@/lib/captain/ai/overview-insights-shared";
import {
  deriveOverviewInsights,
  type OverviewFactState,
  overviewStateMapFromRows,
} from "@/lib/captain/ai/overview-insights-state-shared";
import type { OverviewInsightsPayload } from "@/lib/captain/bridge/overview-insights-payload-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";

const appRoot = path.resolve(__dirname, "../../..");
const de = JSON.parse(
  readFileSync(path.join(appRoot, "messages", "de.json"), "utf8"),
) as Record<string, unknown>;

function lookup(ns: string, key: string): string {
  let node: unknown = de[ns];
  for (const part of key.split(".")) {
    node = (node as Record<string, unknown> | undefined)?.[part];
  }
  return typeof node === "string" ? node : `${ns}.${key}`;
}

vi.mock("next-intl", () => ({
  useLocale: () => "de",
  useTranslations: (ns: string) => {
    const t = (key: string, values?: Record<string, unknown>) =>
      lookup(ns, key).replace(/\{(\w+)\}/g, (_m, name: string) =>
        values && name in values ? String(values[name]) : `{${name}}`,
      );
    t.has = () => true;
    return t;
  },
}));

const privacy = vi.hoisted(() => ({ hidden: false }));
vi.mock("@/hooks/use-bridge-wealth-privacy", () => ({
  useBridgeWealthAmountsHidden: () => [privacy.hidden, () => undefined],
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/bridge" }));

import { OverviewInsightLine } from "@/components/captain/bridge/overview-insight-line";
import { OverviewInsightsAiFooter } from "@/components/captain/bridge/overview-insights-ai-footer";
import {
  OverviewInsightsInboxView,
  overviewBellCount,
} from "@/components/captain/bridge/overview-insights-bell";

const MARA = "00000000-0000-4000-8000-00000000000a";
const NOW = Date.UTC(2026, 9, 8, 10, 0, 0);

const AI_SHORT = lookup("aiShared", "aiShortLine");
const COMPUTED_SHORT = lookup("aiShared", "computedShortLine");
const AI_TAG_ARIA = lookup("aiShared", "aiTagAria");
const COMPACT_LINE = lookup("aiShared", "compactLine");

function budgetRow(planned: number, actual: number): BudgetEntryRow {
  return {
    id: "row-1",
    year: 2026,
    month: 9,
    category: "Groceries",
    flow: "expense",
    entryKind: "variable",
    recurrence: null,
    planned,
    actual,
    variance: actual - planned,
    notes: null,
    userId: MARA,
  };
}

function facts(): OverviewFact[] {
  return buildOverviewFacts({
    personFilter: { kind: "all" },
    today: { year: 2026, month: 10 },
    availableAnchors: ["allocation", "cashflow", "contracts"],
    budgetRows: [budgetRow(400, 520)],
    scopeUserIds: [MARA],
    contractsEnabled: true,
    todayIso: "2026-10-08",
    contracts: [
      {
        kind: "streaming",
        category: "Subscriptions",
        status: "active",
        cadence: "monthly",
        lastSeenBase: 10,
        userId: MARA,
      },
    ],
    holdings: [
      {
        kind: "holding",
        value: 6000,
        name: "Tesla",
        change30dPct: -20,
        href: "/fleet?highlight=TSLA",
      },
      { kind: "holding", value: 4000, name: "Amazon", change30dPct: -1 },
    ],
  });
}

function payload(
  options: { phrased?: boolean; states?: OverviewFactState[] } = {},
): OverviewInsightsPayload {
  const list = facts();
  const display: OverviewInsightsPayload["display"] = {};
  for (const fact of list) {
    const number = formatOverviewFactNumber(fact, {
      currency: "EUR",
      formatLocale: "de-DE",
    });
    display[fact.id] = {
      number,
      ...(fact.kind === "category_over_plan"
        ? { category: "Lebensmittel", month: "September" }
        : {}),
      ...(fact.labels.positionName
        ? { positionName: fact.labels.positionName }
        : {}),
      ...(options.phrased
        ? { phrased: `Der Plan wurde um ${number} überschritten.` }
        : {}),
    };
  }
  return {
    scopeKey: "all",
    facts: list,
    states: options.states ?? [],
    display,
    fingerprint: "abcd1234",
    freshness: "02.10.",
    anchorOrder: ["allocation", "cashflow", "contracts"],
    timeZone: "Europe/Berlin",
    nowMs: NOW,
  };
}

function state(
  factId: string,
  patch: Partial<OverviewFactState>,
): OverviewFactState {
  return {
    factId,
    firstSeenAt: new Date(NOW).toISOString(),
    movedAt: null,
    hiddenUntil: null,
    ...patch,
  };
}

const moved = (id: string) =>
  state(id, { movedAt: new Date(NOW - 1000).toISOString() });
const hidden = (id: string) =>
  state(id, { hiddenUntil: new Date(NOW + 86_400_000).toISOString() });

function footer(p: OverviewInsightsPayload): string {
  return renderToStaticMarkup(
    createElement(OverviewInsightsAiFooter, { payload: p }),
  );
}

function lines(p: OverviewInsightsPayload): string {
  return (["allocation", "cashflow", "contracts"] as const)
    .map((anchor) =>
      renderToStaticMarkup(
        createElement(OverviewInsightLine, { payload: p, anchor }),
      ),
    )
    .join("");
}

function inbox(p: OverviewInsightsPayload): string {
  const states = overviewStateMapFromRows(p.states);
  return renderToStaticMarkup(
    createElement(OverviewInsightsInboxView, {
      payload: p,
      view: deriveOverviewInsights(p.facts, states, p.nowMs),
      states,
      onHide: () => undefined,
      nowMs: NOW,
    }),
  );
}

const count = (html: string, needle: string) => html.split(needle).length - 1;

beforeEach(() => {
  privacy.hidden = false;
});

describe("OverviewInsightLine (B1)", () => {
  it("renders active facts directly under their anchor and hides dismissed ones", () => {
    const p = payload();
    const initial = lines(p);
    expect(count(initial, 'data-slot="overview-insight-line"')).toBe(3);
    expect(initial).toContain('data-anchor="allocation"');
    expect(initial).toContain('data-anchor="cashflow"');
    expect(initial).toContain('data-anchor="contracts"');
    expect(initial).toContain("Tesla ist die größte Kursbewegung in 30 Tagen");
    expect(count(initial, 'aria-label="Ausblenden"')).toBe(3);
    expect(initial).toContain(">Ausgaben<");
    expect(initial).toContain(">Verträge<");
    expect(initial).toContain(">Finanzwerte<");
    expect(initial).toContain('data-slot="overview-number"');
    expect(initial).toMatch(/120,00/);

    const [first] = p.facts;
    const afterHide = lines({ ...p, states: [hidden(first?.id ?? "")] });
    expect(count(afterHide, 'data-slot="overview-insight-line"')).toBe(2);
    expect(afterHide).not.toContain('data-anchor="cashflow"');

    const allHidden = lines({
      ...p,
      states: p.facts.map((fact) => hidden(fact.id)),
    });
    expect(allHidden).toBe("");
  });

  it("keeps legacy moved facts visible until hidden", () => {
    const p = payload();
    const html = lines({
      ...p,
      states: p.facts.map((fact) => moved(fact.id)),
    });
    expect(count(html, 'data-slot="overview-insight-line"')).toBe(3);
  });

  it("(a) phrased line carries the chip; template line has none", () => {
    const p = payload({ phrased: true });
    const phrasedHtml = lines(p);
    expect(count(phrasedHtml, `aria-label="${AI_TAG_ARIA}"`)).toBe(3);
    expect(phrasedHtml).toMatch(/<button[^>]*aria-label="[^"]*"[^>]*>/);
    expect(phrasedHtml).not.toMatch(/ title="/);
    const templateHtml = lines(payload());
    expect(templateHtml).not.toContain(`aria-label="${AI_TAG_ARIA}"`);
  });

  it("(c) chip popover carries the full short line; no inline note on B1 lines", () => {
    const p = payload({ phrased: true });
    const lineHtml = lines(p);
    expect(count(lineHtml, 'data-slot="ai-generated-tag"')).toBe(3);
    expect(lineHtml).not.toContain(COMPUTED_SHORT);
    expect(lineHtml).not.toContain('data-slot="ai-generated-note"');
  });

  it("(d) compact footer once when any phrased line is visible, else none", () => {
    expect(footer(payload())).toBe("");
    const openPhrased = payload({ phrased: true });
    expect(
      count(footer(openPhrased), 'data-slot="overview-insights-ai-footer"'),
    ).toBe(1);
    expect(footer(openPhrased)).toContain(COMPACT_LINE.split(" · ")[0]);
    const allHidden = {
      ...openPhrased,
      states: openPhrased.facts.map((fact) => hidden(fact.id)),
    };
    expect(footer(allHidden)).toBe("");
  });

  it("(d) phrased lines are marked, template lines are not", () => {
    const p = payload({ phrased: true });
    expect(count(lines(p), 'data-ai-generated="true"')).toBe(3);
    expect(lines(payload())).not.toContain("data-ai-generated");
  });

  it("masks the number when amounts are hidden", () => {
    const p = payload();
    privacy.hidden = true;
    const html = lines(p);
    expect(html).not.toMatch(/120,00|60,0/);
    expect(html).toContain("••••");
  });

  it("no greeting or first name anywhere", () => {
    const html = lines(payload()) + inbox(payload());
    expect(html).not.toMatch(/Mara|Tom\b|Hallo|Guten (Morgen|Tag|Abend)/);
  });
});

describe("Hinweise bell + inbox (B2)", () => {
  it("badge = active (non-hidden) facts: 3 → 2 → none; legacy moved stay counted", () => {
    const p = payload();
    const ids = p.facts.map((fact) => fact.id);
    const view = (rows: OverviewFactState[]) =>
      deriveOverviewInsights(p.facts, overviewStateMapFromRows(rows), NOW);
    expect(overviewBellCount(view([]))).toBe(3);
    const legacyMoved = view([moved(ids[0] ?? "")]);
    expect(overviewBellCount(legacyMoved)).toBe(3);
    const oneHidden = view([hidden(ids[0] ?? "")]);
    expect(overviewBellCount(oneHidden)).toBe(2);
    expect(oneHidden.inbox).toHaveLength(2);
    const allHidden = view(ids.map((id) => hidden(id)));
    expect(overviewBellCount(allHidden)).toBeNull();
    expect(allHidden.inbox).toHaveLength(0);
  });

  it("lists every non-hidden fact with page · day and a Hide ×", () => {
    const p = payload();
    const [first, second] = p.facts;
    const html = inbox({
      ...p,
      states: [moved(first?.id ?? ""), hidden(second?.id ?? "")],
    });
    expect(count(html, 'data-slot="overview-inbox-row"')).toBe(2);
    expect(html).toContain("Hinweise");
    expect(html).toContain("Ausgaben · heute");
    expect(html).toContain("Finanzwerte · heute");
    expect(count(html, 'aria-label="Ausblenden"')).toBe(2);
    // No footer short line in the bell (Legal §2: once per page, in the card).
    expect(count(html, COMPUTED_SHORT)).toBe(0);
    expect(html).not.toContain("overview-inbox__foot");
  });

  it("inbox day labels follow nowMs (gestern after midnight in Europe/Berlin)", () => {
    const p = payload();
    const factId = p.facts[0]?.id ?? "";
    const seenYesterday = new Date(
      Date.UTC(2026, 9, 7, 10, 0, 0),
    ).toISOString();
    const states = overviewStateMapFromRows([
      state(factId, { firstSeenAt: seenYesterday }),
    ]);
    const view = deriveOverviewInsights(p.facts, states, NOW);
    const html = renderToStaticMarkup(
      createElement(OverviewInsightsInboxView, {
        payload: p,
        view,
        states,
        onHide: () => undefined,
        nowMs: NOW,
      }),
    );
    expect(html).toContain("Ausgaben · gestern");
  });

  it("bell inbox uses live nowMs after hydration", () => {
    const bell = readFileSync(
      path.join(__dirname, "overview-insights-bell.tsx"),
      "utf8",
    );
    expect(bell).toContain("useOverviewInboxNowMs");
  });

  it("empty inbox says so", () => {
    const p = payload();
    const html = inbox({ ...p, states: p.facts.map((f) => hidden(f.id)) });
    expect(html).toContain("Gerade nichts Neues.");
  });

  it("(d) phrased inbox rows are marked; KI tag only for model text", () => {
    const phrased = inbox(payload({ phrased: true }));
    expect(count(phrased, 'data-ai-generated="true"')).toBe(3);
    expect(phrased).toContain(`aria-label="${AI_TAG_ARIA}"`);
    // Chip popover only; the line itself is not printed in the inbox.
    expect(phrased).not.toContain(`>${AI_SHORT}<`);
    const templ = inbox(payload());
    expect(templ).not.toContain("data-ai-generated");
    expect(templ).not.toContain(`aria-label="${AI_TAG_ARIA}"`);
  });

  it("masks inbox numbers when amounts are hidden", () => {
    privacy.hidden = true;
    const html = inbox(payload());
    expect(html).not.toMatch(/120,00|60,0/);
  });
});
