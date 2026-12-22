import { readFileSync } from "node:fs";
import path from "node:path";
import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

import type { BridgeNetWorthTrend } from "@/lib/captain/bridge/family-wealth-shared";
import {
  EN_UEBERSICHT_COPY,
  formatUebersichtChartAria,
  formatUebersichtDeltaAmount,
  formatUebersichtDeltaPct,
  formatUebersichtDonutAria,
  formatUebersichtDriversLine,
  formatUebersichtRangeLabel,
  formatUebersichtSinceChip,
  summarizeUebersichtRange,
  type UebersichtCopy,
  uebersichtDeltaTone,
} from "@/lib/captain/bridge/uebersicht-header-shared";
import {
  formatPercentPoints,
  formatSignedDeltaMoney,
  formatSignedDeltaPct,
} from "@/lib/captain/core/formatters";
import { CAPTAIN_LOCALES } from "@/lib/i18n/config";

const NBSP = "\u00a0";
const MONEY_RE = /\d[\d.,\u00a0\u202f]*\s?(€|EUR)|€\s?\d/;

function messages(locale: string): Record<string, unknown> {
  return JSON.parse(
    readFileSync(
      path.resolve(__dirname, "../../../messages", `${locale}.json`),
      "utf8",
    ),
  ) as Record<string, unknown>;
}

function uebersichtCopy(locale: string): UebersichtCopy {
  const bridge = messages(locale).bridge as Record<string, unknown>;
  const u = bridge.uebersicht as Record<
    string,
    Record<string, string> | string
  >;
  const pick = (group: string, key: string) =>
    (u[group] as Record<string, string>)[key] ?? "";
  return {
    today: pick("delta", "today"),
    since: pick("range", "since"),
    inPeriod: pick("range", "inPeriod"),
    range30d: pick("range", "30d"),
    rangeYtd: pick("range", "ytd"),
    range1y: pick("range", "1y"),
    drivers: u.drivers as string,
    amountHidden: u.amountHidden as string,
    chartTitle: pick("chart", "title"),
    chartAria: pick("chart", "aria"),
    chartAriaHidden: pick("chart", "ariaHidden"),
    donutAria: pick("donut", "aria"),
  };
}

const DE = uebersichtCopy("de");

describe("Intl number format for Übersicht (spec §4)", () => {
  it("de puts U+00A0 before € and %", () => {
    expect(formatSignedDeltaPct(-5.43, "de-DE")).toBe(`−\u20605,4${NBSP}%`);
    expect(formatSignedDeltaMoney(-16640.4, "EUR", "de-DE")).toBe(
      `−\u206016.640${NBSP}€`,
    );
    expect(formatPercentPoints(6.7, "de-DE")).toBe(`6,7${NBSP}%`);
    expect(formatSignedDeltaPct(0.2, "de-DE")).not.toMatch(/\d%/);
    expect(formatSignedDeltaMoney(508, "EUR", "de-DE")).not.toMatch(/\d€/);
  });

  it("en (Intl en-US) has no space before %, € leads", () => {
    expect(formatSignedDeltaPct(-5.43, "en-US")).toBe("−\u20605.4%");
    expect(formatSignedDeltaMoney(-16640, "EUR", "en-US")).toBe(
      "−\u2060€16,640",
    );
    expect(formatPercentPoints(6.7, "en-US")).toBe("6.7%");
  });

  it("signDisplay exceptZero: + and − on deltas, none on zero", () => {
    expect(formatSignedDeltaPct(0.2, "de-DE")).toBe(`+\u20600,2${NBSP}%`);
    expect(formatSignedDeltaPct(0, "de-DE")).toBe(`0,0${NBSP}%`);
    expect(formatSignedDeltaPct(-0.01, "de-DE")).toBe(`0,0${NBSP}%`);
    expect(formatSignedDeltaMoney(0, "EUR", "de-DE")).toBe(`0${NBSP}€`);
    expect(formatSignedDeltaMoney(508, "EUR", "de-DE")).toBe(
      `+\u2060508${NBSP}€`,
    );
  });

  it("tone follows the printed rounding (P-03): −0,05 → −0,1 % ▼", () => {
    for (const [pct, text, tone] of [
      [-0.05, `−\u20600,1${NBSP}%`, "loss"],
      [0.05, `+\u20600,1${NBSP}%`, "gain"],
      [-0.049, `0,0${NBSP}%`, "flat"],
      [0.049, `0,0${NBSP}%`, "flat"],
      [-0.15, `−\u20600,2${NBSP}%`, "loss"],
      [0.15, `+\u20600,2${NBSP}%`, "gain"],
      [-5.4, `−\u20605,4${NBSP}%`, "loss"],
    ] as const) {
      expect(formatUebersichtDeltaPct(pct, "de-DE"), String(pct)).toBe(text);
      expect(uebersichtDeltaTone(pct), String(pct)).toBe(tone);
    }
  });

  it("header zero reads 0,0 % (exceptZero, no ±) and is flat (no arrow)", () => {
    expect(formatUebersichtDeltaPct(0.01, "de-DE")).toBe(`0,0${NBSP}%`);
    expect(formatUebersichtDeltaPct(0, "de-DE")).toBe(`0,0${NBSP}%`);
    expect(formatUebersichtDeltaPct(-0.04, "de-DE")).toBe(`0,0${NBSP}%`);
    expect(formatUebersichtDeltaPct(0, "en-US")).toBe("0.0%");
    expect(formatUebersichtDeltaPct(-5.4, "de-DE")).toBe(`−\u20605,4${NBSP}%`);
    expect(formatUebersichtDeltaPct(0.2, "de-DE")).toBe(`+\u20600,2${NBSP}%`);
    expect(uebersichtDeltaTone(0.01)).toBe("flat");
    expect(uebersichtDeltaTone(-5.4)).toBe("loss");
    expect(uebersichtDeltaTone(0.2)).toBe("gain");
    expect(uebersichtDeltaTone(null, -12)).toBe("loss");
    expect(formatUebersichtDeltaAmount(-16640, "EUR", "de-DE")).toBe(
      `−\u206016.640${NBSP}€`,
    );
  });
});

describe("selected range summary (spec §1)", () => {
  const trend: BridgeNetWorthTrend = {
    trendValues: [320000, 360000, 303360],
    trendLevels: [320000, 360000, 303360],
    trendDates: ["2026-07-01", "2026-09-01", "2026-11-19"],
    trendPct: null,
    trendDirection: "down",
  };

  it("amount is end − start of the plotted series, % matches the chip", () => {
    const summary = summarizeUebersichtRange(trend, "ytd", "2026-11-19");
    expect(summary).not.toBeNull();
    expect(summary?.amount).toBe(303360 - 320000);
    expect(summary?.pct).toBeCloseTo(((303360 - 320000) / 320000) * 100, 6);
  });

  it("names the first plotted day when history starts later (seit 01.07.2026)", () => {
    const summary = summarizeUebersichtRange(trend, "ytd", "2026-11-19");
    expect(summary?.sinceYmd).toBe("2026-07-01");
    expect(
      formatUebersichtRangeLabel(
        summary ?? { windowId: "ytd", sinceYmd: null },
        DE,
        "de-DE",
      ),
    ).toBe("seit 01.07.2026");
  });

  it("uses the chip names otherwise", () => {
    expect(
      formatUebersichtRangeLabel({ windowId: "30d", sinceYmd: null }, DE),
    ).toBe("30 Tage");
    expect(
      formatUebersichtRangeLabel({ windowId: "ytd", sinceYmd: null }, DE),
    ).toBe("seit Jahresbeginn");
    expect(
      formatUebersichtRangeLabel({ windowId: "1y", sinceYmd: null }, DE),
    ).toBe("1 Jahr");
  });

  it("returns null for a one-point series (no invented numbers)", () => {
    expect(
      summarizeUebersichtRange(
        {
          ...trend,
          trendValues: [1],
          trendLevels: [1],
          trendDates: ["2026-11-19"],
        },
        "30d",
        "2026-11-19",
      ),
    ).toBeNull();
  });
});

describe("labels (spec §5)", () => {
  it("Treiber heute: max two tickers, none → omitted", () => {
    expect(
      formatUebersichtDriversLine(DE.drivers, ["AMZN", "GOOG", "SAP"]),
    ).toBe("Treiber heute: AMZN, GOOG");
    expect(
      formatUebersichtDriversLine(uebersichtCopy("en").drivers, ["AMZN"]),
    ).toBe("Today’s drivers: AMZN");
    expect(formatUebersichtDriversLine(DE.drivers, [])).toBeNull();
  });

  it("badge name is an ICU plural per locale", () => {
    // Untyped translator: the test reads the raw JSON, not the app's AppConfig keys.
    type HintsT = (key: string, values: { n: number }) => string;
    const t = (locale: string) =>
      createTranslator({
        locale,
        messages: messages(locale),
        namespace: "bridge",
      }) as unknown as HintsT;
    expect(t("de")("uebersicht.hints.open", { n: 8 })).toBe(
      "8 offene Hinweise",
    );
    expect(t("de")("uebersicht.hints.open", { n: 1 })).toBe(
      "1 offener Hinweis",
    );
    expect(t("en")("uebersicht.hints.open", { n: 8 })).toBe("8 open notes");
    expect(t("ru")("uebersicht.hints.open", { n: 3 })).toBe(
      "3 открытые заметки",
    );
    expect(t("ru")("uebersicht.hints.open", { n: 8 })).toBe(
      "8 открытых заметок",
    );
    expect(t("pl")("uebersicht.hints.open", { n: 2 })).toBe("2 otwarte uwagi");
    expect(t("pl")("uebersicht.hints.open", { n: 5 })).toBe("5 otwartych uwag");
  });
});

describe("chart and donut names (spec §6)", () => {
  const base = {
    copy: DE,
    rangeLabel: "30 Tage",
    startValue: 320000.2,
    endValue: 303360.08,
    pct: -5.22,
    currency: "EUR",
    formatLocale: "de-DE",
  };

  it("chart label carries start, end and %", () => {
    expect(formatUebersichtChartAria({ ...base, amountsHidden: false })).toBe(
      `Vermögensverlauf, 30 Tage: von 320.000${NBSP}€ auf 303.360${NBSP}€ (−\u20605,2${NBSP}%)`,
    );
  });

  it("hidden amounts: chart label has the % and no money", () => {
    const label = formatUebersichtChartAria({ ...base, amountsHidden: true });
    expect(label).toBe(
      `Vermögensverlauf, 30 Tage: −\u20605,2${NBSP}%, Beträge ausgeblendet`,
    );
    expect(label).not.toMatch(MONEY_RE);
  });

  it("donut label lists every segment with %, no amounts", () => {
    const label = formatUebersichtDonutAria({
      copy: DE,
      slices: [
        { label: "Aktien", pct: 71.4 },
        { label: "Geld", pct: 20.2 },
        { label: "Bitcoin BTC", pct: 8.4 },
      ],
      formatLocale: "de-DE",
    });
    expect(label).toBe(
      `Vermögensaufteilung: Aktien 71${NBSP}%, Geld 20${NBSP}%, Bitcoin BTC 8${NBSP}%`,
    );
    expect(label).not.toMatch(MONEY_RE);
  });
});

describe("range chip when history starts later", () => {
  it("uses line 1’s since string, sentence-cased, in all 11 locales", () => {
    const expected: Record<string, string> = {
      de: "Seit 01.07.2026",
      en: "Since 01.07.2026",
      da: "Siden 01.07.2026",
      el: "Από 01.07.2026",
      es: "Desde el 01.07.2026",
      fr: "Depuis le 01.07.2026",
      it: "Dal 01.07.2026",
      nl: "Sinds 01.07.2026",
      pl: "Od 01.07.2026",
      pt: "Desde 01.07.2026",
      ru: "С 01.07.2026",
    };
    for (const locale of CAPTAIN_LOCALES) {
      const copy = uebersichtCopy(locale);
      const chip = formatUebersichtSinceChip(copy, "01.07.2026", locale);
      expect(chip, locale).toBe(expected[locale]);
      // Same words as header line 1, only the first letter differs.
      const line1 = formatUebersichtRangeLabel(
        { windowId: "ytd", sinceYmd: "2026-07-01" },
        copy,
        "de-DE",
      );
      expect(chip.slice(1), locale).toBe(line1.slice(1));
    }
    expect(Object.keys(expected).sort()).toEqual([...CAPTAIN_LOCALES].sort());
  });
});

describe("11-locale strings (spec §7)", () => {
  it("every locale ships every key with the same placeholders", () => {
    const placeholders = (text: string) =>
      [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    const en = uebersichtCopy("en");
    for (const locale of CAPTAIN_LOCALES) {
      const copy = uebersichtCopy(locale);
      for (const key of Object.keys(
        EN_UEBERSICHT_COPY,
      ) as (keyof UebersichtCopy)[]) {
        expect(copy[key], `${locale}.${key}`).toBeTruthy();
        expect(placeholders(copy[key]), `${locale}.${key}`).toEqual(
          placeholders(en[key]),
        );
      }
      const bridge = messages(locale).bridge as {
        uebersicht: { hints: { open: string } };
      };
      expect(bridge.uebersicht.hints.open, locale).toMatch(
        /^\{n, plural, one \{# .+\} .*other \{# .+\}\}$/,
      );
    }
    expect(CAPTAIN_LOCALES).toHaveLength(11);
  });
});

describe("uebersicht.range.inPeriod (PREMIUM-PASS FINAL)", () => {
  it("ships the approved string in all 11 locales", () => {
    const expected: Record<string, string> = {
      de: "im Zeitraum",
      en: "in period",
      ru: "за период",
      da: "i perioden",
      el: "στην περίοδο",
      es: "en el período",
      fr: "sur la période",
      it: "nel periodo",
      nl: "in de periode",
      pl: "w okresie",
      pt: "no período",
    };
    for (const locale of CAPTAIN_LOCALES) {
      expect(uebersichtCopy(locale).inPeriod, locale).toBe(expected[locale]);
    }
    expect(Object.keys(expected).sort()).toEqual([...CAPTAIN_LOCALES].sort());
  });
});
