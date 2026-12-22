import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  isValidIbanFormat,
  parseIbanForStorage,
} from "@/lib/captain/accounts/account-iban-shared";
import { resolveHoldingLogo } from "@/lib/captain/holdings/holding-logo-shared";
import { XBT_MANUAL_FOOTNOTE_KEY } from "@/lib/captain/pricing/xbt-live-shared";
import {
  DEMO_E2E_HOST_MARKER,
  DEMO_SEED_ALLOWED_HOSTS,
} from "@/lib/demo/demo-seed-guard-shared";
import { CAPTAIN_LOCALES } from "@/lib/i18n/config";
import { monorepoRoot } from "@/lib/monorepo-root";
import {
  missingShowcasePriceBars,
  SHOWCASE_BILLING_PURGE_TABLES,
  SHOWCASE_COIN_HISTORY_DAYS,
  SHOWCASE_MEMBER_PURGE_TABLES,
  SHOWCASE_PRICE_LOG_DEFAULT,
  showcasePriceInstruments,
  showcasePriceKey,
} from "./showcase-price-plan";
import { auditShowcasePlan } from "./showcase-tenant-audit";
import {
  evaluateShowcaseChecks,
  formatShowcaseCheckLine,
  type ShowcaseCheckBook,
  showcaseCheckBookFromPlan,
} from "./showcase-tenant-checks";
import {
  SHOWCASE,
  SHOWCASE_CRYPTO_BUYS,
  SHOWCASE_EMAILS,
  SHOWCASE_PEOPLE,
} from "./showcase-tenant-config";
import {
  assessShowcaseMembers,
  classifyShowcaseHost,
  parseShowcaseArgv,
  type ShowcaseMemberRow,
  showcasePriceHostAllowed,
  showcaseWriteAllowed,
} from "./showcase-tenant-guard";
import { germanIban, showcaseIbanForStorage } from "./showcase-tenant-iban";
import {
  showcaseHoldingMark,
  showcaseLogoReport,
} from "./showcase-tenant-logos";
import { buildShowcasePlan } from "./showcase-tenant-plan";

const PROD =
  "postgres://captain_app:secret@ep-misty-silence-asv3urzz.c-4.eu-central-1.aws.neon.tech/neondb";

function markedRows(): ShowcaseMemberRow[] {
  return [
    {
      email: SHOWCASE_EMAILS.jan,
      householdId: "hh",
      householdName: SHOWCASE.householdName,
      isDemo: true,
      role: "owner",
    },
    {
      email: SHOWCASE_EMAILS.lena,
      householdId: "hh",
      householdName: SHOWCASE.householdName,
      isDemo: true,
      role: "member",
    },
    {
      email: SHOWCASE_EMAILS.mia,
      householdId: "hh",
      householdName: SHOWCASE.householdName,
      isDemo: true,
      role: "viewer",
    },
    {
      email: SHOWCASE_EMAILS.paul,
      householdId: "hh",
      householdName: SHOWCASE.householdName,
      isDemo: true,
      role: "viewer",
    },
  ];
}

describe("showcase guard", () => {
  it("refuses an unmarked household, a wrong name, and an extra member", () => {
    const rows = markedRows();
    const jan = rows[0];
    if (!jan) throw new Error("missing jan");
    const absent = assessShowcaseMembers([]);
    if (!absent.ok) throw new Error(absent.message);
    expect(absent.replace).toBe(false);
    expect(assessShowcaseMembers([{ ...jan, isDemo: false }]).ok).toBe(false);
    expect(
      assessShowcaseMembers([{ ...jan, householdName: "Other", isDemo: true }])
        .ok,
    ).toBe(false);
    expect(
      assessShowcaseMembers([
        ...rows,
        {
          email: "guest@westara.io",
          householdId: "hh",
          householdName: SHOWCASE.householdName,
          isDemo: true,
          role: "member",
        },
      ]).ok,
    ).toBe(false);
    expect(
      assessShowcaseMembers(rows.map((row) => ({ ...row, role: "member" }))).ok,
    ).toBe(false);
    expect(assessShowcaseMembers(rows)).toEqual({
      ok: true,
      householdId: "hh",
      replace: true,
    });
  });

  it("classifies hosts and refuses a write without the matching flag", () => {
    expect(
      classifyShowcaseHost(
        "postgres://captain_app:secret@localhost:5433/captains",
      ).hostClass,
    ).toBe("local");
    const e2e = DEMO_SEED_ALLOWED_HOSTS.find((host) =>
      host.includes(DEMO_E2E_HOST_MARKER),
    );
    expect(e2e).toBeTruthy();
    expect(classifyShowcaseHost(`postgres://u:p@${e2e}/db`).hostClass).toBe(
      "e2e",
    );
    expect(classifyShowcaseHost(PROD).hostClass).toBe("production");
    expect(() =>
      classifyShowcaseHost(
        `postgres://u:p@${DEMO_E2E_HOST_MARKER}-evil.example/db`,
      ),
    ).toThrow(/refused/);
    expect(() =>
      classifyShowcaseHost("postgres://u:p@localhost/db?host=evil"),
    ).toThrow(/refused/);
    expect(() => parseShowcaseArgv(["--nope"])).toThrow(/unknown flag/);
    expect(parseShowcaseArgv(["--login-out", "/tmp/login"]).loginOut).toBe(
      "/tmp/login",
    );
    expect(parseShowcaseArgv([]).priceLog).toBe(SHOWCASE_PRICE_LOG_DEFAULT);
    expect(parseShowcaseArgv(["--price-log", "/tmp/prices"]).priceLog).toBe(
      "/tmp/prices",
    );
    expect(parseShowcaseArgv(["--price-log=/tmp/prices"]).priceLog).toBe(
      "/tmp/prices",
    );
    expect(() => parseShowcaseArgv(["--price-log"])).toThrow(/price-log/);
    expect(
      showcasePriceHostAllowed({
        appHostClass: "local",
        appHost: "localhost",
        ownerHostClass: "local",
        ownerHost: "127.0.0.1",
        confirmProdDemo: false,
      }),
    ).toBe(true);
    expect(
      showcasePriceHostAllowed({
        appHostClass: "local",
        appHost: "localhost",
        ownerHostClass: "production",
        ownerHost: "ep-misty-silence-asv3urzz.c-4.eu-central-1.aws.neon.tech",
        confirmProdDemo: true,
      }),
    ).toBe(false);
    expect(
      showcaseWriteAllowed({
        hostClass: "local",
        execute: false,
        confirmProdDemo: false,
      }),
    ).toBe(false);
    expect(
      showcaseWriteAllowed({
        hostClass: "local",
        execute: true,
        confirmProdDemo: false,
      }),
    ).toBe(true);
    expect(
      showcaseWriteAllowed({
        hostClass: "production",
        execute: true,
        confirmProdDemo: false,
      }),
    ).toBe(false);
    expect(
      showcaseWriteAllowed({
        hostClass: "production",
        execute: true,
        confirmProdDemo: true,
      }),
    ).toBe(true);
  });
});

describe("showcase IBAN", () => {
  it("matches the app check and keeps last4 only", () => {
    expect(germanIban("37040044", "0532013000")).toBe("DE89370400440532013000");
    const fulls = Object.values(SHOWCASE.accountNumbers).map((account) => {
      const blz =
        account === SHOWCASE.accountNumbers.giroLena ||
        account === SHOWCASE.accountNumbers.notgroschen
          ? SHOWCASE.blz.ing
          : account === SHOWCASE.accountNumbers.joint
            ? SHOWCASE.blz.dkb
            : SHOWCASE.blz.sparkasseNuernberg;
      return showcaseIbanForStorage(blz, account);
    });
    expect(new Set(fulls.map((row) => row.full)).size).toBe(fulls.length);
    for (const row of fulls) {
      expect(row.full).toHaveLength(22);
      expect(isValidIbanFormat(row.full)).toBe(true);
      expect(parseIbanForStorage(row.full)).toEqual({
        iban: null,
        ibanLast4: row.ibanLast4,
      });
    }
  });
});

describe("showcase plan", () => {
  const plan = buildShowcasePlan();

  it("is identical on a second build", () => {
    const now = new Date("2026-11-03T12:00:00.000Z");
    expect(JSON.stringify(buildShowcasePlan(now))).toBe(
      JSON.stringify(buildShowcasePlan(now)),
    );
  });

  it("keeps the household identities", () => {
    expect(auditShowcasePlan(plan)).toEqual([]);
    const tampered = structuredClone(plan);
    const statement = tampered.statements[0];
    if (!statement) throw new Error("missing statement");
    statement.closingCents += 1;
    expect(auditShowcasePlan(tampered).length).toBeGreaterThan(0);
  });

  it("places crypto buys on the configured dates before the ETH sale", () => {
    for (const key of ["btc", "eth", "btcExchange", "xbt"] as const) {
      const holding = plan.holdings.find((row) => row.key === key);
      if (!holding) throw new Error(`missing ${key}`);
      const dates = plan.logbook
        .filter(
          (row) =>
            row.accountKey === holding.accountKey &&
            row.symbol === holding.symbol &&
            row.transactionType === "buy",
        )
        .map((row) => row.date)
        .sort();
      const expected = SHOWCASE_CRYPTO_BUYS[key].map((row) => row.date).sort();
      expect(dates).toEqual(expected);
    }
    const eth = plan.holdings.find((row) => row.key === "eth");
    const sale = plan.logbook.find(
      (row) =>
        row.accountKey === eth?.accountKey &&
        row.symbol === "ETH" &&
        row.transactionType === "sell",
    );
    expect(sale?.date).toBe("2026-04-16");
    expect(SHOWCASE_CRYPTO_BUYS.eth[0]?.date < "2026-04-16").toBe(true);
  });

  it("keeps a modest positive Giro year and the 325k identity", () => {
    const yearNet = (key: string) => {
      const row = plan.accounts.find((account) => account.key === key);
      if (!row || row.openingCents == null || row.endingCents == null) {
        throw new Error(`missing ${key}`);
      }
      return row.endingCents - row.openingCents;
    };
    const jan = yearNet("giroJan");
    const lena = yearNet("giroLena");
    expect(jan).toBe(124_000);
    expect(lena).toBe(38_000);
    expect(jan + lena).toBeGreaterThan(0);
    expect(jan + lena).toBeLessThan(250_000);
    expect(plan.netWorthCents).toBe(32_500_000);
    expect(auditShowcasePlan(plan)).toEqual([]);
  });

  it("seeds Jan's completed bank imports and two German chat threads", () => {
    expect(plan.importJobs.map((row) => row.filename)).toEqual([
      "Umsatz_2026-08_Sparkasse.csv",
      "Umsatz_2026-09_Sparkasse.csv",
      "CAMT053_2026-10_ING.xml",
    ]);
    expect(plan.importJobs.every((row) => row.owner === "jan")).toBe(true);
    expect(
      plan.importJobs.every(
        (row) =>
          row.status === "completed" && row.rowsImported === row.rowsTotal,
      ),
    ).toBe(true);
    expect(plan.counts.import_jobs).toBe(3);
    expect(plan.aiConversations.map((row) => row.title)).toEqual([
      "Sparplan auf den MSCI World",
      "Lebensmittel im Oktober",
    ]);
    expect(plan.aiConversations.every((row) => row.owner === "jan")).toBe(true);
    for (const thread of plan.aiConversations) {
      expect(thread.messages.map((message) => message.role)).toEqual([
        "user",
        "assistant",
      ]);
      expect(
        thread.messages.every((message) => message.content.length > 20),
      ).toBe(true);
    }
    expect(plan.counts.ai_conversations).toBe(2);
    const again = buildShowcasePlan();
    expect(again.importJobs.map((row) => row.id)).toEqual(
      plan.importJobs.map((row) => row.id),
    );
    expect(again.aiConversations.map((row) => row.id)).toEqual(
      plan.aiConversations.map((row) => row.id),
    );
  });

  it("resolves BTC, ETH, and XBT marks and keeps the footnote in every locale", () => {
    const report = showcaseLogoReport(plan);
    const holdings = report.filter((row) => row.group === "holding");
    const marksFor = (prefix: string) =>
      holdings
        .filter((row) => row.name.startsWith(prefix))
        .map((row) => row.mark);
    expect(marksFor("BTC ")).toEqual(["btc", "btc"]);
    expect(marksFor("ETH ")).toEqual(["crypto:ETH"]);
    expect(marksFor("BTCB2 ")).toEqual(["xbt"]);
    expect(holdings.some((row) => row.resolution === "initials")).toBe(false);
    for (const holding of plan.holdings) {
      const mark = showcaseHoldingMark(
        resolveHoldingLogo({
          symbol: holding.symbol,
          name: holding.name,
          isin: holding.isin,
          pricingTicker: holding.pricingTicker,
          assetClass: holding.assetClass,
        }),
      );
      if (holding.symbol === "BTC") expect(mark).toBe("btc");
      if (holding.symbol === "ETH") expect(mark).toBe("crypto:ETH");
      if (holding.symbol === "BTCB2") expect(mark).toBe("xbt");
      expect(mark).not.toBe("initials");
    }
    const parts = XBT_MANUAL_FOOTNOTE_KEY.split(".");
    for (const locale of CAPTAIN_LOCALES) {
      const body = JSON.parse(
        readFileSync(
          path.join(monorepoRoot(), "apps/westara/messages", `${locale}.json`),
          "utf8",
        ),
      ) as Record<string, unknown>;
      let cursor: unknown = body;
      for (const part of parts) {
        cursor = (cursor as Record<string, unknown>)[part];
      }
      expect(typeof cursor).toBe("string");
      const fleet = body.fleet as Record<string, unknown>;
      expect(typeof fleet.viewXbtNote).toBe("string");
    }
  });
});

function lineFor(
  book: ShowcaseCheckBook,
  rule: string,
  member: string,
  account: string | null,
) {
  const found = evaluateShowcaseChecks(book).find(
    (line) =>
      line.rule === rule && line.member === member && line.account === account,
  );
  if (!found) throw new Error(`missing ${rule} ${member} ${account ?? "*"}`);
  return found;
}

describe("showcase checks", () => {
  const plan = buildShowcasePlan();
  const book = showcaseCheckBookFromPlan(plan);

  it("passes every rule for the real book", () => {
    const lines = evaluateShowcaseChecks(book);
    expect(lines).toHaveLength((4 + plan.accounts.length) * 6);
    const giro = plan.accounts.find((row) => row.key === "giroJan");
    expect(giro?.openingCents).toBe(SHOWCASE.openingCents.giroJan);
    expect(giro?.endingCents).not.toBe(giro?.openingCents);
    const lena = plan.accounts.find((row) => row.key === "giroLena");
    const joint = plan.accounts.find((row) => row.key === "joint");
    expect(lena?.endingCents).not.toBe(lena?.openingCents);
    expect(joint?.endingCents).not.toBe(joint?.openingCents);
    expect(lineFor(book, "running", "jan", "giroJan").status).toBe("PASS");
    expect(lineFor(book, "running", "jan", "card").detail).toBe(
      "credit card excluded",
    );
    expect(lines.filter((line) => line.status === "FAIL")).toEqual([]);
    const net = lines.find((line) => line.rule === "networth");
    expect(net && formatShowcaseCheckLine(net)).toContain(
      "tolerance_cents=100",
    );
    expect(net && formatShowcaseCheckLine(net)).toContain(
      "target_cents=32500000",
    );
    for (const holding of plan.holdings) {
      const qty = Number(holding.quantity.toFixed(8));
      const price = Number(holding.price.toFixed(6));
      const value = Math.round(
        Number((holding.valueCents / 100).toFixed(2)) * 100,
      );
      expect(Math.round(qty * price * 100)).toBe(value);
    }
  });

  it("fails each rule when that fact is wrong", () => {
    const balance = structuredClone(book);
    const cash = balance.accounts.find((row) => row.key === "giroJan");
    if (!cash || cash.endingCents == null) throw new Error("missing giro");
    cash.endingCents += 100;
    expect(lineFor(balance, "balance", "jan", "giroJan").status).toBe("FAIL");
    expect(lineFor(balance, "balance", "jan", null).status).toBe("FAIL");

    const depot = structuredClone(book);
    const holding = depot.holdings[0];
    if (!holding) throw new Error("missing holding");
    holding.valueCents += 1;
    expect(
      lineFor(depot, "depot", holding.owner, holding.accountKey).status,
    ).toBe("FAIL");

    const budget = structuredClone(book);
    const rollup = budget.entries.find(
      (row) => row.rollup && row.actualCents > 0,
    );
    if (!rollup) throw new Error("missing rollup");
    rollup.actualCents += 1;
    expect(lineFor(budget, "budget", rollup.owner, null).status).toBe("FAIL");

    const blank = structuredClone(book);
    const booking = blank.bookings.find((row) => row.accountKey === "giroJan");
    if (!booking) throw new Error("missing booking");
    booking.category = " ";
    expect(lineFor(blank, "budget", "jan", "giroJan").status).toBe("FAIL");

    const worth = structuredClone(book);
    const home = worth.accounts.find((row) => row.key === "home");
    if (!home || home.yourValueCents == null) throw new Error("missing home");
    home.yourValueCents += 10_000;
    expect(lineFor(worth, "networth", "jan", null).status).toBe("FAIL");
    expect(lineFor(worth, "networth", "lena", "giroLena").status).toBe("FAIL");

    const empty = structuredClone(book);
    const gold = empty.accounts.find((row) => row.key === "gold");
    if (!gold) throw new Error("missing gold");
    gold.yourValueCents = 0;
    gold.endingCents = null;
    gold.remainingPrincipalCents = null;
    empty.bookings = empty.bookings.filter((row) => row.accountKey !== "gold");
    empty.holdings = empty.holdings.filter((row) => row.accountKey !== "gold");
    expect(lineFor(empty, "nonempty", "jan", "gold").status).toBe("FAIL");
    expect(lineFor(empty, "nonempty", "jan", null).status).toBe("FAIL");

    const moved = structuredClone(book);
    const salary = moved.bookings.find(
      (row) => row.accountKey === "giroJan" && row.flow === "income",
    );
    if (!salary) throw new Error("missing salary");
    salary.cents += 100;
    expect(lineFor(moved, "balance", "jan", "giroJan").status).toBe("FAIL");

    const dipped = structuredClone(book);
    dipped.bookings = [
      ...dipped.bookings,
      {
        owner: "jan",
        accountKey: "giroJan",
        date: "2025-11-02",
        category: "Account transfer",
        flow: "expense",
        cents: 10_000_000,
      },
      {
        owner: "jan",
        accountKey: "giroJan",
        date: "2025-11-03",
        category: "Account transfer",
        flow: "income",
        cents: 10_000_000,
      },
    ];
    expect(lineFor(dipped, "balance", "jan", "giroJan").status).toBe("PASS");
    expect(lineFor(dipped, "running", "jan", "giroJan").status).toBe("FAIL");
    expect(lineFor(dipped, "running", "jan", null).status).toBe("FAIL");
  });
});

describe("showcase price plan", () => {
  const plan = buildShowcasePlan();

  it("names the shared symbols once and drops bars that are already stored", () => {
    const instruments = showcasePriceInstruments(plan.holdings);
    expect(instruments.map((row) => row.storageSymbol)).toEqual([
      "0P00000G7B.F",
      "0P00000OXJ.F",
      "0P00000P01.F",
      "ALV.DE",
      "BTC",
      "BTCB2",
      "ETH",
      "EUNL.DE",
      "EXS1.DE",
      "MBG.DE",
      "SAP.DE",
      "SIE.DE",
      "VWCE.DE",
      "XMME.DE",
    ]);
    expect(
      instruments
        .filter((row) => row.quoteMode === "statement")
        .map((row) => row.storageSymbol),
    ).toEqual([]);
    expect(plan.watchlist.map((row) => row.symbol)).toEqual([
      "BMW.DE",
      "ADS.DE",
      "RHM.DE",
      "IFX.DE",
    ]);
    expect(plan.alerts).toHaveLength(2);
    expect(plan.counts.watchlist).toBe(4);
    expect(plan.counts.alerts).toBe(2);
    const existing = new Set([
      showcasePriceKey({
        symbol: "EUNL.DE",
        assetClass: "etf",
        date: "2026-10-01",
      }),
    ]);
    const bars = [
      {
        symbol: "EUNL.DE",
        assetClass: "etf" as const,
        date: "2026-10-01",
        close: 100,
        source: "yfinance",
      },
      {
        symbol: "EUNL.DE",
        assetClass: "etf" as const,
        date: "2026-10-02",
        close: 101,
        source: "yfinance",
      },
      {
        symbol: "EUNL.DE",
        assetClass: "etf" as const,
        date: "2026-10-03",
        close: 0,
        source: "yfinance",
      },
    ];
    const missing = missingShowcasePriceBars(existing, bars);
    expect(missing.map((row) => row.date)).toEqual(["2026-10-02"]);
    const next = new Set(existing);
    for (const row of missing) next.add(showcasePriceKey(row));
    expect(missingShowcasePriceBars(next, bars)).toEqual([]);
  });

  it("keeps shared price tables out of the purge lists", () => {
    const banned = ["price_history", "price_cache", "securities", "fx_rates"];
    for (const name of banned) {
      expect(SHOWCASE_MEMBER_PURGE_TABLES).not.toContain(name);
      expect(SHOWCASE_BILLING_PURGE_TABLES).not.toContain(name);
    }
    expect(SHOWCASE_MEMBER_PURGE_TABLES).toContain("watchlist");
    expect(SHOWCASE_MEMBER_PURGE_TABLES).toContain("alerts");
    expect(SHOWCASE_MEMBER_PURGE_TABLES).toContain("import_jobs");
    expect(SHOWCASE_MEMBER_PURGE_TABLES).toContain("ai_conversations");
    const seed = readFileSync(
      path.join(monorepoRoot(), "scripts/seed-demo-tenant.mts"),
      "utf8",
    );
    expect(seed).toContain("SHOWCASE_MEMBER_PURGE_TABLES");
    expect(seed).toContain('"watchlist"');
    expect(seed).toContain('"alerts"');
    expect(seed).toContain('"import_jobs"');
    expect(seed).toContain('"ai_conversations"');
    expect(seed).toContain("assertShowcaseCryptoGainsInBand");
    expect(seed).toContain("SHOWCASE_BILLING_PURGE_TABLES");
    expect(seed).not.toContain("DELETE FROM price_history");
    expect(SHOWCASE_COIN_HISTORY_DAYS).toBe(365);
    const fill = readFileSync(
      path.join(monorepoRoot(), "apps/westara/lib/demo/showcase-price-fill.ts"),
      "utf8",
    );
    expect(fill).toContain("SHOWCASE_COIN_HISTORY_DAYS");
    expect(fill).not.toContain("seedPriceHistoryForSymbol");
    const check = readFileSync(
      path.join(monorepoRoot(), "scripts/check-demo-tenant.mts"),
      "utf8",
    );
    expect(check).toContain("evaluateShowcaseChecks");
    expect(check).toContain("evaluateShowcasePriceMarks");
  });
});

describe("showcase full-year sample household", () => {
  const now = new Date("2026-11-05T10:00:00.000Z");
  const plan = buildShowcasePlan(now);

  it("covers Nov 2025–Oct 2026 bookings and keeps the 325k identity", () => {
    const months = [
      ...new Set(plan.bookings.map((row) => row.date.slice(0, 7))),
    ].sort();
    expect(months[0]).toBe("2025-11");
    expect(months).toContain("2026-10");
    expect(plan.netWorthCents).toBe(32_500_000);
    expect(plan.counts.contracts).toBeGreaterThanOrEqual(10);
    expect(plan.counts.budget_rules).toBeGreaterThanOrEqual(5);
    expect(plan.counts.goals).toBe(4);
  });

  it("keeps every Sparziel between 20% and 90% progress", () => {
    for (const goal of plan.goals) {
      const ending =
        plan.accounts.find((row) => row.key === goal.accountKey)?.endingCents ??
        0;
      const pct = ending / goal.targetCents;
      expect(pct, goal.name).toBeGreaterThanOrEqual(0.2);
      expect(pct, goal.name).toBeLessThanOrEqual(0.9);
    }
  });

  it("seeds two Portemonnaie wallets and a Bitcoin BTC holding", () => {
    const wallets = plan.accounts.filter((row) => row.isPortemonnaie);
    expect(wallets.map((row) => row.key).sort()).toEqual([
      "wallet",
      "walletLena",
    ]);
    expect(wallets.reduce((sum, row) => sum + (row.endingCents ?? 0), 0)).toBe(
      8_500,
    );
    const btc = plan.holdings.filter(
      (row) => row.symbol === "BTC" || row.assetClass === "bitcoin",
    );
    expect(btc.length).toBeGreaterThanOrEqual(1);
    expect(btc.some((row) => row.symbol === "BTC")).toBe(true);
  });

  it("never writes the banned XBT* label in demo sources", () => {
    const root = monorepoRoot();
    const paths = [
      "apps/westara/lib/demo/showcase-tenant-config.ts",
      "apps/westara/lib/demo/showcase-tenant-goals.ts",
      "apps/westara/lib/demo/showcase-tenant-plan.ts",
      "scripts/seed-demo-tenant.mts",
    ];
    for (const rel of paths) {
      const body = readFileSync(path.join(root, rel), "utf8");
      expect(body, rel).not.toContain("XBT*");
    }
  });

  it("matches Konten and Finanzwerte sections", () => {
    // Konten lists Sachwerte in their own section; Finanzwerte opens on Anlagen.
    expect(plan.counts.accounts).toBe(24);
    expect(plan.counts.accounts_konten).toBe(20);
    expect(plan.counts.accounts_sachwerte).toBe(4);
    expect(plan.counts.holdings).toBe(20);
    expect(plan.counts.holdings_anlagen).toBe(13);
    expect(plan.counts.holdings_bitcoin).toBe(4);
    expect(plan.counts.holdings_fonds).toBe(3);
    expect(
      plan.counts.holdings_anlagen +
        plan.counts.holdings_bitcoin +
        plan.counts.holdings_fonds,
    ).toBe(plan.counts.holdings);
  });

  it("gives Jan and Lena their own accounts, holdings, and bookings", () => {
    const people = plan.people.map((row) => row.key);
    for (const key of people) {
      expect(
        plan.accounts.some((row) => row.owner === key),
        key,
      ).toBe(true);
      expect(
        plan.holdings.some((row) => row.owner === key),
        key,
      ).toBe(true);
    }
    for (const key of ["jan", "lena"] as const) {
      expect(
        plan.bookings.some((row) => row.owner === key),
        key,
      ).toBe(true);
    }
    const jan = plan.memberViews.jan;
    const lena = plan.memberViews.lena;
    expect(lena.investedCents).toBeGreaterThan(0);
    expect(lena.investedCents).not.toBe(jan.investedCents);
    expect(lena.accounts).not.toBe(jan.accounts);
    for (const account of plan.accounts) {
      if (account.attribution === "mine") {
        expect(account.ownerLabel, account.key).toBe(
          plan.people.find((row) => row.key === account.owner)?.name,
        );
      }
    }
    for (const goal of plan.goals) {
      const account = plan.accounts.find((row) => row.key === goal.accountKey);
      // A viewer's Sparkonto goal sits with Jan (0195: only owner/member write goals).
      const viewerAccount =
        account != null && SHOWCASE_PEOPLE[account.owner].role === "viewer";
      expect(goal.owner, goal.name).toBe(
        viewerAccount ? "jan" : account?.owner,
      );
    }
  });

  it("names Bitcoin rows in full and never writes a bare XBT label", () => {
    const labels = [
      ...plan.accounts.map((row) => row.name),
      ...plan.holdings.map((row) => row.name),
      ...plan.bookings.map((row) => row.payee),
      ...plan.logbook.map((row) => row.name),
    ];
    for (const label of labels) {
      expect(label).not.toMatch(/(^|[^n] )XBT|^XBT/);
      if (/XBT/.test(label)) expect(label).toContain("Bitcoin XBT");
    }
    expect(plan.accounts.find((row) => row.key === "xbtWallet")?.name).toBe(
      "Bitcoin XBT Wallet",
    );
    expect(plan.accounts.find((row) => row.key === "btcWallet")?.name).toBe(
      "Bitcoin BTC Wallet",
    );
  });

  it("prices Bitcoin XBT near its reference, not a few cents", () => {
    const xbt = plan.holdings.find((row) => row.key === "xbt");
    expect(xbt?.price).toBeGreaterThan(150);
    expect(xbt?.price).toBeLessThan(500);
    for (const row of plan.logbook) {
      if (row.symbol !== "BTCB2" || row.transactionType !== "buy") continue;
      expect(row.price).toBeGreaterThan(150);
      expect(row.price).toBeLessThan(500);
    }
  });

  it("drops Kontotransfer budget lines and keeps sort orders unique", () => {
    expect(
      plan.entries.filter((row) => row.category === "Account transfer"),
    ).toEqual([]);
    expect(
      plan.entries.some(
        (row) => row.plannedCents === 0 && row.actualCents === 0,
      ),
    ).toBe(false);
    const orders = plan.accounts.map((row) => row.sortOrder);
    expect(new Set(orders).size).toBe(orders.length);
  });

  it("links each Portemonnaie to its owner's Giro with symmetric labels", () => {
    const wallets = plan.accounts.filter((row) => row.isPortemonnaie);
    expect(wallets.map((row) => row.name).sort()).toEqual([
      "Portemonnaie Jan",
      "Portemonnaie Lena",
    ]);
    expect(
      plan.cashLinks.map((row) => [row.owner, row.bankKey, row.walletKey]),
    ).toEqual([
      ["jan", "giroJan", "wallet"],
      ["lena", "giroLena", "walletLena"],
    ]);
    expect(plan.counts.cash_wallet_links).toBe(2);
    const ids = plan.cashLinks.map((row) => row.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("keeps one Sparziel per Sparkonto so Sparziele and Übersicht agree", () => {
    const keys = plan.goals.map((row) => row.accountKey);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("builds identical stable ids on a second run so a reseed cannot duplicate", () => {
    const first = buildShowcasePlan(now);
    const second = buildShowcasePlan(now);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));

    const idSets = [
      first.people.map((row) => row.id),
      first.accounts.map((row) => row.id),
      first.holdings.map((row) => row.id),
      first.bookings.map((row) => row.id),
      first.contracts.map((row) => row.id),
      first.rules.map((row) => row.id),
      first.goals.map((row) => row.id),
      first.entries.map((row) => row.id),
    ];
    for (const ids of idSets) {
      expect(new Set(ids).size).toBe(ids.length);
    }
    expect(second.people.map((row) => row.id)).toEqual(
      first.people.map((row) => row.id),
    );
    expect(second.bookings.map((row) => row.id)).toEqual(
      first.bookings.map((row) => row.id),
    );
    expect(second.goals.map((row) => row.id)).toEqual(
      first.goals.map((row) => row.id),
    );
  });
});
