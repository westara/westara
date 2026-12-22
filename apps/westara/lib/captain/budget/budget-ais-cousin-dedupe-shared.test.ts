import { describe, expect, it } from "vitest";

import {
  collectBudgetAisCashCousinDropIds,
  listBudgetAisCashCousinDedupeGroups,
} from "@/lib/captain/budget/budget-ais-cousin-dedupe-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";

function tx(
  partial: Partial<BudgetTransactionRow> & Pick<BudgetTransactionRow, "id">,
): BudgetTransactionRow {
  return {
    date: "2026-07-05",
    payee: "REWE",
    amount: 4.63,
    flow: "expense",
    category: "Groceries",
    notes: null,
    accountId: "giro",
    statementId: null,
    importHash: null,
    importNote: null,
    cleared: false,
    transferPairId: null,
    createdAt: "2026-07-05T10:00:00.000Z",
    updatedAt: "2026-07-05T10:00:00.000Z",
    ...partial,
  };
}

describe("listBudgetAisCashCousinDedupeGroups", () => {
  it("does not treat a split leg as an extra cousin", () => {
    const groups = listBudgetAisCashCousinDedupeGroups([
      tx({
        id: "identity",
        importHash: "bankais:finapi:PA:1:99",
        amount: 87.43,
        payee: "Amazon",
        splitRole: "identity",
      }),
      tx({
        id: "leg",
        importHash: null,
        amount: 40,
        payee: "Amazon",
        splitRole: "leg",
        splitParentId: "identity",
      }),
    ]);
    expect(groups).toEqual([]);
  });

  it("keeps the PA-scoped Holen row and drops last-4 / unscoped cousins", () => {
    const groups = listBudgetAisCashCousinDedupeGroups([
      tx({
        id: "unscoped",
        importHash: "bankais:finapi:99",
        createdAt: "2026-07-01T10:00:00.000Z",
      }),
      tx({
        id: "last4",
        importHash: "bankais:finapi:0043:99",
        createdAt: "2026-07-02T10:00:00.000Z",
      }),
      tx({
        id: "pa",
        importHash: "bankais:finapi:PA:991234:99",
        createdAt: "2026-08-20T10:00:00.000Z",
      }),
      tx({
        id: "other",
        importHash: "bankais:finapi:PA:991234:100",
      }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.keep.id).toBe("pa");
    expect(collectBudgetAisCashCousinDropIds(groups).sort()).toEqual([
      "last4",
      "unscoped",
    ]);
  });

  it("ignores cleared drops and two coffees with different vendor ids", () => {
    expect(
      listBudgetAisCashCousinDedupeGroups([
        tx({
          id: "a",
          importHash: "bankais:finapi:PA:1:99",
          cleared: true,
        }),
        tx({
          id: "b",
          importHash: "bankais:finapi:0043:99",
        }),
        tx({
          id: "coffee-a",
          importHash: "bankais:finapi:PA:1:200",
          payee: "REWE Markt GmbH",
        }),
        tx({
          id: "coffee-b",
          importHash: "bankais:finapi:PA:1:201",
          payee: "REWE Markt GmbH",
        }),
      ]),
    ).toHaveLength(0);
  });

  it("drops a content-hash leftover when a vendor-id Holen row shares identity", () => {
    const groups = listBudgetAisCashCousinDedupeGroups([
      tx({
        id: "content",
        importHash: "bankais:content:2026-07-05|-4.63|kartenzahlung rewe",
        payee: "Kartenzahlung\nREWE SAGT DANKE",
        createdAt: "2026-07-05T09:00:00.000Z",
      }),
      tx({
        id: "pa",
        importHash: "bankais:finapi:PA:991234:88",
        payee: "REWE Markt GmbH\nREWE SAGT DANKE",
        createdAt: "2026-08-20T10:00:00.000Z",
      }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.keep.id).toBe("pa");
    expect(collectBudgetAisCashCousinDropIds(groups)).toEqual(["content"]);
  });

  it("drops last-4 and content leftovers when a PA cousin already exists", () => {
    const groups = listBudgetAisCashCousinDedupeGroups([
      tx({
        id: "content",
        importHash: "bankais:content:2026-07-05|-4.63|kartenzahlung rewe",
        payee: "Kartenzahlung\nREWE SAGT DANKE",
        createdAt: "2026-07-05T08:00:00.000Z",
      }),
      tx({
        id: "last4",
        importHash: "bankais:finapi:0043:88",
        payee: "REWE SAGT DANKE",
        createdAt: "2026-07-05T09:00:00.000Z",
      }),
      tx({
        id: "pa",
        importHash: "bankais:finapi:PA:991234:88",
        payee: "REWE Markt GmbH\nREWE SAGT DANKE",
        createdAt: "2026-08-20T10:00:00.000Z",
      }),
    ]);
    expect(groups[0]?.keep.id).toBe("pa");
    expect(collectBudgetAisCashCousinDropIds(groups).sort()).toEqual([
      "content",
      "last4",
    ]);
  });

  it("drops a remint that landed on a second cash host", () => {
    const payee =
      "5 K MUSTER APOTHEKE/Musterstadt/DE 22.05.2026 um 12:00:00 Uhr 40000003/000001";
    const groups = listBudgetAisCashCousinDedupeGroups([
      tx({
        id: "old-host",
        accountId: "cash-a",
        importHash: "bankais:finapi:PA:3000006:1800001001",
        payee,
        amount: 5,
        createdAt: "2026-08-14T10:00:00.000Z",
      }),
      tx({
        id: "new-host",
        accountId: "cash-b",
        importHash: "bankais:finapi:PA:3000008:1800001006",
        payee,
        amount: 5,
        createdAt: "2026-08-19T10:00:00.000Z",
      }),
    ]);
    expect(groups[0]?.keep.id).toBe("new-host");
    expect(collectBudgetAisCashCousinDropIds(groups)).toEqual(["old-host"]);
  });

  it("does not drop two live products from the same Holen wave", () => {
    expect(
      listBudgetAisCashCousinDedupeGroups([
        tx({
          id: "giro-fee",
          accountId: "cash-a",
          importHash: "bankais:finapi:PA:3000013:1",
          payee: "ABSCHLUSS PER 31.07.2026",
          amount: 9.5,
          createdAt: "2026-08-26T10:04:50.000Z",
        }),
        tx({
          id: "save-fee",
          accountId: "cash-b",
          importHash: "bankais:finapi:PA:3000014:2",
          payee: "ABSCHLUSS PER 31.07.2026",
          amount: 9.5,
          createdAt: "2026-08-26T10:04:21.000Z",
        }),
      ]),
    ).toHaveLength(0);
  });

  it("does not collapse two PA vendor accounts that share a transaction id", () => {
    expect(
      listBudgetAisCashCousinDedupeGroups([
        tx({
          id: "giro",
          importHash: "bankais:finapi:PA:111:99",
          accountId: "cash-giro",
        }),
        tx({
          id: "savings",
          importHash: "bankais:finapi:PA:222:99",
          accountId: "cash-save",
        }),
      ]),
    ).toHaveLength(0);
  });

  it("drops reconnect remints and keeps the current PA generation", () => {
    const groups = listBudgetAisCashCousinDedupeGroups([
      tx({
        id: "old",
        importHash: "bankais:finapi:PA:3000007:1800001003",
        payee: "FINANZAMT MUSTER-STADT ERSTATT.00123456705",
        amount: 1250.55,
        flow: "income",
        category: "Refunds",
        createdAt: "2026-08-14T20:48:08.000Z",
      }),
      tx({
        id: "mid",
        importHash: "bankais:finapi:PA:3000009:1800001008",
        payee: "FINANZAMT MUSTER-STADT\nERSTATT.00123456705",
        amount: 1250.55,
        flow: "income",
        category: "Refunds",
        createdAt: "2026-08-21T14:41:23.000Z",
      }),
      tx({
        id: "new",
        importHash: "bankais:finapi:PA:3000013:1800001014",
        payee: "FINANZAMT MUSTER-STADT\nERSTATT.00123456705",
        amount: 1250.55,
        flow: "income",
        category: "Refunds",
        createdAt: "2026-08-26T10:04:50.000Z",
      }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.keep.id).toBe("new");
    expect(collectBudgetAisCashCousinDropIds(groups).sort()).toEqual([
      "mid",
      "old",
    ]);
  });

  it("drops a remint when the keep row was renamed and bankPayee still matches", () => {
    const bank =
      "FINANZAMT MUSTER-STADT ERSTATT.00123456705 EST-VERANL. 24 EREF: 00123456705";
    const groups = listBudgetAisCashCousinDedupeGroups([
      tx({
        id: "old",
        importHash: "bankais:finapi:PA:3000007:1",
        payee: bank,
        amount: 1250.55,
        flow: "income",
        createdAt: "2026-08-14T10:00:00.000Z",
      }),
      tx({
        id: "renamed",
        importHash: "bankais:finapi:PA:3000013:2",
        payee: "Tax refund",
        bankPayee: bank,
        amount: 1250.55,
        flow: "income",
        createdAt: "2026-08-26T10:00:00.000Z",
      }),
    ]);
    expect(groups[0]?.keep.id).toBe("renamed");
    expect(collectBudgetAisCashCousinDropIds(groups)).toEqual(["old"]);
  });

  it("drops an unscoped remint when WKN matches the current PA row", () => {
    const groups = listBudgetAisCashCousinDedupeGroups([
      tx({
        id: "unscoped",
        importHash: "bankais:finapi:1800001000",
        payee:
          "WERTPAPIERABRECHNUNG KAUF WKN 870747 / US5949181045 MICROSOFT DL-,00000625 DEPOT",
        amount: 9045,
        createdAt: "2026-07-16T09:00:00.000Z",
      }),
      tx({
        id: "pa",
        importHash: "bankais:finapi:PA:3000013:1800001013",
        payee:
          "Musterbank e WERTPAPIERABRECHNUNG KAUF WKN 870747 / US5949181045 MICROSOFT",
        amount: 9045,
        createdAt: "2026-08-26T10:00:00.000Z",
      }),
    ]);
    expect(groups[0]?.keep.id).toBe("pa");
    expect(collectBudgetAisCashCousinDropIds(groups)).toEqual(["unscoped"]);
  });

  it("does not collapse two 5 € Wertpapier fees with different WKNs", () => {
    expect(
      listBudgetAisCashCousinDedupeGroups([
        tx({
          id: "ypf",
          importHash: "bankais:finapi:PA:3000006:1",
          payee: "WERTPAPIERABRECHNUNG KAUF WKN 886738 / US9842451000 YPF",
          amount: 5,
          createdAt: "2026-07-27T09:00:00.000Z",
        }),
        tx({
          id: "other",
          importHash: "bankais:finapi:PA:3000013:2",
          payee: "WERTPAPIERABRECHNUNG KAUF WKN A2QL4H / US1234567890 FOO",
          amount: 5,
          createdAt: "2026-08-26T10:00:00.000Z",
        }),
      ]),
    ).toHaveLength(0);
  });

  it("drops identical card-replay copies on the same remote", () => {
    const payee =
      "GROK XAI US WWW.GROK.COM USD 5,00 KURS: 1,152074 1,00% AUSLANDSUMS";
    const groups = listBudgetAisCashCousinDedupeGroups([
      tx({
        id: "a",
        importHash: "bankais:finapi:PA:3000012:1",
        payee,
        amount: 4.38,
        createdAt: "2026-08-18T10:00:00.000Z",
      }),
      tx({
        id: "b",
        importHash: "bankais:finapi:PA:3000012:2",
        payee,
        amount: 4.38,
        createdAt: "2026-08-18T10:01:00.000Z",
      }),
      tx({
        id: "c",
        importHash: "bankais:finapi:PA:3000012:3",
        payee,
        amount: 4.38,
        createdAt: "2026-08-18T10:02:00.000Z",
      }),
    ]);
    expect(groups[0]?.keep.id).toBe("c");
    expect(collectBudgetAisCashCousinDropIds(groups).sort()).toEqual([
      "a",
      "b",
    ]);
  });

  it("keeps two coffees on the current remote when remints exist", () => {
    const groups = listBudgetAisCashCousinDedupeGroups([
      tx({
        id: "old-a",
        importHash: "bankais:finapi:PA:1:200",
        payee: "REWE Markt GmbH",
        createdAt: "2026-08-14T10:00:00.000Z",
      }),
      tx({
        id: "old-b",
        importHash: "bankais:finapi:PA:1:201",
        payee: "REWE Markt GmbH",
        createdAt: "2026-08-14T10:01:00.000Z",
      }),
      tx({
        id: "new-a",
        importHash: "bankais:finapi:PA:2:300",
        payee: "REWE Markt GmbH",
        createdAt: "2026-08-26T10:00:00.000Z",
      }),
      tx({
        id: "new-b",
        importHash: "bankais:finapi:PA:2:301",
        payee: "REWE Markt GmbH",
        createdAt: "2026-08-26T10:01:00.000Z",
      }),
    ]);
    expect(collectBudgetAisCashCousinDropIds(groups).sort()).toEqual([
      "old-a",
      "old-b",
    ]);
    expect(groups[0]?.keep.id).toMatch(/^new-/);
  });
});
