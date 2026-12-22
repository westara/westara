import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  buildDataStatusRows,
  type DataStatusSnapshot,
  EMPTY_DATA_STATUS_SNAPSHOT,
  toBankStatusInputs,
} from "@/lib/captain/integrations/data-status-shared";

import { DataStatusPanel } from "./data-status-panel";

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
];

const NOW = Date.parse("2026-12-09T12:00:00Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();

function render(snapshot: DataStatusSnapshot, locale = "de"): string {
  const messages = JSON.parse(
    readFileSync(path.join(appRoot, "messages", `${locale}.json`), "utf8"),
  );
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale={locale}
      messages={messages}
      timeZone="Europe/Berlin"
    >
      <DataStatusPanel rows={buildDataStatusRows(snapshot, NOW)} />
    </NextIntlClientProvider>,
  );
}

const healthy: DataStatusSnapshot = {
  equitiesFetchedAt: ago(5 * 60_000),
  bitcoinFetchedAt: ago(5 * 60_000),
  fx: { fetchedAt: ago(3_600_000), asOfDate: "2026-12-09" },
  chain: [{ status: "active", lastSuccessSyncedAt: ago(3_600_000) }],
  bank: [{ status: "linked", lastSyncedAt: ago(3_600_000) }],
};

describe("DataStatusPanel", () => {
  it("renders the five rows in order (de)", () => {
    const html = render(healthy);
    const labels = [
      "Aktien und ETFs",
      "Wechselkurse (FX)",
      "Bitcoin BTC, Kurs",
      "Bitcoin BTC, Kette",
      "Bankabruf",
    ];
    const positions = labels.map((l) => html.indexOf(l));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(html).toContain('id="datenstand"');
  });

  it("household without chain and bank renders notConnected without throwing", () => {
    const html = render({
      ...EMPTY_DATA_STATUS_SNAPSHOT,
      equitiesFetchedAt: ago(60_000),
    });
    expect(html.match(/Nicht verbunden/g)?.length).toBe(2);
    expect(html).toContain("Kein Kurs");
  });

  it("a down equities row leaves the other rows unchanged", () => {
    const base = render(healthy);
    const down = render({ ...healthy, equitiesFetchedAt: ago(3 * 3_600_000) });
    expect(down).toContain("Nicht erreichbar");
    expect(base).not.toContain("Nicht erreichbar");
    const tail = (html: string) => html.slice(html.indexOf("Wechselkurse"));
    expect(tail(down)).toBe(tail(base));
  });

  it("shows the FX row as a reference, not live", () => {
    const html = render(healthy);
    expect(html).toContain("Tageskurs");
    expect(html).toContain("Referenz vom");
  });

  it.each(LOCALES)("renders in %s with no unresolved keys", (locale) => {
    const html = render(healthy, locale);
    expect(html).not.toContain("dataStatus.");
    expect(html).not.toContain("settingsIntegrations");
    expect(html).toContain("Bitcoin BTC");
  });
});

describe("DataStatusPanel leak test", () => {
  const HOST = "esplora.example-indexer.test";
  const KEY = "sk_test_AAAABBBBCCCCDDDD1234567890";
  const BANK = "Testbank Musterstadt AG";
  const PROVIDER = "finapi-sandbox-provider";
  const IBAN = "DE00123456780000000000";
  const ERROR_TEXT = "ECONNREFUSED upstream failure";

  // Input objects carry extra fields on purpose; the types must strip them.
  const dirtyBank = [
    {
      status: "linked",
      lastSyncedAt: ago(3_600_000),
      institutionName: BANK,
      provider: PROVIDER,
      ibanMasked: IBAN,
      lastError: ERROR_TEXT,
    },
    {
      status: "error",
      lastSyncedAt: null,
      institutionName: BANK,
      provider: PROVIDER,
      ibanMasked: IBAN,
      lastError: ERROR_TEXT,
    },
  ];
  const dirtyChain = [
    {
      status: "error",
      lastSuccessSyncedAt: ago(3_600_000),
      indexerDisplayHost: HOST,
      indexerUrl: `https://${HOST}/api?key=${KEY}`,
      lastError: ERROR_TEXT,
    },
  ];

  it.each(LOCALES)(
    "HTML holds no host, key, name, IBAN or count (%s)",
    (locale) => {
      const snapshot: DataStatusSnapshot = {
        ...healthy,
        chain: dirtyChain,
        bank: toBankStatusInputs(dirtyBank),
      };
      const html = render(snapshot, locale);
      for (const secret of [HOST, KEY, BANK, PROVIDER, IBAN, ERROR_TEXT]) {
        expect(html).not.toContain(secret);
      }
      // No counts: "2 connections", "2 Konten", "×2" and similar.
      const visible = html.replace(/<[^>]*>/g, " ");
      expect(visible).not.toMatch(
        /\b\d+\s*(connections?|accounts?|konten|verbindungen|banken)\b/i,
      );
      expect(visible).not.toMatch(/[×]\s?\d|\b\d+\s?[×x]\b/);
    },
  );

  it("row objects expose only id, state and two timestamps", () => {
    const rows = buildDataStatusRows(
      { ...healthy, chain: dirtyChain, bank: toBankStatusInputs(dirtyBank) },
      NOW,
    );
    for (const row of rows) {
      expect(Object.keys(row).sort()).toEqual([
        "id",
        "referenceDate",
        "state",
        "updatedAt",
      ]);
    }
    expect(JSON.stringify(rows)).not.toContain(HOST);
  });
});
