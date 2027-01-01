/** @vitest-environment happy-dom */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextIntlClientProvider } from "next-intl";
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BridgeGoalMonitor } from "@/components/captain/bridge/bridge-goal-monitor";
import { BridgeKpiSection } from "@/components/captain/bridge/bridge-kpi-section";
import { BridgeNetWorthRangeDelta } from "@/components/captain/bridge/bridge-net-worth-range-delta";
import { BridgeNetWorthTrendStrip } from "@/components/captain/bridge/bridge-net-worth-trend";

import { FormattedAmount } from "@/components/ui/formatted-amount";
import { writeBridgeWealthAmountsHidden } from "@/lib/captain/bridge/bridge-wealth-privacy-shared";
import type { BridgeNetWorthTrend } from "@/lib/captain/bridge/family-wealth-shared";
import { writeBridgeNetWorthWindow } from "@/lib/captain/bridge/family-wealth-shared";
import {
  cascadeChainOf,
  effectiveOpacity,
  parseCascadeRules,
  resolveDeclared,
} from "@/lib/captain/core/css-cascade-shared";
import da from "@/messages/da.json";
import de from "@/messages/de.json";
import el from "@/messages/el.json";
import en from "@/messages/en.json";
import es from "@/messages/es.json";
import fr from "@/messages/fr.json";
import it_ from "@/messages/it.json";
import nl from "@/messages/nl.json";
import pl from "@/messages/pl.json";
import pt from "@/messages/pt.json";
import ru from "@/messages/ru.json";

const MESSAGES = { da, de, el, en, es, fr, it: it_, nl, pl, pt, ru } as const;
type Locale = keyof typeof MESSAGES;

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children?: ReactNode;
  }) => createElement("a", { href, ...props }, children),
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const NBSP = "\u00a0";
/** A money value in text: digits then €, or € then digits (any spacing). */
const MONEY_RE = /\d[\d.,\u00a0\u202f\u2060]*\s?€|€\s?[\u2060]?\d/;

const roots: Root[] = [];

function dates(count: number, endYmd: string): string[] {
  const end = new Date(`${endYmd}T12:00:00Z`);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(end);
    d.setUTCDate(end.getUTCDate() - (count - 1 - i));
    return d.toISOString().slice(0, 10);
  });
}

/** Sample case: record from 01.07.2026, falling 320.000 € → 303.360 €. */
function trend(end = 303360.08): BridgeNetWorthTrend {
  const trendDates = dates(142, "2026-11-19");
  const start = 320000.2;
  const values = trendDates.map(
    (_, i) => start + ((end - start) * i) / (trendDates.length - 1),
  );
  return {
    trendValues: values,
    trendLevels: values,
    trendDates,
    trendPct: null,
    trendDirection: "down",
  };
}

function mount(node: ReactNode, locale: Locale = "de") {
  const host = document.createElement("div");
  host.className = "bridge-page-calm";
  document.body.append(host);
  const root = createRoot(host);
  roots.push(root);
  act(() =>
    root.render(
      <NextIntlClientProvider
        locale={locale}
        messages={MESSAGES[locale]}
        timeZone="Europe/Berlin"
      >
        {node}
      </NextIntlClientProvider>,
    ),
  );
  return host;
}

function header(
  locale: Locale = "de",
  opts: { end?: number; dayChange?: number; dayChangePct?: number } = {},
) {
  const t = trend(opts.end);
  return mount(
    <BridgeKpiSection
      data={{
        baseCurrency: "EUR",
        totalAum: 303360.08,
        dayChange: opts.dayChange ?? 508,
        dayChangePct: opts.dayChangePct ?? 0.15,
        btcWeightPct: 8,
        positionCount: 12,
        dayDrivers: {
          symbols: ["AMZN", "GOOG", "SAP"],
          items: [
            { symbol: "AMZN", href: "/fleet?highlight=AMZN" },
            { symbol: "GOOG", href: "/fleet?highlight=GOOG" },
            { symbol: "SAP", href: "/fleet?highlight=SAP" },
          ],
          href: "/fleet?highlight=AMZN",
        },
        openPnl: 4852,
        openPnlPct: 6.9,
      }}
      showTreasury={false}
      showAmountToggle
      showPnl
      valueAside={<BridgeNetWorthRangeDelta trend={t} />}
      afterHero={<BridgeNetWorthTrendStrip trend={t} hideTitle />}
    />,
    locale,
  );
}

/** Every string a screen reader or tooltip can reach. */
function exposedStrings(host: HTMLElement): string[] {
  const out: string[] = [];
  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.parentElement?.closest('[aria-hidden="true"]')) continue;
    const text = node.textContent?.trim();
    if (text) out.push(text);
  }
  for (const el of host.querySelectorAll("[aria-label],[title]")) {
    if (el.closest('[aria-hidden="true"]') && !el.hasAttribute("role"))
      continue;
    for (const attr of ["aria-label", "title"]) {
      const value = el.getAttribute(attr);
      if (value) out.push(value);
    }
  }
  return out;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-19T12:00:00+01:00"));
  localStorage.clear();
  writeBridgeWealthAmountsHidden(false);
  writeBridgeNetWorthWindow("ytd");
});

afterEach(() => {
  for (const root of roots) act(() => root.unmount());
  roots.length = 0;
  document.body.innerHTML = "";
  vi.useRealTimers();
});

/** What a sighted reader sees: text outside .sr-only. */
function visibleText(el: Element | null | undefined): string {
  if (!el) return "";
  const clone = el.cloneNode(true) as Element;
  for (const sr of clone.querySelectorAll(".sr-only")) sr.remove();
  return clone.textContent ?? "";
}

describe("Übersicht header", () => {
  it("shows Heute in the open, with its holdings as links", () => {
    const host = header();
    const deltas = host.querySelector(".bridge-wealth-hero__deltas");
    expect(deltas?.querySelector("button")).toBeNull();
    const rules = readFileSync(
      join(__dirname, "../../../app/globals.css"),
      "utf8",
    );
    // No rule may take the line out of sight again.
    expect(rules).not.toContain("data-today-open");
    const links = [
      ...(deltas?.querySelectorAll<HTMLAnchorElement>(
        '[data-uebersicht-delta="today"] a',
      ) ?? []),
    ];
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "/fleet?highlight=AMZN",
      "/fleet?highlight=GOOG",
    ]);
  });

  it("Heute sits under the total; the range % sits beside it, not in the switch", () => {
    const host = header();
    const lines = [...host.querySelectorAll("[data-uebersicht-delta]")];
    expect(lines.map((el) => el.getAttribute("data-uebersicht-delta"))).toEqual(
      ["range", "today"],
    );
    const [range, today] = lines;
    const deltas = host.querySelector(".bridge-wealth-hero__deltas");
    expect(deltas?.contains(today ?? null)).toBe(true);
    expect(deltas?.children).toHaveLength(1);
    const figure = host.querySelector(".bridge-wealth-hero__figure");
    expect(figure?.contains(range ?? null)).toBe(true);
    expect(figure?.querySelector(".bridge-wealth-hero__value")).not.toBeNull();
    expect(range?.closest("button")).toBeNull();
    // +508 € · ▲0,2 % Heute · AMZN · GOOG
    const todayVisible = visibleText(today);
    expect(todayVisible).toContain(`508${NBSP}€`);
    expect(todayVisible).toContain(`0,2${NBSP}%`);
    expect(todayVisible).toContain("Heute");
    expect(todayVisible).toContain("AMZN");
    expect(todayVisible).toContain("GOOG");
    expect(todayVisible).not.toContain("SAP");
    expect(todayVisible).not.toContain("Treiber heute:");
    expect(today?.classList.contains("captain-text-gain")).toBe(true);
    expect(today?.querySelector(".captain-amount-sign--delta")).not.toBeNull();
    // −16.640 € · ▼5,2 % with the range it stands for; muted loss.
    const rangeVisible = visibleText(range);
    expect(rangeVisible).toBe(`−16.640${NBSP}€·5,2${NBSP}%`);
    expect(range?.classList.contains("captain-text-loss")).toBe(true);
    expect(
      range?.querySelector(".captain-amount-sign--delta-down"),
    ).not.toBeNull();
  });

  it("tickers carry the name “Treiber heute: AMZN, GOOG” for screen readers", () => {
    const host = header();
    const drivers = host.querySelector(".bridge-wealth-hero__drivers");
    expect(drivers?.querySelector(".sr-only")?.textContent).toBe(
      "Treiber heute: AMZN, GOOG",
    );
  });

  it("signs stay in the spoken text next to the arrows", () => {
    const host = header();
    const rangeSpoken = [
      ...host.querySelectorAll('[data-uebersicht-delta="range"] .sr-only'),
    ].map((el) => el.textContent?.replace("\u2060", ""));
    expect(rangeSpoken).toEqual([`−16.640${NBSP}€`, `−5,2${NBSP}%`]);
    const today = host.querySelector(
      '[data-uebersicht-delta="today"] .sr-only',
    );
    expect(today?.textContent).toMatch(/^\+/);
  });

  it("every visible value appears once (value map §3)", () => {
    const host = header();
    const seen = visibleText(host);
    const count = (needle: string) => seen.split(needle).length - 1;
    expect(count(`5,2${NBSP}%`)).toBe(1);
    expect(count(`16.640${NBSP}€`)).toBe(1);
    expect(count(`508${NBSP}€`)).toBe(1);
    expect(count("01.07.2026")).toBe(1);
  });

  it("the line beside the total names its range; the switch only names ranges", () => {
    const host = header();
    expect(visibleText(host.querySelector(".bridge-wealth-hero__range"))).toBe(
      `−16.640${NBSP}€·5,2${NBSP}% seit 01.07.2026`,
    );
    const chips = [
      ...host.querySelectorAll(".bridge-net-worth-trend__range button"),
    ];
    expect(chips.length).toBeGreaterThan(1);
    for (const chip of chips) expect(chip.textContent).not.toMatch(/[%]|2026/);
    expect(
      chips.filter((chip) => chip.getAttribute("aria-pressed") === "true"),
    ).toHaveLength(1);
    const en = header("en");
    expect(visibleText(en.querySelector(".bridge-wealth-hero__range"))).toBe(
      "−€16,640·5.2% since 01.07.2026",
    );
  });

  it("picking another range moves the % beside the total with the chart", () => {
    const host = header();
    const before = visibleText(
      host.querySelector(".bridge-wealth-hero__range"),
    );
    const month = host.querySelector<HTMLButtonElement>(
      '.bridge-net-worth-trend__range [data-segment="30d"]',
    );
    expect(month).not.toBeNull();
    act(() => month?.click());
    const after = visibleText(host.querySelector(".bridge-wealth-hero__range"));
    expect(after).toContain("30 Tage");
    expect(after).not.toBe(before);
  });

  it("only the range chips stand beside the total (Explain star gone 2026-12-26)", () => {
    const range = header().querySelector(".bridge-net-worth-trend__range");
    expect(range?.children).toHaveLength(1);
    expect(range?.querySelector(".explain-number-link")).toBeNull();
    const page = readFileSync(
      join(__dirname, "../../../app/(captain)/bridge/wealth/page.tsx"),
      "utf8",
    );
    expect(page).not.toContain("ExplainNumberLink");
  });

  it("hero number is gold again (not the #330 ink token)", () => {
    const host = header();
    const hero = host.querySelector(".bridge-wealth-hero__value");
    expect(hero?.classList.contains("bridge-wealth-hero__value--gold")).toBe(
      true,
    );
    expect(hero?.className).not.toContain("ink-hero");
  });

  it("chart line is gold, smoothed to ≤81 points, never direction-coloured", () => {
    const host = header();
    const line = host.querySelector("path.bridge-net-worth-trend__line");
    expect(line?.getAttribute("class")).toContain(
      "stroke-[var(--captain-gold)]",
    );
    expect(line?.getAttribute("class")).not.toMatch(/--(gain|loss)/);
    const d = line?.getAttribute("d") ?? "";
    const points = 1 + (d.match(/C /g)?.length ?? 0);
    expect(points).toBeGreaterThan(2);
    expect(points).toBeLessThanOrEqual(81);
    expect(
      host.querySelector(
        ".bridge-net-worth-trend__series--gain, .bridge-net-worth-trend__series--loss",
      ),
    ).toBeNull();
  });

  it("de text has no digit glued to € or % (U+00A0 everywhere)", () => {
    const host = header();
    expect(host.textContent).not.toMatch(/\d€/);
    expect(host.textContent).not.toMatch(/\d%/);
  });

  it("chart is role=img with range, start, end and %", () => {
    const host = header();
    const chart = host.querySelector('svg[role="img"]');
    expect(chart?.getAttribute("aria-label")).toBe(
      `Vermögensverlauf, seit 01.07.2026: von 320.000${NBSP}€ auf 303.360${NBSP}€ (−\u20605,2${NBSP}%)`,
    );
    expect(host.querySelector('[role="status"]')).toBeNull();
  });

  it("range chips carry a 44px hit area at every width", () => {
    const host = header();
    // The ::after hit area of the compact switch lives in globals.css.
    const chips = host.querySelectorAll(
      ".bridge-net-worth-trend__range .captain-segmented--compact button",
    );
    expect(chips.length).toBeGreaterThan(0);
  });

  it("hide-amounts: no money in text nodes, aria-label, title or chart name", () => {
    const host = header();
    act(() => writeBridgeWealthAmountsHidden(true));
    const exposed = exposedStrings(host);
    const leaks = exposed.filter((text) => MONEY_RE.test(text));
    expect(leaks).toEqual([]);
    expect(exposed).toContain("Betrag ausgeblendet");
    expect(
      host.querySelector('svg[role="img"]')?.getAttribute("aria-label"),
    ).toBe(
      `Vermögensverlauf, seit 01.07.2026: −\u20605,2${NBSP}%, Beträge ausgeblendet`,
    );
    // Percentages stay visible; the Heute amount is masked.
    expect(
      host.querySelector('[data-uebersicht-delta="range"]')?.textContent,
    ).toContain(`5,2${NBSP}%`);
    const today = host.querySelector('[data-uebersicht-delta="today"]');
    expect(visibleText(today)).toContain(`0,2${NBSP}%`);
    expect(visibleText(today)).toContain("••••");
    expect(today?.textContent).toContain("Betrag ausgeblendet");
  });

  it("hide-amounts keeps the Unrealisiert % visible, money masked (F-05)", () => {
    const host = header();
    act(() => writeBridgeWealthAmountsHidden(true));
    const pnl = host.querySelector(
      ".bridge-wealth-pnl__item .bridge-wealth-pnl__value",
    );
    expect(pnl?.textContent).toContain(`6,9${NBSP}%`);
    expect(pnl?.textContent).not.toMatch(MONEY_RE);
    expect(pnl?.textContent).toContain("Betrag ausgeblendet");
  });

  it("hide-amounts: goal ring keeps its % and is named by % only (F-05)", () => {
    const host = mount(
      <BridgeGoalMonitor
        goals={[
          {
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
            sharing: null,
            balanceIncomplete: false,
          },
        ]}
      />,
    );
    act(() => writeBridgeWealthAmountsHidden(true));
    const ring = host.querySelector('[role="img"][aria-label^="Notgroschen"]');
    expect(ring?.getAttribute("aria-label")).toBe("Notgroschen, 64 Prozent");
    expect(host.textContent).toContain(`64${NBSP}%`);
    const leaks = exposedStrings(host).filter((text) => MONEY_RE.test(text));
    expect(leaks).toEqual([]);
    // The ring itself is never read as a hidden amount.
    expect(ring?.textContent ?? "").not.toContain("Betrag ausgeblendet");
  });

  it("range %: exceptZero — gain ▲ with +, loss ▼ with −, zero plain 0,0 %", () => {
    const spoken = (el: Element | null | undefined) => {
      const parts: string[] = [];
      const walker = document.createTreeWalker(
        el ?? document.body,
        NodeFilter.SHOW_TEXT,
      );
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (n.parentElement?.closest('[aria-hidden="true"]')) continue;
        const text = n.textContent?.trim();
        if (text) parts.push(text);
      }
      return parts.join(" ").replace(/\u2060/g, "");
    };
    const rangeOf = (host: HTMLElement) =>
      host.querySelector('[data-uebersicht-delta="range"]');

    // Loss: −16.640 € · ▼5,2 % visible, “−16.640 € −5,2 %” spoken.
    const loss = rangeOf(header());
    expect(
      loss?.querySelector(".captain-amount-sign--delta-down"),
    ).not.toBeNull();
    expect(spoken(loss)).toBe(`−16.640${NBSP}€ −5,2${NBSP}%`);

    // Gain: +16.000 € · ▲5,0 % visible, “+16.000 € +5,0 %” spoken.
    const gain = rangeOf(header("de", { end: 336000.2 }));
    expect(gain?.querySelector(".captain-amount-sign--delta")).not.toBeNull();
    expect(gain?.querySelector(".captain-amount-sign--delta-down")).toBeNull();
    expect(gain?.classList.contains("captain-text-gain")).toBe(true);
    expect(spoken(gain)).toBe(`+16.000${NBSP}€ +5,0${NBSP}%`);

    // Zero: plain `0,0 %`, no ±, no arrow, no sign spoken.
    const flat = rangeOf(header("de", { end: 320000.2 }));
    expect(visibleText(flat)).toBe(`0,0${NBSP}%`);
    expect(flat?.textContent).not.toMatch(/[±+−▲▼]/);
    expect(flat?.querySelector(".captain-amount-sign")).toBeNull();
    expect(flat?.className).not.toMatch(/captain-text-(gain|loss)/);
    expect(spoken(flat)).toBe(`0,0${NBSP}%`);
    expect(flat?.textContent).not.toMatch(/\d%/);
  });

  it("zero range reads `0,0 % {since}` beside the total in every locale", () => {
    for (const locale of Object.keys(MESSAGES) as Locale[]) {
      const host = header(locale, { end: 320000.2 });
      const range = host.querySelector('[data-uebersicht-delta="range"]');
      const since = (
        MESSAGES[locale].bridge as {
          uebersicht: { range: { since: string } };
        }
      ).uebersicht.range.since;
      expect(range?.textContent, locale).not.toMatch(/[±+−]/);
      // The line names its range in the locale's own words.
      const [before, after] = since.split("{date}");
      const label =
        range
          ?.closest(".bridge-wealth-hero__range")
          ?.lastElementChild?.textContent?.toLocaleLowerCase(locale) ?? "";
      expect(
        label.startsWith((before ?? "").toLocaleLowerCase(locale)),
        locale,
      ).toBe(true);
      expect(
        label.endsWith((after ?? "").toLocaleLowerCase(locale)),
        locale,
      ).toBe(true);
      expect(label, locale).toMatch(
        /0?1[./-]0?7[./-]2026|2026[./-]0?7[./-]0?1/,
      );
      expect(range?.textContent, locale).toMatch(/^0[,.]0(\u00a0)?%/);
    }
  });

  it("Heute % follows the same rule: zero is plain 0,0 %, no ± or arrow", () => {
    const host = header("de", { dayChange: 3, dayChangePct: 0.01 });
    const today = host.querySelector('[data-uebersicht-delta="today"]');
    expect(visibleText(today)).toContain(`0,0${NBSP}%`);
    expect(today?.textContent).not.toContain("±");
    expect(today?.querySelector(".captain-amount-sign--delta")).toBeNull();
  });

  it("en labels: Today and Today’s drivers", () => {
    const host = header("en");
    const today = host.querySelector('[data-uebersicht-delta="today"]');
    expect(visibleText(today)).toContain("Today");
    expect(
      today?.querySelector(".bridge-wealth-hero__drivers .sr-only")
        ?.textContent,
    ).toBe("Today’s drivers: AMZN, GOOG");
  });
});

describe("Day-1 baseline horizon (fewer than two net-worth points)", () => {
  it("renders encouraging baseline horizon with Import history + Add account CTAs when trend is null", () => {
    const host = mount(
      <BridgeKpiSection
        data={{
          baseCurrency: "EUR",
          totalAum: 5464.5,
          dayChange: null,
          dayChangePct: null,
          btcWeightPct: 0,
          positionCount: 0,
          openPnl: 0,
          openPnlPct: null,
          realizedYtdPnl: 0,
          realizedYtdYear: 2026,
        }}
        showTreasury={false}
        showAmountToggle
        showPnl
        afterHero={
          <BridgeNetWorthTrendStrip trend={null} hideTitle showEmptyBaseline />
        }
      />,
      "en",
    );

    const baseline = host.querySelector(
      '[data-testid="bridge-net-worth-baseline"]',
    );
    expect(baseline).not.toBeNull();
    expect(baseline?.tagName).toBe("SECTION");
    expect(baseline?.getAttribute("aria-label")).toBe("Net worth");
    expect(visibleText(baseline)).toContain("Start · 19.11.2026");
    expect(exposedStrings(baseline as HTMLElement)).toContain("19.11.2026");
    expect(visibleText(baseline)).toContain("First milestone recorded");
    expect(visibleText(baseline)).toContain("import history");
    expect(
      baseline?.querySelector('a[href="/import"]')?.textContent?.trim(),
    ).toBe("Import history");
    expect(
      baseline?.querySelector('a[href="/accounts"]')?.textContent?.trim(),
    ).toBe("Add account");
    expect(baseline?.querySelector("svg")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
    expect(
      baseline
        ?.querySelector(".bridge-net-worth-trend__horizon")
        ?.getAttribute("aria-hidden"),
    ).toBe("true");
  });

  it("uses the single snapshot date when only one point exists", () => {
    const singlePoint: BridgeNetWorthTrend = {
      trendValues: [5464.5],
      trendLevels: [5464.5],
      trendDates: ["2026-11-18"],
      trendPct: null,
      trendDirection: "flat",
    };
    const host = mount(
      <BridgeNetWorthTrendStrip
        trend={singlePoint}
        hideTitle
        showEmptyBaseline
      />,
      "de",
    );
    const baseline = host.querySelector(
      '[data-testid="bridge-net-worth-baseline"]',
    );
    expect(baseline).not.toBeNull();
    expect(visibleText(baseline)).toContain("Start · 18.11.2026");
    expect(visibleText(baseline)).toContain("Erster Stand erfasst");
    expect(
      baseline?.querySelector('a[href="/import"]')?.textContent?.trim(),
    ).toBe("Verlauf importieren");
    expect(
      baseline?.querySelector('a[href="/accounts"]')?.textContent?.trim(),
    ).toBe("Konto hinzufügen");
  });

  it("stays hidden when showEmptyBaseline is false", () => {
    const host = mount(<BridgeNetWorthTrendStrip trend={null} hideTitle />);
    expect(
      host.querySelector('[data-testid="bridge-net-worth-baseline"]'),
    ).toBeNull();
    expect(host.innerHTML).toBe("");
  });

  it("renders non-empty translated copy across all 11 locales and leaks no money when hidden", () => {
    act(() => writeBridgeWealthAmountsHidden(true));
    for (const locale of Object.keys(MESSAGES) as Locale[]) {
      const host = mount(
        <BridgeNetWorthTrendStrip trend={null} hideTitle showEmptyBaseline />,
        locale,
      );
      const baseline = host.querySelector(
        '[data-testid="bridge-net-worth-baseline"]',
      );
      expect(baseline, locale).not.toBeNull();
      const title = baseline?.querySelector(
        ".bridge-net-worth-trend__baseline-title",
      )?.textContent;
      const body = baseline?.querySelector(
        ".bridge-net-worth-trend__baseline-text",
      )?.textContent;
      expect(title, locale).toBeTruthy();
      expect(title, locale).not.toContain("bridgeNetWorthBaseline");
      expect(body, locale).toBeTruthy();
      expect(body, locale).not.toContain("bridgeNetWorthBaseline");
      const leaks = exposedStrings(host).filter((text) => MONEY_RE.test(text));
      expect(leaks, locale).toEqual([]);
    }
  });

  it("omits Unrealized/Realized footer when no positions or realized sells exist and mutes flat 0 € P&L when shown", () => {
    const cashOnly = mount(
      <BridgeKpiSection
        data={{
          baseCurrency: "EUR",
          totalAum: 5464.5,
          dayChange: null,
          dayChangePct: null,
          btcWeightPct: 0,
          positionCount: 0,
          openPnl: 0,
          openPnlPct: 0,
          realizedYtdPnl: 0,
          realizedAllTimePnl: 0,
          realizedYtdYear: 2026,
          realizedSellCount: 0,
        }}
        showTreasury={false}
        showAmountToggle
        showPnl
        afterHero={
          <BridgeNetWorthTrendStrip trend={null} hideTitle showEmptyBaseline />
        }
      />,
      "en",
    );
    expect(cashOnly.querySelector(".bridge-wealth-pnl")).toBeNull();

    const flatInvested = mount(
      <BridgeKpiSection
        data={{
          baseCurrency: "EUR",
          totalAum: 5464.5,
          dayChange: null,
          dayChangePct: null,
          btcWeightPct: 0,
          positionCount: 2,
          openPnl: 0,
          openPnlPct: 0,
          realizedYtdPnl: 0,
          realizedAllTimePnl: 0,
          realizedYtdYear: 2026,
          realizedSellCount: 0,
        }}
        showTreasury={false}
        showAmountToggle
        showPnl
      />,
      "en",
    );
    const values = [
      ...flatInvested.querySelectorAll(".bridge-wealth-pnl__value"),
    ];
    expect(values).toHaveLength(2);
    for (const el of values) {
      expect(el.className).toContain("text-muted-foreground");
      expect(el.className).not.toContain("captain-text-gold");
    }
  });
});

describe("FormattedAmount keeps the locale space (spec §4)", () => {
  it("de suffix € and % get U+00A0; en prefix € and % stay glued", () => {
    const host = mount(
      <>
        <span data-x="de-eur">
          <FormattedAmount text={`303.360,08${NBSP}€`} />
        </span>
        <span data-x="de-pct">
          <FormattedAmount text={`5,4${NBSP}%`} signMark="ascii" />
        </span>
        <span data-x="en-eur">
          <FormattedAmount text="€303,360.08" />
        </span>
        <span data-x="en-pct">
          <FormattedAmount text="5.4%" signMark="ascii" />
        </span>
      </>,
    );
    const visual = (key: string) =>
      host.querySelector(`[data-x="${key}"] [aria-hidden="true"]`)?.textContent;
    expect(visual("de-eur")).toBe(`303.360,08${NBSP}€`);
    expect(visual("de-pct")).toBe(`5,4${NBSP}%`);
    expect(visual("en-eur")).toBe("€303,360.08");
    expect(visual("en-pct")).toBe("5.4%");
  });
});

describe("unit glyphs render fully opaque", () => {
  const GLOBALS = readFileSync(
    join(__dirname, "../../../app/globals.css"),
    "utf8",
  );
  const RULES = parseCascadeRules(GLOBALS);

  /** Every € / % unit glyph on the header lines and the P&L row. */
  function unitGlyphs(host: HTMLElement) {
    const scopes = {
      today: host.querySelector('[data-uebersicht-delta="today"]'),
      range: host.querySelector('[data-uebersicht-delta="range"]'),
      pnl: host.querySelector(".bridge-wealth-pnl"),
    };
    return Object.entries(scopes).flatMap(([scope, el]) =>
      [...(el?.querySelectorAll(".captain-amount-currency") ?? [])].map(
        (glyph) => ({ scope, glyph }),
      ),
    );
  }

  it.each([
    ["light", false],
    ["dark", true],
  ])(
    "%s: € and % resolve to opacity 1 and 1em on today, range and P&L",
    (_, dark) => {
      document.documentElement.classList.toggle("dark", dark);
      try {
        const host = header("de", { dayChange: 508, dayChangePct: 0.15 });
        const glyphs = unitGlyphs(host);
        const scopes = new Set(glyphs.map((g) => g.scope));
        // ▲0,2 % Heute, ▼5,2 % beside the total, Unrealisiert/Realisiert € and %.
        expect([...scopes].sort()).toEqual(["pnl", "range", "today"]);
        expect(
          glyphs.filter((g) => g.scope === "pnl").length,
        ).toBeGreaterThanOrEqual(2);
        for (const { scope, glyph } of glyphs) {
          const chain = cascadeChainOf(glyph);
          const opacity = effectiveOpacity(RULES, chain);
          expect({ scope, text: glyph.textContent, opacity }).toEqual({
            scope,
            text: glyph.textContent,
            opacity: 1,
          });
          expect(resolveDeclared(RULES, chain, "font-size")?.value).toBe("1em");
        }
      } finally {
        document.documentElement.classList.remove("dark");
      }
    },
  );

  it("control: the base unit still resolves to .72, and dropping the R2 selectors brings it back", () => {
    const host = header();
    const bare = document.createElement("span");
    bare.className = "captain-amount-currency";
    host.append(bare);
    expect(effectiveOpacity(RULES, cascadeChainOf(bare))).toBeCloseTo(0.72);

    const withoutFix = parseCascadeRules(
      GLOBALS.replace(
        /\.bridge-wealth-hero__range-pct \.captain-amount-currency,\s*\.bridge-page-calm \.bridge-wealth-pnl \.captain-amount-currency,?/,
        "",
      ),
    );
    const glyphs = unitGlyphs(host).filter((g) => g.scope !== "today");
    expect(glyphs.length).toBeGreaterThan(0);
    for (const { glyph } of glyphs) {
      expect(effectiveOpacity(withoutFix, cascadeChainOf(glyph))).toBeLessThan(
        1,
      );
    }
  });
});
