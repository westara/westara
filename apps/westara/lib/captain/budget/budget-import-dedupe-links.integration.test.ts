/**
 * P-1 (duplicate finder vs F7b links) and C-1 (refless CSV vs a cleared
 * CAMT row) on real Postgres. Self-skips without DATABASE_URL.
 * Synthetic data only (2023, SYNTH, SYNTHREF).
 */
import { randomUUID } from "node:crypto";

import { and, eq, inArray, type SQL } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/captain/fleet/invalidate-fleet-caches", () => ({
  revalidateFleetBridgeCachesForActorAndOwner: vi.fn(async () => {}),
}));

// The real import client posts to /api/budget/transactions, which calls
// createBudgetTransactionsBulk. Only that HTTP hop is replaced here.
const bulkClient = vi.hoisted(() => ({
  userId: "",
  sent: [] as Array<{
    payee?: string | null;
    bankPayee?: string | null;
    description?: string | null;
    slotMatchText?: string;
  }>,
}));
vi.mock(
  "@/lib/captain/budget/budget-transactions-client-shared",
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import("@/lib/captain/budget/budget-transactions-client-shared")
      >();
    const { createBudgetTransactionsBulk: bulk } = await import(
      "@/lib/captain/budget/budget-transactions"
    );
    return {
      ...actual,
      bulkCreateBudgetTransactionsClient: async (
        transactions: Parameters<
          typeof actual.bulkCreateBudgetTransactionsClient
        >[0],
        options?: { replaceFileImport?: boolean },
      ) => {
        bulkClient.sent.push(...transactions);
        // Same body validation as POST /api/budget/transactions.
        const { budgetTransactionBulkCreateSchema } = await import(
          "@/lib/validations"
        );
        const body = budgetTransactionBulkCreateSchema.parse({
          transactions,
          replaceFileImport: options?.replaceFileImport ?? false,
        });
        const out = await bulk(bulkClient.userId, body);
        return {
          rows: out.created,
          created: out.created.length,
          skipped: out.skipped ?? 0,
          failed: out.failed ?? 0,
          replaced: out.replaced ?? 0,
          refreshed: out.refreshed ?? 0,
          linked: out.linked ?? 0,
          statement: null,
          starterRulesCreated: 0,
        };
      },
    };
  },
);

import {
  buildLocalBankCsvAnalysis,
  clampBankCsvApiTransaction,
  withBankCsvSlotMatchText,
} from "@/lib/captain/ai/bank-csv-analysis-shared";
import { parseBankCsv } from "@/lib/captain/ai/bank-csv-parsers";
import {
  analyzeBankCsvDupImpact,
  type BankCsvDupImpactRow,
  listBankCsvRowPeriods,
} from "@/lib/captain/ai/bank-csv-periods-shared";
import { persistBankCsvToBudget } from "@/lib/captain/ai/bank-csv-persist-shared";
import {
  bankCsvImportKeyCandidates,
  bankCsvLegacyContentHash,
} from "@/lib/captain/ai/bank-csv-types-shared";
import { budgetActualsIncomingSlotText } from "@/lib/captain/budget/budget-actuals-identity-shared";
import { listBudgetDuplicatePairs } from "@/lib/captain/budget/budget-duplicate-actions";
import {
  createBudgetTransaction,
  createBudgetTransactionsBulk,
  getBudgetTransactions,
} from "@/lib/captain/budget/budget-transactions";
import { withUserDb } from "@/lib/db";
import { budgetTransactions } from "@/lib/db/domain-schema";
import {
  createBankCashAccount,
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
const DATE = "2023-09-29";
const AMOUNT = 21.95;
const IMPACT_OPTIONS = {
  includeExpenses: true,
  includeIncome: true,
  excludeAccountTransfers: false,
};

function fileRow(
  description: string,
  ref?: string,
  amount = AMOUNT,
): BankCsvDupImpactRow {
  return {
    date: DATE,
    amount,
    description,
    flow: "expense",
    category: "Groceries",
    ...(ref ? { ref, refSource: "servicer" as const } : {}),
  };
}

function bulkLine(row: BankCsvDupImpactRow, accountId: string) {
  const keys = bankCsvImportKeyCandidates({
    date: row.date,
    amount: row.amount,
    description: row.hashDescription || row.description,
    flow: row.flow,
    ref: row.ref,
    refSource: row.refSource,
    occurrence: row.occurrence,
    accountKeyScope: accountId,
  });
  return {
    date: row.date,
    payee: row.description,
    // Processor-inverted line: the raw processor label is frozen as bankPayee.
    bankPayee: row.hashDescription || null,
    amount: row.amount,
    flow: row.flow,
    category: row.category,
    accountId,
    importHash: keys.primary,
    legacyImportHash: keys.legacyClaim,
  };
}

describe.skipIf(!hasDb)("import dedupe vs F7b links (P-1, C-1)", () => {
  const userIds: string[] = [];

  afterAll(async () => {
    for (const userId of userIds) await deleteTestUser(userId);
  });

  async function setup(label: string) {
    const captain = await registerEphemeralCaptain(label);
    userIds.push(captain.id);
    const accountId = await createBankCashAccount(
      captain.id,
      `vitest-${label}-${Date.now()}`,
    );
    return { userId: captain.id, accountId };
  }

  async function previewAndSave(
    userId: string,
    accountId: string,
    rows: BankCsvDupImpactRow[],
    mergeMode: "add" | "replace" = "add",
  ) {
    const existing = await getBudgetTransactions(userId, {
      year: 2023,
      month: 9,
      importImpact: true,
    });
    const impact = analyzeBankCsvDupImpact(rows, existing, {
      ...IMPACT_OPTIONS,
      accountId,
      mergeMode,
    });
    const saved = await createBudgetTransactionsBulk(userId, {
      transactions: rows.map((row) => bulkLine(row, accountId)),
      replaceFileImport: mergeMode === "replace",
    });
    expect(saved.failed).toBe(0);
    return { impact, saved };
  }

  /**
   * Clear rows the way reconcile drops them: each hidden row gets a pair id
   * shared with a visible keep on the same account (sound twin, the only
   * hidden row that still stands for another line). The keep sits off the
   * import keys (another day and amount).
   */
  async function hideAsSoundTwins(userId: string, where: SQL | undefined) {
    const hidden = await withUserDb(userId, (db) =>
      db
        .update(budgetTransactions)
        .set({ cleared: true })
        .where(and(eq(budgetTransactions.userId, userId), where))
        .returning({
          id: budgetTransactions.id,
          accountId: budgetTransactions.accountId,
        }),
    );
    for (const row of hidden) {
      const keep = await createBudgetTransaction(userId, {
        date: "2023-09-01",
        payee: "SYNTH KEEP",
        amount: 0.01,
        flow: "expense",
        category: "Other",
        accountId: row.accountId ?? "",
      });
      const pairId = randomUUID();
      await withUserDb(userId, (db) =>
        db
          .update(budgetTransactions)
          .set({ transferPairId: pairId })
          .where(inArray(budgetTransactions.id, [row.id, keep.id])),
      );
    }
  }

  async function clearAll(userId: string, accountId: string) {
    await hideAsSoundTwins(userId, eq(budgetTransactions.accountId, accountId));
  }

  it("P-1: two Holen rows linked to two bank lines are not offered as a pair", async () => {
    const { userId, accountId } = await setup("dd-p1");
    const links = ["SYNTHREF0001", "SYNTHREF0002"].map(
      (ref) => bulkLine(fileRow("SYNTH SHOP", ref), accountId).importHash,
    );
    for (const [n, link] of links.entries()) {
      const row = await createBudgetTransaction(userId, {
        date: DATE,
        payee: "SYNTH SHOP",
        amount: AMOUNT,
        flow: "expense",
        category: "Groceries",
        accountId,
        importHash: `bankais:synth:tx-${n + 1}`,
      });
      await withUserDb(userId, (db) =>
        db
          .update(budgetTransactions)
          .set({ linkedImportHash: link })
          .where(eq(budgetTransactions.id, row.id)),
      );
    }
    // Control on another amount: legacy content hash next to its ref key.
    const control = fileRow("SYNTH CONTROL", "SYNTHREF0003", 7.5);
    await createBudgetTransaction(userId, {
      date: DATE,
      payee: "SYNTH CONTROL",
      amount: 7.5,
      flow: "expense",
      category: "Groceries",
      accountId,
      importHash: bankCsvLegacyContentHash({
        date: DATE,
        amount: 7.5,
        description: "SYNTH CONTROL",
        flow: "expense",
      }),
    });
    await createBudgetTransaction(userId, {
      date: DATE,
      payee: "SYNTH CONTROL",
      amount: 7.5,
      flow: "expense",
      category: "Groceries",
      accountId,
      importHash: bulkLine(control, accountId).importHash,
    });

    const { pairs } = await listBudgetDuplicatePairs(userId, {
      from: "2023-09-01",
      toExclusive: "2023-10-01",
    });
    expect(pairs.map((pair) => pair.left.amount)).toEqual([7.5]);
  }, 60_000);

  it("C-1: refless CSV after a cleared CAMT import saves nothing (preview == persist)", async () => {
    const { userId, accountId } = await setup("dd-c1");
    const camt = await previewAndSave(userId, accountId, [
      fileRow("SYNTH SHOP", "SYNTHREF0001"),
    ]);
    expect(camt.saved.created).toHaveLength(1);
    await clearAll(userId, accountId);

    const csv = await previewAndSave(userId, accountId, [
      fileRow("SYNTH SHOP"),
    ]);
    expect(csv.impact.newCount).toBe(0);
    expect(csv.saved.created).toHaveLength(0);
    expect(csv.impact.newCount).toBe(csv.saved.created.length);
  }, 60_000);

  it("C-1 control: a refless line with another text on the key is new (preview == persist)", async () => {
    const { userId, accountId } = await setup("dd-c1-ctl");
    await previewAndSave(userId, accountId, [
      fileRow("SYNTH SHOP", "SYNTHREF0001"),
    ]);
    await clearAll(userId, accountId);

    const csv = await previewAndSave(userId, accountId, [
      fileRow("SYNTH CAFE"),
    ]);
    expect(csv.impact.newCount).toBe(1);
    expect(csv.saved.created).toHaveLength(1);
  }, 60_000);

  async function clearHash(userId: string, importHash: string) {
    await hideAsSoundTwins(
      userId,
      eq(budgetTransactions.importHash, importHash),
    );
  }

  it("C1-1: a hidden drop next to its visible keep is one slot (preview == persist)", async () => {
    const { userId, accountId } = await setup("dd-c11");
    const drop = fileRow("SYNTH SHOP", "SYNTHREF0001");
    await previewAndSave(userId, accountId, [drop]);
    await clearHash(userId, bulkLine(drop, accountId).importHash);
    // Visible keep of the same booking (manual row, same text).
    await createBudgetTransaction(userId, {
      date: DATE,
      payee: "SYNTH SHOP",
      amount: AMOUNT,
      flow: "expense",
      category: "Groceries",
      accountId,
    });

    const csv = await previewAndSave(userId, accountId, [
      fileRow("SYNTH SHOP"),
      { ...fileRow("SYNTH SHOP"), occurrence: 2 },
    ]);
    expect(csv.saved.created).toHaveLength(1);
    expect(csv.impact.newCount).toBe(csv.saved.created.length);
  }, 60_000);

  it("C1-2: a processor-inverted line matches on the shop text (preview == persist)", async () => {
    const { userId, accountId } = await setup("dd-c12");
    await previewAndSave(userId, accountId, [
      fileRow("SYNTH SHOP", "SYNTHREF0001"),
    ]);
    await clearAll(userId, accountId);

    const csv = await previewAndSave(userId, accountId, [
      { ...fileRow("SYNTH SHOP"), hashDescription: "SYNTH PROCESSOR AG" },
    ]);
    expect(csv.saved.created).toHaveLength(0);
    expect(csv.impact.newCount).toBe(csv.saved.created.length);
  }, 60_000);

  it("C1-3: two hidden texts on one key each take their line (preview == persist)", async () => {
    const { userId, accountId } = await setup("dd-c13");
    await previewAndSave(userId, accountId, [
      fileRow("SYNTH SHOP", "SYNTHREF0001"),
      fileRow("SYNTH CAFE", "SYNTHREF0002"),
    ]);
    await clearAll(userId, accountId);

    const csv = await previewAndSave(userId, accountId, [
      fileRow("SYNTH SHOP"),
      fileRow("SYNTH CAFE"),
    ]);
    expect(csv.saved.created).toHaveLength(0);
    expect(csv.impact.newCount).toBe(csv.saved.created.length);
  }, 60_000);

  it("C1-4 (F26): Replace-doomed cleared row is not a hidden slot (preview == persist)", async () => {
    const { userId, accountId } = await setup("dd-c14");
    await previewAndSave(userId, accountId, [
      fileRow("SYNTH SHOP", "SYNTHREF0001"),
    ]);
    await clearAll(userId, accountId);

    const csv = await previewAndSave(
      userId,
      accountId,
      [fileRow("SYNTH SHOP")],
      "replace",
    );
    expect(csv.saved.created).toHaveLength(1);
    expect(csv.impact.newCount).toBe(csv.saved.created.length);
  }, 60_000);

  // Card account: CSV Name = holder, shop + fee + "Umsatz vom" in the purpose,
  // booked a day after the CAMT twin (Valuta).
  const CARD_SHOP = "SYNTHTOOL, SOFTWARE US SYNTHTOOL.COM";
  const CARD_SHOP_HEADLINE = "SYNTHTOOL, SOFTWARE";
  const SLOGAN_PURPOSE = "REWE SAGT DANKE 12345 KOELN";
  const SLOGAN_HEADLINE = "REWE SAGT DANKE";
  const expectedCardHeadline = (shop: string) =>
    shop === CARD_SHOP
      ? CARD_SHOP_HEADLINE
      : shop === SLOGAN_PURPOSE
        ? SLOGAN_HEADLINE
        : shop;
  const CARD_AMOUNT = 17.4;
  const CARD_FEE_TAIL =
    "EUR 17,23 1,00% AUSLANDSUMS. 0,17Umsatz vom 27.09.2023";
  const cardCsvLine = (shop: string): BankCsvDupImpactRow => ({
    ...fileRow(`MUSTER MAX\n${shop} ${CARD_FEE_TAIL}`, undefined, CARD_AMOUNT),
    hashDescription: "MUSTER MAX",
  });
  const camtTwinOnValuta = (shop: string): BankCsvDupImpactRow => ({
    ...fileRow(shop, "SYNTHREF0001", CARD_AMOUNT),
    date: "2023-09-28",
  });

  it("C-1 card: refless holder line matches the cleared CAMT twin a day earlier (preview == persist)", async () => {
    const { userId, accountId } = await setup("dd-c1-card");
    const camt = await previewAndSave(userId, accountId, [
      camtTwinOnValuta(CARD_SHOP),
    ]);
    expect(camt.saved.created).toHaveLength(1);
    await clearAll(userId, accountId);

    const csv = await previewAndSave(userId, accountId, [
      cardCsvLine(CARD_SHOP),
    ]);
    expect(csv.impact.newCount).toBe(0);
    expect(csv.saved.created).toHaveLength(0);
    expect(csv.impact.newCount).toBe(csv.saved.created.length);
  }, 60_000);

  it("C-1 card control: another shop on that twin's day and amount is new (preview == persist)", async () => {
    const { userId, accountId } = await setup("dd-c1-card-ctl");
    await previewAndSave(userId, accountId, [
      camtTwinOnValuta("SYNTHCAFE, ROASTERY DE SYNTHCAFE.COM"),
    ]);
    await clearAll(userId, accountId);

    const csv = await previewAndSave(userId, accountId, [
      cardCsvLine(CARD_SHOP),
    ]);
    expect(csv.impact.newCount).toBe(1);
    expect(csv.saved.created).toHaveLength(1);
  }, 60_000);

  it("C384-1: visible keep V (claimed by hash) + hidden twin T on the slip day: a second identical line is new (preview == persist)", async () => {
    const { userId, accountId } = await setup("dd-c384-1");
    // Visible CSV keep V on the booking day B (stored by its own hash H1).
    const keep = await previewAndSave(userId, accountId, [
      cardCsvLine(CARD_SHOP),
    ]);
    expect(keep.saved.created).toHaveLength(1);
    // Cleared CAMT twin T of the same purchase on the Umsatz-vom day D.
    const twin = { ...camtTwinOnValuta(CARD_SHOP), date: "2023-09-27" };
    const camt = await previewAndSave(userId, accountId, [twin]);
    expect(camt.saved.created).toHaveLength(1);
    await clearHash(userId, bulkLine(twin, accountId).importHash);

    // L1 matches V by hash; L2 (occurrence 2) is a genuine second charge.
    const csv = await previewAndSave(userId, accountId, [
      cardCsvLine(CARD_SHOP),
      { ...cardCsvLine(CARD_SHOP), occurrence: 2 },
    ]);
    expect(csv.impact.newCount).toBe(1);
    expect(csv.saved.created).toHaveLength(1);
    expect(csv.impact.newCount).toBe(csv.saved.created.length);
  }, 60_000);

  it("C384-2: line booked 03.10.2023 with Umsatz vom 29.09.2023 takes the September hidden twin in preview and persist", async () => {
    const { userId, accountId } = await setup("dd-c384-2");
    await previewAndSave(userId, accountId, [camtTwinOnValuta(CARD_SHOP)]);
    await clearAll(userId, accountId);

    const row: BankCsvDupImpactRow = {
      ...fileRow("MUSTER MAX", undefined, CARD_AMOUNT),
      date: "2023-10-03",
      slotMatchText: `MUSTER MAX\n${CARD_SHOP} EUR 17,23 1,00% AUSLANDSUMS. 0,17Umsatz vom 28.09.2023`,
    };
    // Preview: the save hook fetches the months listBankCsvRowPeriods names.
    const existing = (
      await Promise.all(
        listBankCsvRowPeriods([row]).map((period) =>
          getBudgetTransactions(userId, { ...period, importImpact: true }),
        ),
      )
    ).flat();
    const impact = analyzeBankCsvDupImpact([row], existing, {
      ...IMPACT_OPTIONS,
      accountId,
      mergeMode: "add",
    });
    const saved = await createBudgetTransactionsBulk(userId, {
      transactions: [
        { ...bulkLine(row, accountId), slotMatchText: row.slotMatchText },
      ],
    });
    expect(saved.failed).toBe(0);
    expect(saved.created).toHaveLength(0);
    expect(impact.newCount).toBe(0);
  }, 60_000);

  /** Same steps as use-bank-csv-import-analyze: parse, clamp, local rows. */
  async function realPathPreviewAndSave(
    userId: string,
    accountId: string,
    shop: string,
    /** Identical lines in the file; `reverse` puts occurrence 2 first. */
    file: { count?: number; reverse?: boolean } = {},
  ) {
    const count = file.count ?? 1;
    const csvText = [
      "Buchungstag;Valuta;Name Zahlungsbeteiligter;Verwendungszweck;Betrag",
      ...Array.from(
        { length: count },
        () =>
          `29.09.2023;28.09.2023;MUSTER MAX;${shop} ${CARD_FEE_TAIL};-17,40`,
      ),
    ].join("\n");
    const parsed = parseBankCsv(csvText);
    expect(parsed.format).toBe("volksbank");
    expect(parsed.transactions).toHaveLength(count);
    if (file.reverse) parsed.transactions.reverse();
    const apiRows = parsed.transactions.map(clampBankCsvApiTransaction);
    // Grok request rows carry only the clamped headline, no match text.
    expect(apiRows[0]?.description).toBe(expectedCardHeadline(shop));
    expect(apiRows[0]).not.toHaveProperty("slotMatchText");
    const local = buildLocalBankCsvAnalysis({
      year: 2023,
      month: 9,
      format: parsed.format,
      transactions: apiRows,
    });
    const rows = withBankCsvSlotMatchText(local.rows, parsed.transactions);
    expect(rows[0]?.description).toBe(expectedCardHeadline(shop));
    expect(rows[0]?.slotMatchText).toContain("Umsatz vom 27.09.2023");

    const existing = await getBudgetTransactions(userId, {
      year: 2023,
      month: 9,
      importImpact: true,
    });
    const impact = analyzeBankCsvDupImpact(rows, existing, {
      ...IMPACT_OPTIONS,
      accountId,
      mergeMode: "add",
    });

    bulkClient.userId = userId;
    bulkClient.sent = [];
    const saved = await persistBankCsvToBudget(
      rows,
      { mergeMode: "add", ...IMPACT_OPTIONS },
      null,
      { importNote: "vitest c1 card", accountId },
    );

    expect(bulkClient.sent).toHaveLength(count);
    const sent = bulkClient.sent[0];
    // Stored title is the shop; hashDescription stays the holder.
    expect(sent?.payee?.split("\n")[0]).toBe(expectedCardHeadline(shop));
    expect(sent?.bankPayee ?? null).toBeNull();
    expect(budgetActualsIncomingSlotText(sent ?? {})).toContain(
      expectedCardHeadline(shop),
    );
    // Separate match text on the POST payload (route schema parsed in mock).
    // Headline and country/domain are split by the memo newline; the shop
    // string is still in the slip once whitespace is folded.
    expect((sent?.slotMatchText ?? "").replace(/\s+/g, " ")).toContain(shop);
    expect(sent?.slotMatchText).toContain("Umsatz vom 27.09.2023");
    expect(saved.failed).toBe(0);
    return { impact, saved };
  }

  it("C-1 card real path: VR CSV → parser → clamp → preview and persistBankCsvToBudget take the hidden CAMT twin (preview == persist)", async () => {
    const { userId, accountId } = await setup("dd-c1-card-real");
    await previewAndSave(userId, accountId, [camtTwinOnValuta(CARD_SHOP)]);
    await clearAll(userId, accountId);

    const { impact, saved } = await realPathPreviewAndSave(
      userId,
      accountId,
      CARD_SHOP,
    );
    expect(impact.newCount).toBe(0);
    expect(saved.created).toBe(0);
    expect(impact.newCount).toBe(saved.created);
  }, 60_000);

  it("C-1 card real path: a hidden CAMT twin on the booking day is taken (preview == persist)", async () => {
    const { userId, accountId } = await setup("dd-c1-card-real-booked");
    await previewAndSave(userId, accountId, [
      { ...camtTwinOnValuta(CARD_SHOP), date: DATE },
    ]);
    await clearAll(userId, accountId);

    const { impact, saved } = await realPathPreviewAndSave(
      userId,
      accountId,
      CARD_SHOP,
    );
    expect(impact.newCount).toBe(0);
    expect(saved.created).toBe(0);
    expect(impact.newCount).toBe(saved.created);
  }, 60_000);

  it("C387-1 card real path: slogan headline + postcode/city remainder takes the CAMT twin (preview == persist)", async () => {
    const { userId, accountId } = await setup("dd-c387-1-slogan");
    await previewAndSave(userId, accountId, [camtTwinOnValuta(SLOGAN_PURPOSE)]);
    await clearAll(userId, accountId);

    const { impact, saved } = await realPathPreviewAndSave(
      userId,
      accountId,
      SLOGAN_PURPOSE,
    );
    expect(impact.newCount).toBe(0);
    expect(saved.created).toBe(0);
    expect(impact.newCount).toBe(saved.created);
  }, 60_000);

  it("G387-1 card real path: a short shop before a postcode takes the same-day CAMT twin (preview == persist)", async () => {
    const shop = "LIDL 12345 BERLIN";
    const amount = 4.2;
    const { userId, accountId } = await setup("dd-g387-1-lidl");
    const twin = {
      ...camtTwinOnValuta(shop),
      date: DATE,
      amount,
    };
    // camtTwinOnValuta bakes CARD_AMOUNT into the hash; rebuild for 4.20.
    const hashed = {
      ...twin,
      importHash: bankCsvImportKeyCandidates({
        date: DATE,
        amount,
        description: shop,
        flow: "expense" as const,
        ref: `SYNTHREF-${DATE}-LIDL`,
        refSource: "servicer" as const,
        accountKeyScope: accountId,
      }).primary,
    };
    await previewAndSave(userId, accountId, [hashed]);
    await clearAll(userId, accountId);

    const csvText = [
      "Buchungstag;Valuta;Name Zahlungsbeteiligter;Verwendungszweck;Betrag",
      `29.09.2023;29.09.2023;MUSTER MAX;${shop} Umsatz vom 29.09.2023;-4,20`,
    ].join("\n");
    const parsed = parseBankCsv(csvText);
    expect(parsed.format).toBe("volksbank");
    expect(parsed.transactions).toHaveLength(1);
    expect(parsed.transactions[0]?.hashDescription).toBe("MUSTER MAX");
    const apiRows = parsed.transactions.map(clampBankCsvApiTransaction);
    expect(apiRows[0]?.description).toBe(shop);
    expect(apiRows[0]?.description).not.toBe("MUSTER MAX");
    const local = buildLocalBankCsvAnalysis({
      year: 2023,
      month: 9,
      format: parsed.format,
      transactions: apiRows,
    });
    const rows = withBankCsvSlotMatchText(local.rows, parsed.transactions);
    const existing = await getBudgetTransactions(userId, {
      year: 2023,
      month: 9,
      importImpact: true,
    });
    const impact = analyzeBankCsvDupImpact(rows, existing, {
      ...IMPACT_OPTIONS,
      accountId,
      mergeMode: "add",
    });
    bulkClient.userId = userId;
    bulkClient.sent = [];
    const saved = await persistBankCsvToBudget(
      rows,
      { mergeMode: "add", ...IMPACT_OPTIONS },
      null,
      { importNote: "vitest g387-1 lidl", accountId },
    );
    expect(impact.newCount).toBe(0);
    expect(saved.created).toBe(0);
    expect(impact.newCount).toBe(saved.created);
    expect(bulkClient.sent[0]?.payee?.split("\n")[0]).toBe(shop);
  }, 60_000);

  it("C-1 card real path control: another shop, same holder/amount/window, is new and stores the headline (preview == persist)", async () => {
    const { userId, accountId } = await setup("dd-c1-card-real-ctl");
    await previewAndSave(userId, accountId, [
      camtTwinOnValuta("SYNTHCAFE, ROASTERY DE SYNTHCAFE.COM"),
    ]);
    await clearAll(userId, accountId);

    const { impact, saved } = await realPathPreviewAndSave(
      userId,
      accountId,
      CARD_SHOP,
    );
    expect(impact.newCount).toBe(1);
    expect(saved.created).toBe(1);
    expect(impact.newCount).toBe(saved.created);
    const stored = (
      await getBudgetTransactions(userId, { year: 2023, month: 9 })
    ).filter((row) => row.date === "2023-09-29");
    expect(stored).toHaveLength(1);
    expect(stored[0]?.payee?.split("\n")[0]).toBe(CARD_SHOP_HEADLINE);
    expect(stored[0]).not.toHaveProperty("slotMatchText");
  }, 60_000);

  for (const reverse of [false, true]) {
    it(`C384-1 real path${reverse ? " (occurrence 2 first)" : ""}: V stored by a VR CSV import (holder payee) + hidden twin T on the slip day: the second identical line is new (preview == persist)`, async () => {
      const { userId, accountId } = await setup(
        reverse ? "dd-c384-real-rev" : "dd-c384-real",
      );
      // Visible keep V on booking day B, stored by the real path (shop
      // title, holder hash). L1 claims V by hash; T on day D is separate.
      const first = await realPathPreviewAndSave(userId, accountId, CARD_SHOP);
      expect(first.saved.created).toBe(1);
      // Cleared CAMT twin T (shop text) on the Umsatz-vom day D.
      const twin = { ...camtTwinOnValuta(CARD_SHOP), date: "2023-09-27" };
      const camt = await previewAndSave(userId, accountId, [twin]);
      expect(camt.saved.created).toHaveLength(1);
      await clearHash(userId, bulkLine(twin, accountId).importHash);

      // Same line again (claims V by hash) plus a genuine second charge.
      const { impact, saved } = await realPathPreviewAndSave(
        userId,
        accountId,
        CARD_SHOP,
        { count: 2, reverse },
      );
      expect(impact.newCount).toBe(1);
      expect(saved.created).toBe(1);
      expect(impact.newCount).toBe(saved.created);
    }, 60_000);
  }
});
