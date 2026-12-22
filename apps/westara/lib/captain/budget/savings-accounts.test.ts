import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const scope = {
  actorUserId: "user-synth",
  role: "owner",
  filter: { kind: "me" },
  filterUserIds: ["user-synth"],
  memberUserIds: ["user-synth"],
};

let rows: unknown[] = [];
let fail = false;

vi.mock("@/lib/household/ledger-scope", () => ({
  resolveHouseholdLedgerScope: vi.fn(async () => scope),
  ledgerUserIdPredicate: vi.fn(() => undefined),
  withHouseholdLedgerDb: vi.fn(
    async (_scope: unknown, fn: (db: unknown) => Promise<unknown>) => {
      if (fail) throw new Error("synthetic db outage");
      return fn({
        select: () => ({ from: () => ({ where: async () => rows }) }),
      });
    },
  ),
}));

vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { listAccountReconcileHints } from "@/lib/captain/budget/savings-accounts";
import { BOOK_FIELD_PREFIX } from "@/lib/crypto/book-envelope-core";
import { logger } from "@/lib/logger";

describe("listAccountReconcileHints (#396 S3-4, #359 S2-8)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fail = false;
    rows = [];
  });

  it("returns tails and card/Giro kinds, never the IBAN", async () => {
    rows = [
      {
        id: "giro",
        name: "Girokonto",
        accountType: "bank_cash",
        ibanLast4: null,
        iban: "DE38999600000000135790",
      },
      {
        id: "card",
        name: "SYNTH Holder",
        accountType: "credit_card",
        ibanLast4: "5790",
        iban: null,
      },
      {
        id: "plain",
        name: "SYNTH Holder",
        accountType: "bank_cash",
        ibanLast4: null,
        iban: null,
      },
    ];
    const hints = await listAccountReconcileHints("user-synth");
    expect(hints).toEqual({
      ibanLast4ById: { giro: "5790", card: "5790", plain: null },
      productKindById: { giro: "giro", card: "card", plain: null },
    });
    expect(JSON.stringify(hints)).not.toContain("DE49");
  });

  it("a sealed legacy iban with no stored last-4 yields null, not a ciphertext tail", async () => {
    const sealed = `${BOOK_FIELD_PREFIX}AbCdEfGhIjKlMnOpQrStUvWxYz0123456789wxyz`;
    rows = [
      {
        id: "sealed",
        name: "Girokonto",
        accountType: "bank_cash",
        ibanLast4: null,
        iban: sealed,
      },
      {
        id: "stored",
        name: "Girokonto",
        accountType: "bank_cash",
        ibanLast4: "5790",
        iban: sealed,
      },
    ];
    const hints = await listAccountReconcileHints("user-synth");
    expect(hints?.ibanLast4ById).toEqual({ sealed: null, stored: "5790" });
    expect(JSON.stringify(hints)).not.toContain("wxyz");
  });

  it("a failed read does not fail the page: null, logged without data", async () => {
    fail = true;
    await expect(listAccountReconcileHints("user-synth")).resolves.toBeNull();
    expect(logger.warn).toHaveBeenCalledWith(
      "budget.spend.reconcile_hints_failed",
    );
  });
});
