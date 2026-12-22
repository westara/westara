import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  CHANGELOG_LOCALES,
  type ChangelogView,
  formatChangelogUpdated,
  getChangelogEntries,
  getChangelogLastUpdated,
  getChangelogLatestDate,
  getChangelogPage,
  readChangelogEntries,
  resolveChangelogViewHref,
} from "./changelog-shared";
import {
  collectMarketingCopyStrings,
  findMarketingBannedClaims,
} from "./marketing-banned-claims-shared";

const raw = JSON.parse(
  readFileSync(
    fileURLToPath(new URL("../content/changelog.json", import.meta.url)),
    "utf8",
  ),
) as {
  _note?: string;
  entries: Array<{
    id: string;
    date: string;
    headline: Record<string, string>;
    summary: Record<string, string>;
    bullets: Record<string, Array<Record<string, string>>>;
    sources?: string[];
    link?: { app?: string; web?: string };
    footnote?: Record<string, string>;
  }>;
};

const PROPER_NAME =
  /^(?:Westara|Interactive Brokers|IBKR|Solo)(?:\s*[·(][^)]*\))?$/;

function bulletTexts(entry: ChangelogView): string[] {
  return entry.groups.flatMap((group) => group.items.map((item) => item.text));
}

describe("changelog content", () => {
  it("keeps the approved German and English sentences", () => {
    expect(raw).not.toHaveProperty("_note");
    expect(raw.entries).toHaveLength(17);
    expect(raw.entries[0]?.id).toBe("2026-11-26-fleet-alle-kurse");
    expect(raw.entries[0]?.headline.de).toBe(
      "Finanzwerte: alle Kurse zu deinen Werten, nicht nur zwei",
    );
    expect(raw.entries[0]?.headline.en).toBe(
      "Holdings: every rate for what you hold, not just two",
    );
    expect(raw.entries[0]?.link).toEqual({ app: "/fleet" });
    expect(raw.entries[0]?.sources).toEqual([
      "7dad8ac90683fa1262b1521c8d9441c00ab65456",
      "244efc3723e639becce8dd25334b10067c22494c",
      "68ee922b1b8f93c7c8dea33fb4cc7d43ae64fb0c",
    ]);
    const kw48 = raw.entries.find(
      (entry) => entry.id === "2026-11-25-uebersicht-chart-end",
    );
    expect(kw48?.headline.de).toBe(
      "Übersicht: Verlauf und Prozente folgen der Vermögenszahl",
    );
    expect(kw48?.headline.en).toBe(
      "Overview: trend and percentages follow the net-worth figure",
    );
    expect(kw48?.link).toEqual({ app: "/bridge" });
    expect(kw48?.sources).toEqual(["259b057a8352b326a30a626ad70a49dfcb388a08"]);
    const kw47 = raw.entries.find(
      (entry) => entry.id === "2026-11-20-uebersicht-im-zeitraum",
    );
    expect(kw47?.headline.de).toBe(
      "Übersicht: Zeitraum klarer, jede Zahl nur einmal",
    );
    expect(kw47?.headline.en).toBe(
      "Overview: clearer range change, every figure once",
    );
    expect(kw47?.headline.fr).toBe(
      "Aperçu : variation de la période plus claire, chaque chiffre une seule fois",
    );
    expect(kw47?.link).toEqual({ app: "/bridge" });
    expect(kw47?.sources).toEqual(["1e426eedecf62e256ac6edb4da78f35aa9ea3c7a"]);
    const kw46 = raw.entries.find(
      (entry) => entry.id === "2026-11-10-ki-clients-art9-note",
    );
    expect(kw46?.headline.de).toBe(
      "Klarerer Art.-9-Hinweis für verbundene KI-Clients",
    );
    expect(kw46?.headline.en).toBe(
      "Clearer Art. 9 note for connected AI clients",
    );
    expect(kw46?.link).toEqual({ web: "/developers" });
    expect(kw46?.sources).toEqual(["8321d35067d7e1cdb93aa6569d632cfa131bd975"]);
    const kw45 = raw.entries.find(
      (entry) => entry.id === "2026-11-05-ki-clients-tools",
    );
    expect(kw45?.headline.de).toBe("Mehr Leserechte für verbundene KI-Clients");
    expect(kw45?.headline.en).toBe("More read access for connected AI clients");
    expect(kw45?.link).toEqual({ web: "/developers" });
    expect(kw45?.sources).toEqual([
      "147cc868eaeda6a6fd5a689b7b0df33bb3eaf280",
      "2dd1a37168e0cbbeb80cc66780b85e6247920fa9",
    ]);
    const xbt = raw.entries.find(
      (entry) => entry.id === "2026-10-30-xbt-blake2b",
    );
    expect(xbt?.headline.de).toBe("Westara unterstützt Bitcoin XBT (BLAKE2b)");
    expect(xbt?.headline.en).toBe("Westara supports Bitcoin XBT (BLAKE2b)");
    expect(xbt?.link).toEqual({ app: "/fleet" });
    const founder = raw.entries.find(
      (entry) => entry.id === "2026-10-23-gruenderpreis",
    );
    expect(founder?.headline.de).toBe("Der heutige Preis bleibt deiner");
    expect(founder?.headline.en).toBe("Today's price stays yours");
    expect(founder?.link).toEqual({ app: "/settings/billing" });
    expect(JSON.stringify(founder)).not.toMatch(/UStG|Kleinunternehmer/);
    const cash = raw.entries.find(
      (entry) => entry.id === "2026-10-16-bargeld-konto",
    );
    expect(cash?.headline.de).toBe("Bargeld als Konto im Vermögen");
    const first = raw.entries.find(
      (entry) => entry.id === "2026-10-12-kuendigen",
    );
    expect(first?.headline.de).toBe("Abo kündigen ohne Anmeldung");
    expect(first?.headline.en).toBe(
      "Cancel your subscription without signing in",
    );
    expect(first?.bullets.neu?.[0]?.de).toBe(
      "Du kündigst dein Abo auch ohne dich anzumelden.",
    );
    expect(first?.bullets.neu?.[0]?.en).toBe(
      "Cancel your subscription without signing in.",
    );
    const lent = raw.entries.find(
      (entry) => entry.id === "2026-10-11-verliehenes-geld",
    );
    expect(lent?.headline.de).toBe("Verliehenes Geld im Vermögen");
    expect(lent?.bullets.neu?.[0]?.de).toBe(
      "Unter Konten legst du „Verliehenes Geld“ an und trägst ein, was noch offen ist.",
    );
    expect(lent?.bullets.neu?.[0]?.en).toBe(
      "Under Accounts you add “Money lent” and enter what's still open.",
    );
    expect(lent?.bullets.neu?.[1]?.de).toBe(
      "Der offene Betrag zählt in deinem Nettovermögen mit und erscheint als eigene Gruppe im Vermögen.",
    );
    expect(lent?.bullets.neu?.[1]?.en).toBe(
      "The open amount counts in your net worth and shows as its own group under Wealth.",
    );
    const transfers = raw.entries.find(
      (entry) => entry.id === "2026-09-24-einnahmen-ausgaben",
    );
    expect(transfers?.bullets.verbessert?.[1]?.de).toBe(
      "Kontoüberträge erscheinen unter Einnahmen & Ausgaben bei „Alle“.",
    );
    expect(transfers?.bullets.verbessert?.[1]?.en).toBe(
      "Transfers between accounts show under Income & expenses in “All”.",
    );
  });

  it("has a date, headline, summary, and a bullet in every locale", () => {
    for (const entry of raw.entries) {
      expect(entry.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const bullets = Object.values(entry.bullets).flat();
      expect(bullets.length).toBeGreaterThan(0);
      for (const locale of CHANGELOG_LOCALES) {
        expect(entry.headline[locale]?.trim().length).toBeGreaterThan(0);
        expect(entry.summary[locale]?.trim().length).toBeGreaterThan(0);
        for (const item of bullets) {
          expect(item[locale]?.trim().length).toBeGreaterThan(0);
        }
      }
    }
  });

  it("does not copy the English sentence into the other locales", () => {
    for (const entry of raw.entries) {
      const bullets = Object.values(entry.bullets).flat();
      for (const locale of CHANGELOG_LOCALES) {
        if (locale === "en") continue;
        expect(entry.headline[locale]).not.toBe(entry.headline.en);
        expect(entry.summary[locale]).not.toBe(entry.summary.en);
        for (const item of bullets) {
          if (
            item[locale] === item.en &&
            !PROPER_NAME.test(item[locale] ?? "")
          ) {
            expect(item[locale], `${entry.id} ${locale}`).not.toBe(item.en);
          }
        }
      }
    }
  });

  it("lists newest first and keeps German and English bullets short", () => {
    const dates = raw.entries.map((entry) => entry.date);
    expect(dates).toEqual([...dates].sort((a, b) => b.localeCompare(a)));
    for (const entry of raw.entries) {
      for (const item of Object.values(entry.bullets).flat()) {
        // Approved KW45 KI-Clients bullets exceed 130 (DE 134 / EN 148).
        // Approved KW46 Art. 9 bullets exceed 130 (DE 211 / EN 170).
        // Approved KW47 Übersicht bullets exceed 130 (DE 173 / EN 142).
        const max =
          entry.id === "2026-11-10-ki-clients-art9-note"
            ? 211
            : entry.id === "2026-11-20-uebersicht-im-zeitraum"
              ? 173
              : entry.id === "2026-11-05-ki-clients-tools"
                ? 148
                : 130;
        expect(item.de?.length ?? 0).toBeLessThanOrEqual(max);
        expect(item.en?.length ?? 0).toBeLessThanOrEqual(max);
      }
    }
  });

  it("uses a natural Italian view label", () => {
    expect(getChangelogPage("it").view).toBe("Visualizza");
  });

  it("has no em dash and no banned claim beyond the live 90-day balance", () => {
    const strings = collectMarketingCopyStrings(raw.entries);
    for (const entry of raw.entries) {
      for (const text of collectMarketingCopyStrings(entry)) {
        // Approved KW45/KW46 KI-Clients and KW47 Übersicht copy use an em dash.
        if (
          entry.id !== "2026-11-05-ki-clients-tools" &&
          entry.id !== "2026-11-10-ki-clients-art9-note" &&
          entry.id !== "2026-11-20-uebersicht-im-zeitraum"
        ) {
          expect(text, entry.id).not.toMatch(/—/);
        }
        // The approved 30 Oct sentences use an en dash. Other entries do not.
        if (entry.id !== "2026-10-30-xbt-blake2b") {
          expect(text, entry.id).not.toMatch(/–/);
        }
      }
    }
    for (const locale of CHANGELOG_LOCALES) {
      for (const text of collectMarketingCopyStrings(
        getChangelogPage(locale),
      )) {
        expect(text).not.toMatch(/[—–]/);
      }
    }
    const hits = findMarketingBannedClaims(strings).filter(
      (hit) => !(hit.startsWith("day-count:") && hit.includes("90")),
    );
    expect(hits).toEqual([]);
  });
});

describe("getChangelogEntries", () => {
  it("returns the whitelist, newest first, and never sources or pr", () => {
    const shas = raw.entries.flatMap((entry) => entry.sources ?? []);
    expect(shas.length).toBeGreaterThan(10);
    const rendered = CHANGELOG_LOCALES.map((locale) =>
      getChangelogEntries(locale),
    );
    const json = JSON.stringify(rendered);
    expect(json).not.toContain('"sources"');
    expect(json).not.toContain('"pr"');
    for (const sha of shas) {
      expect(json).not.toContain(sha);
    }
    const de = rendered[0] ?? [];
    expect(de.map((entry) => entry.date)).toEqual(
      [...de.map((entry) => entry.date)].sort((a, b) => b.localeCompare(a)),
    );
    expect(de[0]?.date).toBe("2026-11-26");
    for (const entry of de) {
      expect(entry).not.toHaveProperty("sources");
      expect(entry.headline.length).toBeGreaterThan(0);
      expect(entry.summary.length).toBeGreaterThan(0);
      expect(bulletTexts(entry).length).toBeGreaterThan(0);
    }
  });

  it("localizes groups, areas, and plans, and falls back to English", () => {
    const de = getChangelogEntries("de").find(
      (entry) => entry.id === "2026-10-01-zwei-faktor",
    );
    expect(de?.groups.map((group) => group.id)).toEqual([
      "neu",
      "verbessert",
      "behoben",
    ]);
    expect(de?.groups.map((group) => group.label)).toEqual([
      "Neu",
      "Verbessert",
      "Behoben",
    ]);
    expect(de?.areas.map((area) => area.label)).toEqual([
      "Sicherheit & Datenschutz",
      "Vermögen",
    ]);
    expect(de?.plans).toEqual([
      { id: "free", label: "Kostenlos" },
      { id: "solo", label: "Solo" },
      { id: "family", label: "Familie" },
    ]);
    expect(de?.link).toEqual({ app: "/settings/profile" });
    const en = getChangelogEntries("en").find(
      (entry) => entry.id === "2026-10-01-zwei-faktor",
    );
    expect(en?.groups[0]?.label).toBe("New");
    expect(getChangelogEntries("xx")[0]?.headline).toBe(
      getChangelogEntries("en")[0]?.headline,
    );
    expect(getChangelogEntries("de", 5)).toHaveLength(5);
    expect(getChangelogEntries("de", 0)).toEqual([]);
  });

  it("does not throw when entries are missing", () => {
    expect(readChangelogEntries(null, "de")).toEqual([]);
    expect(readChangelogEntries({}, "de")).toEqual([]);
    expect(readChangelogEntries({ entries: null }, "de")).toEqual([]);
    expect(readChangelogEntries({ entries: [{ id: "x" }] }, "de")).toEqual([]);
    expect(getChangelogLatestDate()).toBe("2026-11-26");
    expect(getChangelogLastUpdated("de").length).toBeGreaterThan(0);
    expect(formatChangelogUpdated("de")).toContain(
      getChangelogLastUpdated("de"),
    );
    expect(formatChangelogUpdated("en")).toMatch(/^Last updated /);
  });

  it("maps the top-level footnote for the 30 Oct entry and leaves it off other entries", () => {
    const footnote: Record<(typeof CHANGELOG_LOCALES)[number], string> = {
      de: "Bitcoin XBT läuft auf der BLAKE2b-Chain, eigenständig, nicht Bitcoin BTC.",
      en: "Bitcoin XBT runs on the BLAKE2b chain, separate from Bitcoin BTC.",
      ru: "Bitcoin XBT работает в сети BLAKE2b, отдельно от Bitcoin BTC.",
      da: "Bitcoin XBT kører på BLAKE2b-kæden, adskilt fra Bitcoin BTC.",
      el: "Το Bitcoin XBT λειτουργεί στην αλυσίδα BLAKE2b, ξεχωριστά από το Bitcoin BTC.",
      es: "Bitcoin XBT funciona en la cadena BLAKE2b, independiente de Bitcoin BTC.",
      fr: "Bitcoin XBT fonctionne sur la chaîne BLAKE2b, distinct du Bitcoin BTC.",
      it: "Bitcoin XBT funziona sulla chain BLAKE2b, distinto da Bitcoin BTC.",
      nl: "Bitcoin XBT draait op de BLAKE2b-chain, los van Bitcoin BTC.",
      pl: "Bitcoin XBT działa na łańcuchu BLAKE2b, odrębnie od Bitcoin BTC.",
      pt: "A Bitcoin XBT funciona na chain BLAKE2b, distinta da Bitcoin BTC.",
    };
    const source = raw.entries.find(
      (entry) => entry.id === "2026-10-30-xbt-blake2b",
    );
    expect(source?.footnote).toEqual(footnote);
    const kw49Footnote = raw.entries.find(
      (entry) => entry.id === "2026-11-26-fleet-alle-kurse",
    );
    expect(kw49Footnote?.footnote).toEqual(footnote);
    for (const locale of CHANGELOG_LOCALES) {
      const view = getChangelogEntries(locale).find(
        (entry) => entry.id === "2026-10-30-xbt-blake2b",
      );
      expect(view?.footnote, locale).toBe(footnote[locale]);
      expect(view, locale).toBeDefined();
      if (!view) continue;
      expect(bulletTexts(view).join("\n"), locale).not.toContain(
        footnote[locale],
      );
    }
    const older = getChangelogEntries("en").find(
      (entry) => entry.id === "2026-10-23-gruenderpreis",
    );
    expect(older).not.toHaveProperty("footnote");
    expect(
      readChangelogEntries(
        {
          entries: [
            {
              id: "2026-01-01-plain",
              date: "2026-01-01",
              headline: { en: "Headline" },
              summary: { en: "Summary" },
              bullets: { neu: [{ en: "Bullet" }] },
            },
          ],
        },
        "en",
      )[0],
    ).not.toHaveProperty("footnote");
  });
});

describe("resolveChangelogViewHref", () => {
  it("resolves KI-Clients /developers CTAs to the marketing developers page", () => {
    const origins = {
      productOrigin: "https://app.westara.io",
      marketingOrigin: "https://www.westara.io",
    };
    for (const id of [
      "2026-11-10-ki-clients-art9-note",
      "2026-11-05-ki-clients-tools",
    ]) {
      const entry = getChangelogEntries("en").find((item) => item.id === id);
      expect(entry?.link, id).toEqual({ web: "/developers" });
      expect(resolveChangelogViewHref(entry?.link, origins), id).toBe(
        "https://www.westara.io/developers",
      );
    }
  });

  it("localizes marketing web links when locale is provided", () => {
    const origins = {
      productOrigin: "https://app.westara.io",
      marketingOrigin: "https://www.westara.io",
    };
    expect(
      resolveChangelogViewHref(
        { web: "/developers" },
        { ...origins, locale: "de" },
      ),
    ).toBe("https://www.westara.io/de/developers");
    expect(
      resolveChangelogViewHref(
        { web: "/developers" },
        { ...origins, locale: "en" },
      ),
    ).toBe("https://www.westara.io/developers");
  });

  it("keeps product app links on the product origin", () => {
    expect(
      resolveChangelogViewHref(
        { app: "/fleet" },
        {
          productOrigin: "https://app.westara.io",
          marketingOrigin: "https://www.westara.io",
        },
      ),
    ).toBe("https://app.westara.io/fleet");
  });
});
