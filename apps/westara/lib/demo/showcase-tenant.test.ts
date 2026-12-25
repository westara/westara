import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  isValidIbanFormat,
  parseIbanForStorage,
} from "@/lib/captain/accounts/account-iban-shared";
import {
  DEMO_E2E_HOST_MARKER,
  DEMO_SEED_ALLOWED_HOSTS,
} from "@/lib/demo/demo-seed-guard-shared";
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
import { showcaseLogoReport } from "./showcase-tenant-logos";
import { buildShowcasePlan } from "./showcase-tenant-plan";

const PROD =
  "postgres://captain_app:secret@ep-example-prod-000000.c-4.eu-central-1.aws.neon.tech/neondb";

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
  ];
}

/**
 * Upper bound for flat or down month-end deltas (<= 150 EUR) on the replayed
 * net-worth curve. Raised from 5 to 6 in #552 when the curve became realistic:
 * the lower bound of 2 and one real decline keep it from being a straight line,
 * the upper bound keeps it from reading as a flat or falling book.
 */
const MAX_DOWN_OR_FLAT_MONTHS = 6;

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
    expect(parseShowcaseArgv([]).loginOut).toBe(
      path.join(tmpdir(), "westara-showcase.login"),
    );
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
        ownerHost: "ep-example-prod-000000.c-4.eu-central-1.aws.neon.tech",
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
        account === SHOWCASE.accountNumbers.giroLena
          ? SHOWCASE.blz.dkb
          : account === SHOWCASE.accountNumbers.notgroschen ||
              account === SHOWCASE.accountNumbers.festgeld
            ? SHOWCASE.blz.ing
            : SHOWCASE.blz.sparkasse;
      return showcaseIbanForStorage(blz, account);
    });
    expect(new Set(fulls.map((row) => row.full)).size).toBe(fulls.length);
    for (const row of fulls) {
      expect(row.full).toHaveLength(22);
      expect(isValidIbanFormat(row.full)).toBe(true);
      expect(row.iban).toBeNull();
      expect(parseIbanForStorage(row.full).ibanLast4).toBe(row.ibanLast4);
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

  it("records a small realized SAP equity sale on 2026-04-16 and watch-only BTC/XBT sleeve", () => {
    const sap = plan.holdings.find((row) => row.key === "sap");
    if (!sap) throw new Error("missing sap");
    const sale = plan.logbook.find(
      (row) =>
        row.accountKey === sap.accountKey &&
        row.symbol === "SAP" &&
        row.transactionType === "sell",
    );
    expect(sale?.date).toBe("2026-04-16");
    const btc = plan.holdings.filter((row) => row.assetClass === "bitcoin");
    expect(btc.map((row) => row.symbol).sort()).toEqual(["BTC", "BTCB2"]);
    expect(btc.reduce((s, r) => s + r.valueCents, 0)).toBe(150_000);
  });

  it("keeps a modest positive Giro year and the 206k identity", () => {
    const yearNet = (key: string) => {
      const row = plan.accounts.find((account) => account.key === key);
      if (!row || row.openingCents == null || row.endingCents == null) {
        throw new Error(`missing ${key}`);
      }
      return row.endingCents - row.openingCents;
    };
    const jan = yearNet("giroJan");
    const lena = yearNet("giroLena");
    expect(jan).toBe(100_000);
    expect(lena).toBe(38_000);
    expect(jan + lena).toBeGreaterThan(0);
    expect(jan + lena).toBeLessThan(250_000);
    expect(plan.netWorthCents).toBe(20_600_000);
    expect(auditShowcasePlan(plan)).toEqual([]);
  });

  it("seeds Jan's completed bank imports and two German chat threads", () => {
    expect(plan.importJobs.map((row) => row.filename)).toEqual([
      "Umsatz_2026-10_Sparkasse.csv",
      "Umsatz_2026-11_Sparkasse.csv",
      "Umsatz_2026-12_DKB.csv",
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

  it("resolves market holding marks without initials fallback", () => {
    const report = showcaseLogoReport(plan);
    const holdings = report.filter(
      (row) =>
        row.group === "holding" &&
        !row.name.startsWith("NWF01") &&
        !row.name.startsWith("RBF02"),
    );
    expect(holdings.length).toBeGreaterThanOrEqual(6);
    expect(holdings.some((row) => row.resolution === "initials")).toBe(false);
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
    expect(lines).toHaveLength((plan.people.length + plan.accounts.length) * 6);
    const giro = plan.accounts.find((row) => row.key === "giroJan");
    expect(giro?.openingCents).toBeGreaterThan(0);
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
      "target_cents=20600000",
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
    const carMain = empty.accounts.find((row) => row.key === "carMain");
    if (!carMain) throw new Error("missing carMain");
    carMain.yourValueCents = 0;
    carMain.endingCents = null;
    carMain.remainingPrincipalCents = null;
    empty.bookings = empty.bookings.filter(
      (row) => row.accountKey !== "carMain",
    );
    empty.holdings = empty.holdings.filter(
      (row) => row.accountKey !== "carMain",
    );
    expect(lineFor(empty, "nonempty", "jan", "carMain").status).toBe("FAIL");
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
      "ALV.DE",
      "BTC-EUR",
      "EUNL.DE",
      "SAP.DE",
      "SIE.DE",
      "VWCE.DE",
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

  it("covers full calendar year 2026 bookings and keeps the 206k identity", () => {
    const months = [
      ...new Set(plan.bookings.map((row) => row.date.slice(0, 7))),
    ].sort();
    expect(months[0]).toBe("2026-01");
    expect(months).toContain("2026-12");
    expect(plan.netWorthCents).toBe(20_600_000);
    expect(plan.counts.contracts).toBeGreaterThanOrEqual(10);
    expect(plan.counts.budget_rules).toBeGreaterThanOrEqual(5);
    expect(plan.counts.goals).toBe(3);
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

  it("seeds two Portemonnaie wallets and small watch-only BTC/XBT sleeve (no trading)", () => {
    const wallets = plan.accounts.filter((row) => row.isPortemonnaie);
    expect(wallets.map((row) => row.name)).toEqual([
      "Portemonnaie Jan",
      "Portemonnaie Lena",
    ]);
    expect(wallets.reduce((sum, row) => sum + (row.endingCents ?? 0), 0)).toBe(
      8_500,
    );
    expect(
      plan.accounts.some((row) => row.accountType === "btc_exchange"),
    ).toBe(false);
    const btcAccounts = plan.accounts.filter(
      (row) => row.accountType === "btc_wallet",
    );
    expect(btcAccounts.map((row) => row.network).sort()).toEqual([
      "bitcoin",
      "xbt",
    ]);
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
    expect(plan.counts.accounts).toBe(19);
    expect(plan.counts.accounts_konten).toBe(15);
    const nonWalletBankCash = plan.accounts.filter(
      (row) => row.accountType === "bank_cash" && !row.isPortemonnaie,
    );
    expect(nonWalletBankCash).toHaveLength(5);
    expect(plan.counts.accounts_sachwerte).toBe(4);
    expect(plan.counts.holdings).toBe(10);
    expect(plan.counts.holdings_anlagen).toBe(6);
    expect(plan.counts.holdings_bitcoin).toBe(1);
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

  it("uses approved DE/EU banks and merchants as plain labels with no forbidden partnership/exchange wording", () => {
    const institutions = new Set(
      plan.accounts.map((row) => row.institutionName).filter(Boolean),
    );
    for (const bank of [
      "Sparkasse",
      "Deutsche Bank",
      "ING",
      "DKB",
      "Postbank",
      "Santander",
    ]) {
      expect(institutions.has(bank), `missing bank ${bank}`).toBe(true);
    }
    const forbidden = [
      /\bpartner\b/i,
      /\bofficial\b/i,
      /\boffiziell/i,
      /\bcertified\b/i,
      /trusted by/i,
      /\bBinance\b/i,
      /\bCoinbase\b/i,
      /\bKraken\b/i,
      /\bEthereum\b/i,
      /\bETH\b/,
    ];
    const labels = [
      ...plan.accounts.flatMap((row) => [row.name, row.institutionName ?? ""]),
      ...plan.contracts.map((row) => row.name),
      ...plan.bookings.map((row) => row.payee),
      ...plan.goals.map((row) => row.name),
      ...plan.importJobs.map((row) => row.filename),
      ...plan.alerts.map((row) => row.symbol),
    ];
    for (const label of labels) {
      for (const re of forbidden) {
        expect(label, `forbidden brand/crypto in "${label}"`).not.toMatch(re);
      }
    }
  });

  it("calibrates Scio v2 family balance sheet, realistic monthly curve, and /reports/aum", () => {
    expect(plan.netWorthCents).toBe(20_600_000);
    expect(plan.sachwerteCents).toBe(40_150_000);
    expect(plan.mortgageCents).toBe(27_200_000);
    expect(plan.cashAndBausparCents).toBe(2_650_000);
    expect(plan.holdingsCents).toBe(5_000_000);
    expect(plan.people).toHaveLength(3);

    // /reports/aum (year_end_aum) populated for 2022–2025 with zero BTC and 2025 matching snapshot
    expect(plan.yearEndAum.map((row) => row.year)).toEqual([
      2022, 2023, 2024, 2025, 2026,
    ]);
    expect(
      plan.yearEndAum
        .filter((r) => r.year <= 2024)
        .every((r) => r.btcCents === 0),
    ).toBe(true);
    expect(
      plan.yearEndAum
        .filter((r) => r.year >= 2025)
        .every((r) => r.btcCents > 0),
    ).toBe(true);
    const dec2025Snap = plan.snapshots
      .filter((row) => row.date === "2025-12-31")
      .reduce((sum, row) => sum + row.totalCents, 0);
    expect(
      plan.yearEndAum.find((row) => row.year === 2025)?.totalAumCents,
    ).toBe(dec2025Snap);

    // Realistic monthly net-worth curve: 2–5 flat/down months per year, no synthetic sawtooth
    const dailyTotals = new Map<string, number>();
    for (const row of plan.snapshots) {
      dailyTotals.set(
        row.date,
        (dailyTotals.get(row.date) ?? 0) + row.totalCents,
      );
    }
    const byMonth = new Map<string, { date: string; total: number }>();
    for (const [date, total] of dailyTotals) {
      const m = date.slice(0, 7);
      const prev = byMonth.get(m);
      if (!prev || date > prev.date) byMonth.set(m, { date, total });
    }
    const monthEnds = [...byMonth.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, v]) => v.total);
    const deltas = monthEnds.slice(1).map((v, i) => v - (monthEnds[i] ?? v));
    const downOrFlat = deltas.filter((d) => d <= 15_000);
    expect(downOrFlat.length).toBeGreaterThanOrEqual(2);
    expect(downOrFlat.length).toBeLessThanOrEqual(MAX_DOWN_OR_FLAT_MONTHS);
    expect(deltas.some((d) => d < 0)).toBe(true);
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

  it("keeps December budget honest without an Other Income plug and aligns 2025-12-31 with 2026-01-01", () => {
    const decPlan = buildShowcasePlan(new Date("2026-12-23T12:00:00.000Z"));
    const decEntries = decPlan.entries.filter(
      (row) => row.year === 2026 && row.month === 12,
    );
    expect(
      decEntries.filter((row) => row.category === "Other Income"),
    ).toHaveLength(0);
    const decPlanIncome = decEntries
      .filter((row) => row.flow === "income")
      .reduce((sum, row) => sum + row.plannedCents, 0);
    const decPlanExpense = decEntries
      .filter((row) => row.flow === "expense")
      .reduce((sum, row) => sum + row.plannedCents, 0);
    expect(decPlanIncome).toBeGreaterThan(0);
    expect(decPlanIncome - decPlanExpense).toBeLessThan(0);

    // 2026-01-01 is New Year's Day (German bank & exchange holiday): no cash jump vs 2025-12-31,
    // so YTD (starts 2026-01-01) and 1J ("Seit 31.12.2025", starts 2025-12-31) agree.
    expect(
      decPlan.bookings.filter((row) => row.date === "2026-01-01"),
    ).toHaveLength(0);
    const sumOn = (date: string) =>
      decPlan.snapshots
        .filter((row) => row.date === date)
        .reduce((sum, row) => sum + row.totalCents, 0);
    const dec31 = sumOn("2025-12-31");
    const jan01 = sumOn("2026-01-01");
    expect(Math.abs(jan01 - dec31) / dec31).toBeLessThan(0.001);
  });
});
