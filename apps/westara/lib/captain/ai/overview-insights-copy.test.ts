/**
 * Copy guards for Übersicht facts (P3 §2, §9): exact DE/EN templates,
 * describe-don't-prescribe in every locale, view-neutral wording (Legal C8),
 * and no hard-coded short line outside the P1 label files.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const appRoot = path.resolve(__dirname, "../../..");
const LOCALES = [
  "da",
  "de",
  "el",
  "en",
  "es",
  "fr",
  "it",
  "nl",
  "pl",
  "pt",
  "ru",
] as const;
type Locale = (typeof LOCALES)[number];

type Ns = {
  title: string;
  templates: Record<string, string>;
  links: Record<string, string>;
  pages: Record<string, string>;
  bell: Record<string, string>;
  [key: string]: unknown;
};

function ns(locale: Locale): Ns {
  const messages = JSON.parse(
    readFileSync(path.join(appRoot, "messages", `${locale}.json`), "utf8"),
  ) as { overviewInsights: Ns };
  return messages.overviewInsights;
}

const KINDS = [
  "week_spend_composition",
  "category_pace_soft_cap",
  "category_over_plan",
  "contracts_due_cluster",
  "subscriptions_yearly",
  "price_move_30d",
];

describe("overviewInsights copy", () => {
  it("DE and EN templates match the approved strings exactly", () => {
    expect(ns("de").templates).toEqual({
      week_spend_composition:
        "Diese Woche wurde {pct} {direction, select, less {weniger} other {mehr}} ausgegeben als letzte Woche{cause, select, one {, vor allem {category} {move}} pair {, vor allem {category} {move} und {category2} {move2}} other {}}.",
      category_pace_soft_cap:
        "Ausgaben für {category} liegen diese Woche {amount} über dem Plan.",
      category_over_plan:
        "Ausgaben für {category} lagen im {month} {amount} über dem Plan.",
      contracts_due_cluster:
        "Laufende Verträge: {amount} im Monat, {due} in den nächsten {days} Tagen fällig.",
      subscriptions_yearly:
        "Abos laufen weiter: {amount} pro Jahr, laut letzter Abbuchung.",
      price_move_30d:
        "{name} ist die größte Kursbewegung in 30 Tagen, {amount}.",
    });
    expect(ns("en").templates).toEqual({
      week_spend_composition:
        "Spending was {pct} {direction, select, less {less} other {more}} this week than last week{cause, select, one {, mainly {category} {move}} pair {, mainly {category} {move} and {category2} {move2}} other {}}.",
      category_pace_soft_cap:
        "Spending on {category} is {amount} over plan this week.",
      category_over_plan:
        "Spending on {category} was {amount} over plan in {month}.",
      contracts_due_cluster:
        "Active contracts: {amount} per month, {due} due in the next {days} days.",
      subscriptions_yearly:
        "Subscriptions keep running: {amount} a year, based on the last debit.",
      price_move_30d: "{name} is the largest 30-day price move, {amount}.",
    });
    expect(ns("de").title).toBe("Neu für dich");
    expect(ns("en").title).toBe("New for you");
    expect(ns("de").bell.empty).toBe("Gerade nichts Neues.");
    expect(ns("en").bell.empty).toBe("Nothing new right now.");
  });

  it("every locale has every template with exactly one number placeholder", () => {
    for (const locale of LOCALES) {
      const { templates, links, pages } = ns(locale);
      for (const kind of KINDS) {
        const text = templates[kind] ?? "";
        const numbers = text.match(/\{(amount|pct)\}/g) ?? [];
        expect(numbers, `${locale}.${kind}`).toHaveLength(1);
        expect(links[kind], `${locale}.links.${kind}`).toBeTruthy();
        expect(pages[kind], `${locale}.pages.${kind}`).toBeTruthy();
      }
      expect(templates.category_over_plan).toContain("{category}");
      expect(templates.category_over_plan).toContain("{month}");
      expect(templates.price_move_30d).toContain("{name}");
      expect(templates.price_move_30d).toContain("{amount}");
      expect(templates.week_spend_composition).toContain("{pct}");
      expect(templates.week_spend_composition).toContain("{category}");
      expect(templates.week_spend_composition).toContain("{move}");
      expect(templates.week_spend_composition).toContain("{cause, select,");
      expect(templates.week_spend_composition).toMatch(
        /\{direction, select, less \{[^{}]+\} other \{[^{}]+\}\}/,
      );
      // One comparison phrase: the cause clauses never repeat it.
      const causes =
        /\{cause, select,(.*)\}\.$/.exec(
          templates.week_spend_composition,
        )?.[1] ?? "";
      expect(causes, `${locale} cause`).not.toMatch(
        /week|woche|semaine|semana|settimana|uge|εβδομάδ|недел|tydzie|vorige|prior|previous|vorwoche|προηγούμεν|прошл|poprzedni|passada|pasada|scorsa|dernière|sidste/i,
      );
      expect(templates.week_spend_composition).not.toMatch(
        /fenster|window|fenêtre|ventana|finestra|janela|venster|vindue|okn|παραθύρ|buchung|booking/i,
      );
      expect(templates.category_pace_soft_cap).toContain("{category}");
      expect(templates.contracts_due_cluster).toContain("{due}");
      expect(templates.contracts_due_cluster).toContain("{days}");
    }
  });

  it("habit templates stay facts: no audit, cancel, or keep-under wording", () => {
    const banned = [
      /audit/i,
      /kündig/i,
      /kuendig/i,
      /cancel/i,
      /keep under/i,
      /solltest/i,
      /shame/i,
    ];
    for (const locale of LOCALES) {
      const { templates } = ns(locale);
      for (const kind of [
        "week_spend_composition",
        "category_pace_soft_cap",
        "contracts_due_cluster",
      ]) {
        for (const pattern of banned) {
          expect(templates[kind], `${locale}.${kind}`).not.toMatch(pattern);
        }
      }
    }
  });

  it("no advice words in any template", () => {
    const banned = [/solltest/i, /empfehl/i, /absetzbar/i, /zu viel/i];
    const bannedEn = [/should/i, /recommend/i, /deductible/i];
    for (const locale of LOCALES) {
      for (const text of Object.values(ns(locale).templates)) {
        for (const pattern of banned) expect(text, locale).not.toMatch(pattern);
        if (locale === "en") {
          for (const pattern of bannedEn) expect(text).not.toMatch(pattern);
        }
      }
    }
  });

  it("templates are view-neutral: no data possessives in any locale", () => {
    const possessives: Record<Locale, RegExp> = {
      de: /\bdein\w*/i,
      en: /\byours?\b/i,
      fr: /\b(vos|votre)\b/i,
      es: /\b(su|sus)\b/i,
      it: /\b(Suo|Sua|Suoi|Sue)\b/,
      nl: /\b(je|jouw|uw)\b/i,
      pl: /(^|[\s(])(Twój|Twoje|Twoja|Twoich|Pana|Pani)(?=[\s,.)]|$)/i,
      pt: /\b(seu|sua|seus|suas)\b/i,
      da: /\b(din|dine|dit|jeres)\b/i,
      el: /(^|[\s(])(σας|σου)(?=[\s,.)]|$)/i,
      ru: /(^|[\s(«])(ваш|ваша|ваше|ваши|вашего|вашей|ваших|твой|твоя|твои)(?=[\s,.»)]|$)/i,
    };
    for (const locale of LOCALES) {
      for (const text of Object.values(ns(locale).templates)) {
        expect(text, `${locale}: ${text}`).not.toMatch(possessives[locale]);
      }
    }
  });

  it("ES uses usted and IT uses Lei in UI chrome", () => {
    expect(ns("es").askPrompt).toMatch(/Explíqueme/);
    expect(ns("es").title).toMatch(/usted/);
    expect(ns("it").askPrompt).toMatch(/Mi spieghi/);
    expect(ns("it").title).toMatch(/Lei/);
  });
});

describe("short lines only from P1 components", () => {
  const needles = [
    ["KI-generiert", "aus"].join(" "),
    ["AI-generated", "from"].join(" "),
    ["Berechnet", "aus"].join(" "),
    ["Calculated", "from"].join(" "),
  ];

  function walk(dir: string): string[] {
    const out: string[] = [];
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) out.push(...walk(full));
      else out.push(full);
    }
    return out;
  }

  it("no feature file, snippet or test hard-codes a short line", () => {
    const files = [
      ...walk(path.join(appRoot, "components/captain/bridge")).filter((f) =>
        /overview-insight/.test(f),
      ),
      ...walk(path.join(appRoot, "lib/captain/ai")).filter((f) =>
        /overview-insight|art9-exclusions/.test(f),
      ),
      ...walk(path.join(appRoot, "lib/captain/bridge")).filter((f) =>
        /overview-insights/.test(f),
      ),
      ...walk(path.join(appRoot, "lib/i18n/namespace-snippets")).filter((f) =>
        /overview-insights-/.test(f),
      ),
      path.join(appRoot, "hooks/use-overview-insights.ts"),
      path.join(appRoot, "app/api/bridge/overview-insights/route.ts"),
    ];
    expect(files.length).toBeGreaterThan(20);
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      for (const needle of needles) {
        expect(text.includes(needle), `${file} contains "${needle}"`).toBe(
          false,
        );
      }
    }
  });
});

describe("week spend number and direction", () => {
  it("shows the size of the change and a more/less select, never a ratio", async () => {
    const { formatOverviewFactNumber, overviewWeekSpendDirection } =
      await import("@/lib/captain/ai/overview-insights-copy-shared");
    const opts = { currency: "EUR", formatLocale: "en-US" };
    const up = {
      kind: "week_spend_composition" as const,
      values: { pct: 61.2 },
    };
    const down = {
      kind: "week_spend_composition" as const,
      values: { pct: -12 },
    };
    expect(formatOverviewFactNumber(up, opts)).toContain("61.2%");
    expect(formatOverviewFactNumber(down, opts)).toContain("12.0%");
    expect(formatOverviewFactNumber(down, opts)).not.toMatch(/[-−]/);
    expect(overviewWeekSpendDirection(up)).toBe("more");
    expect(overviewWeekSpendDirection(down)).toBe("less");
  });
});
