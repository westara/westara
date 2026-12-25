import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const scope = {
  actorUserId: "user-synth",
  role: "owner",
  filter: { kind: "me" },
  filterUserIds: ["user-synth"],
  memberUserIds: ["user-synth"],
};

const txLog: string[] = [];
/** Row-lock modes requested on the account select. */
const lockLog: string[] = [];

vi.mock("@/lib/household/ledger-scope", () => ({
  resolveHouseholdLedgerScope: vi.fn(async () => scope),
  assertLedgerWriteUserId: vi.fn(() => "user-synth"),
  ledgerUserIdPredicate: vi.fn(() => undefined),
  withHouseholdLedgerDb: vi.fn(),
  withHouseholdLedgerWrite: vi.fn(
    async (_scope: unknown, fn: (db: unknown) => Promise<unknown>) => {
      txLog.push("tx:begin");
      try {
        const out = await fn(fakeDb());
        txLog.push("tx:commit");
        return out;
      } catch (err) {
        txLog.push("tx:rollback");
        throw err;
      }
    },
  ),
}));

vi.mock("@/lib/household/ledger-scope-shared", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/lib/household/ledger-scope-shared")
  >()),
  canWriteHouseholdLedgerRow: vi.fn(() => true),
}));

vi.mock("@/lib/captain/fleet/holdings-projection", () => ({
  readCanonicalCashOpeningBalance: vi.fn(),
  upsertOpeningBalanceTransaction: vi.fn(async () => {
    txLog.push("write:opening");
  }),
  rebuildAllHoldingsWithDb: vi.fn(async () => {
    txLog.push("write:holdings");
  }),
  rebuildAllHoldings: vi.fn(),
}));

vi.mock("@/lib/captain/fleet/invalidate-fleet-caches", () => ({
  revalidateFleetBridgeCachesForActorAndOwner: vi.fn(async () => {
    txLog.push("revalidate");
  }),
}));

vi.mock("@/lib/captain/fx/fx-service", () => ({
  getHistoricalFxRate: vi.fn(async () => 1),
}));

vi.mock("@/lib/captain/pricing/price-service", () => ({
  applyCachedPricesInDb: vi.fn(async () => {
    txLog.push("write:prices");
  }),
}));

// The IBAN card signal has its own tests; here only the server guard is under
// test, with the synthetic DE00 placeholders this file allows (T14).
vi.mock(
  "@/lib/captain/budget/bank-import-card-signal-shared",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("@/lib/captain/budget/bank-import-card-signal-shared")
    >()),
    bankImportIbanProductKind: vi.fn((iban: string | null | undefined) =>
      iban === "DE00 0000 0000 0000 0000 01"
        ? "card"
        : iban === "DE00 0000 0000 0000 0000 02"
          ? "giro"
          : null,
    ),
  }),
);

vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

/** Revealed `accounts.iban` of the locked row (household envelope is mocked). */
let storedIban: string | null = null;
vi.mock("@/lib/captain/accounts/accounts-iban-match", () => ({
  revealStoredAccountIban: vi.fn(async () => storedIban),
}));

/** Account name per test (default a Giro). */
let accountName = "SYNTH Giro";

/** First select = account row, second = profile. */
function fakeDb() {
  let call = 0;
  const rowsFor = () =>
    call++ === 0
      ? [
          {
            id: "acct-synth",
            userId: "user-synth",
            name: accountName,
            accountType: "bank_cash",
            nativeCurrency: "EUR",
          },
        ]
      : [{ baseCurrency: "EUR" }];
  return {
    select: () => ({
      from: () => ({
        where: () => {
          const rows = rowsFor();
          return Object.assign(Promise.resolve(rows), {
            limit: () => Promise.resolve(rows),
            for: (mode: string) => {
              lockLog.push(mode);
              return Promise.resolve(rows);
            },
          });
        },
      }),
    }),
  };
}

import {
  readCanonicalCashOpeningBalance,
  upsertOpeningBalanceTransaction,
} from "@/lib/captain/fleet/holdings-projection";
import { applyCashBalanceSnapshot } from "@/lib/captain/import/cash-snapshot";
import { CashSnapshotError } from "@/lib/captain/import/cash-snapshot-errors-shared";
import { formatImportCashOpeningPreviousForLocale } from "@/lib/captain/import/import-copy-server";
import { logger } from "@/lib/logger";

const PRIOR = {
  id: "tx-prior",
  siblingIds: [],
  quantity: 20,
  notes: "Bank statement closing",
  transactionDate: "2023-09-01",
};

describe("applyCashBalanceSnapshot stale guard (H1c)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    txLog.length = 0;
    lockLog.length = 0;
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2023-10-01T08:00:00Z"));
    vi.mocked(readCanonicalCashOpeningBalance).mockResolvedValue(PRIOR);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("older asOf → staleAsOf before any write, rebuild, or revalidate (S2-5)", async () => {
    const run = applyCashBalanceSnapshot(
      "user-synth",
      { accountId: "acct-synth", balanceEur: 16.85, asOfDate: "2023-08-01" },
      { locale: "de" },
    );
    await expect(run).rejects.toBeInstanceOf(CashSnapshotError);
    await expect(run).rejects.toMatchObject({ code: "staleAsOf" });
    expect(upsertOpeningBalanceTransaction).not.toHaveBeenCalled();
    expect(txLog).toEqual(["tx:begin", "tx:rollback"]);
  });

  it("force → writes inside the one transaction with a server-built 'vorher' note", async () => {
    await applyCashBalanceSnapshot(
      "user-synth",
      {
        accountId: "acct-synth",
        balanceEur: 16.85,
        asOfDate: "2023-08-01",
        force: true,
      },
      { locale: "de" },
    );
    expect(txLog).toEqual([
      "tx:begin",
      "write:opening",
      "write:holdings",
      "write:prices",
      "tx:commit",
      "revalidate",
    ]);
    const [, , input] = vi.mocked(upsertOpeningBalanceTransaction).mock
      .calls[0] as unknown as [
      unknown,
      string,
      { notes: string; quantity: number; transactionDate: string },
    ];
    expect(input.quantity).toBe(16.85);
    expect(input.transactionDate).toBe("2023-08-01");
    expect(input.notes).toContain("vorher 20,00\u00a0€ @ 01.09.2023");
  });

  it("pin: same date, newer amount → written without force", async () => {
    await applyCashBalanceSnapshot(
      "user-synth",
      { accountId: "acct-synth", balanceEur: 25, asOfDate: "2023-09-01" },
      { locale: "de" },
    );
    expect(upsertOpeningBalanceTransaction).toHaveBeenCalledTimes(1);
  });

  it("logs old balance, new closing and the difference (card 353242427)", async () => {
    await applyCashBalanceSnapshot(
      "user-synth",
      {
        accountId: "acct-synth",
        balanceEur: 16.85,
        asOfDate: "2023-09-30",
        notesKind: "statement_closing",
      },
      { locale: "de" },
    );
    expect(logger.info).toHaveBeenCalledWith("cash_snapshot.applied", {
      accountId: "acct-synth",
      source: "statement_closing",
      asOfDate: "2023-09-30",
      balanceEur: 16.85,
      previousAsOf: "2023-09-01",
      previousBalanceEur: 20,
      differenceEur: -3.15,
      forced: false,
    });
  });

  it("a refused older as-of logs no applied line", async () => {
    await expect(
      applyCashBalanceSnapshot(
        "user-synth",
        { accountId: "acct-synth", balanceEur: 16.85, asOfDate: "2023-08-01" },
        { locale: "de" },
      ),
    ).rejects.toMatchObject({ code: "staleAsOf" });
    expect(logger.info).not.toHaveBeenCalledWith(
      "cash_snapshot.applied",
      expect.anything(),
    );
  });

  it("pin: first snapshot (no stored opening) → written, no previous note", async () => {
    vi.mocked(readCanonicalCashOpeningBalance).mockResolvedValue(null);
    await applyCashBalanceSnapshot(
      "user-synth",
      { accountId: "acct-synth", balanceEur: 25, asOfDate: "2023-01-01" },
      { locale: "de" },
    );
    const [, , input] = vi.mocked(upsertOpeningBalanceTransaction).mock
      .calls[0] as unknown as [unknown, string, { notes: string }];
    expect(input.notes).not.toContain("vorher");
  });

  it("note keeps one previous value only (no stacking of older notes)", async () => {
    vi.mocked(readCanonicalCashOpeningBalance).mockResolvedValue({
      ...PRIOR,
      notes: "Bank statement closing · vorher 5.00\u00a0€ @ 2023-07-01",
    });
    await applyCashBalanceSnapshot(
      "user-synth",
      { accountId: "acct-synth", balanceEur: 30, asOfDate: "2023-09-02" },
      { locale: "de" },
    );
    const [, , input] = vi.mocked(upsertOpeningBalanceTransaction).mock
      .calls[0] as unknown as [unknown, string, { notes: string }];
    expect(input.notes.match(/vorher/g)).toHaveLength(1);
    expect(input.notes).toContain("vorher 20,00\u00a0€ @ 01.09.2023");
  });
});

describe("applyCashBalanceSnapshot card statement guard (#392 S2-3)", () => {
  // Synthetic placeholders; the mock reads 01 as a card IBAN, 02 as a Giro.
  const VR_CARD = "DE00 0000 0000 0000 0000 01";
  const VR_GIRO = "DE00 0000 0000 0000 0000 02";
  const OTHER_BANK = "DE00 0000 0000 0000 0000 03";

  beforeEach(() => {
    vi.clearAllMocks();
    txLog.length = 0;
    lockLog.length = 0;
    accountName = "SYNTH Giro";
    vi.mocked(readCanonicalCashOpeningBalance).mockResolvedValue(null);
  });

  it("refuses a card statement on a Giro account before any write", async () => {
    const run = applyCashBalanceSnapshot(
      "user-synth",
      {
        accountId: "acct-synth",
        balanceEur: -42.1,
        asOfDate: "2023-08-31",
        notesKind: "statement_closing",
        statementIban: VR_CARD,
      },
      { locale: "de" },
    );
    await expect(run).rejects.toMatchObject({ code: "cardStatementOnGiro" });
    expect(upsertOpeningBalanceTransaction).not.toHaveBeenCalled();
    expect(txLog).toEqual(["tx:begin", "tx:rollback"]);
  });

  it("also refuses on a holder-named account (unknown is not a card)", async () => {
    accountName = "SYNTH Holder";
    await expect(
      applyCashBalanceSnapshot("user-synth", {
        accountId: "acct-synth",
        balanceEur: -42.1,
        asOfDate: "2023-08-31",
        statementIban: VR_CARD,
      }),
    ).rejects.toMatchObject({ code: "cardStatementOnGiro" });
  });

  it("lets the card statement set its own card account", async () => {
    accountName = "SYNTH Kreditkarte";
    await applyCashBalanceSnapshot("user-synth", {
      accountId: "acct-synth",
      balanceEur: -42.1,
      asOfDate: "2023-08-31",
      statementIban: VR_CARD,
    });
    expect(upsertOpeningBalanceTransaction).toHaveBeenCalledTimes(1);
    // S3-14: the account row is locked before the opening is read.
    expect(lockLog).toEqual(["update"]);
  });

  it("a Giro statement, another bank, or no IBAN keep today's path", async () => {
    for (const statementIban of [VR_GIRO, OTHER_BANK, undefined]) {
      await applyCashBalanceSnapshot("user-synth", {
        accountId: "acct-synth",
        balanceEur: 80,
        asOfDate: "2023-08-31",
        statementIban,
      });
    }
    expect(upsertOpeningBalanceTransaction).toHaveBeenCalledTimes(3);
  });
});

describe("applyCashBalanceSnapshot full-IBAN guard for the CLBD default (card 353242427)", () => {
  /** Synthetic DE IBAN with valid mod-97 check digits (made-up bank code). */
  function synthIban(accountNumber: string): string {
    const bban = `99901234${accountNumber}`;
    let remainder = 0;
    for (const digit of `${bban}131400`) {
      remainder = (remainder * 10 + Number(digit)) % 97;
    }
    return `DE${String(98 - remainder).padStart(2, "0")}${bban}`;
  }
  const FILE_IBAN = synthIban("0000135790");
  const SAME_TAIL = synthIban("0001135790");
  const input = {
    accountId: "acct-synth",
    balanceEur: 80,
    asOfDate: "2023-08-31",
    notesKind: "statement_closing" as const,
    statementIban: FILE_IBAN,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    txLog.length = 0;
    lockLog.length = 0;
    accountName = "SYNTH Giro";
    storedIban = null;
    vi.mocked(readCanonicalCashOpeningBalance).mockResolvedValue(null);
  });

  it("default-caused write on the matching account: written", async () => {
    storedIban = FILE_IBAN.replace(/(.{4})/g, "$1 ");
    await applyCashBalanceSnapshot("user-synth", {
      ...input,
      requireFullIbanMatch: true,
    });
    expect(upsertOpeningBalanceTransaction).toHaveBeenCalledTimes(1);
  });

  it("default-caused write, stored IBAN differs (same last 4), legacy or empty: refused before any write", async () => {
    for (const stored of [SAME_TAIL, "5790", "DE00 LEGACY", "", null]) {
      storedIban = stored;
      txLog.length = 0;
      await expect(
        applyCashBalanceSnapshot("user-synth", {
          ...input,
          requireFullIbanMatch: true,
        }),
      ).rejects.toMatchObject({ code: "ibanNotMatched" });
      expect(txLog).toEqual(["tx:begin", "tx:rollback"]);
    }
    expect(upsertOpeningBalanceTransaction).not.toHaveBeenCalled();
  });

  it("multi-account: account A's file sent to account B (B stores its own IBAN) is refused", async () => {
    // Locked row is B; its stored IBAN is B's. The file IBAN is A's.
    storedIban = SAME_TAIL;
    await expect(
      applyCashBalanceSnapshot("user-synth", {
        ...input,
        accountId: "acct-b",
        statementIban: FILE_IBAN,
        requireFullIbanMatch: true,
      }),
    ).rejects.toMatchObject({ code: "ibanNotMatched" });
    expect(upsertOpeningBalanceTransaction).not.toHaveBeenCalled();
  });

  it("a manual on (no flag) is unchanged: written even without a stored IBAN", async () => {
    storedIban = null;
    await applyCashBalanceSnapshot("user-synth", input);
    expect(upsertOpeningBalanceTransaction).toHaveBeenCalledTimes(1);
  });
});

describe("opening note uses the note locale (#360 S3-8)", () => {
  const NBSP = String.fromCharCode(0xa0);

  it("DE: locale amount and short date", () => {
    expect(
      formatImportCashOpeningPreviousForLocale("de", {
        amount: 80.01,
        date: "2023-09-07",
      }),
    ).toBe(`vorher 80,01${NBSP}€ @ 07.09.2023`);
  });

  it("EN: English words, English number format, product date format", () => {
    expect(
      formatImportCashOpeningPreviousForLocale("en", {
        amount: 80.01,
        date: "2023-09-07",
      }),
    ).toBe(`previously 80.01\u00a0€ @ 07.09.2023`);
  });

  it("always two decimals, never the ISO date", () => {
    const text = formatImportCashOpeningPreviousForLocale("de", {
      amount: 5,
      date: "2023-01-31",
    });
    expect(text).toBe(`vorher 5,00${NBSP}€ @ 31.01.2023`);
    expect(text).not.toContain("2023-01-31");
  });
});
