import { getTableName } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  settleDueReferralRewards,
  settleReferralRewardsForHousehold,
} from "./referral-reward-settle";

vi.mock("server-only", () => ({}));

type SqlNode =
  | { kind: "text"; text: string }
  | { kind: "col"; name: string }
  | { kind: "param"; value: unknown }
  | { kind: "sql"; parts: SqlNode[] };

type Pred =
  | { op: "eq"; column: string; value: unknown }
  | { op: "isNull"; column: string }
  | { op: "isNotNull"; column: string }
  | { op: "lte"; column: string; value: unknown }
  | { op: "and"; of: Pred[] }
  | { op: "or"; of: Pred[] };

type Attribution = {
  id: string;
  codeId: string;
  referrerHouseholdId: string;
  referredHouseholdId: string;
  signedUpAt: Date;
  referredPaidAt: Date | null;
  rewardSkippedAt: Date | null;
  referrerGrantedAt: Date | null;
  referredGrantedAt: Date | null;
  referrerStripeCreditedAt: Date | null;
  referredStripeCreditedAt: Date | null;
  referrerLedgerReservedAt: Date | null;
  referredLedgerReservedAt: Date | null;
  referrerStripeIntentAt: Date | null;
  referredStripeIntentAt: Date | null;
};

type Billing = {
  householdId: string;
  planId: string;
  billingMode: string;
  stripeCustomerId: string | null;
  stripeCustomerIdSandbox: string | null;
};

const COLUMN_TO_FIELD: Record<string, string> = {
  id: "id",
  referrer_household_id: "referrerHouseholdId",
  referred_household_id: "referredHouseholdId",
  referred_paid_at: "referredPaidAt",
  reward_skipped_at: "rewardSkippedAt",
  referrer_granted_at: "referrerGrantedAt",
  referred_granted_at: "referredGrantedAt",
  referrer_stripe_credited_at: "referrerStripeCreditedAt",
  referred_stripe_credited_at: "referredStripeCreditedAt",
  referrer_ledger_reserved_at: "referrerLedgerReservedAt",
  referred_ledger_reserved_at: "referredLedgerReservedAt",
  referrer_stripe_intent_at: "referrerStripeIntentAt",
  referred_stripe_intent_at: "referredStripeIntentAt",
  household_id: "householdId",
  plan_id: "planId",
  billing_mode: "billingMode",
  stripe_customer_id: "stripeCustomerId",
  stripe_customer_id_sandbox: "stripeCustomerIdSandbox",
};

const harness = vi.hoisted(() => {
  const state: { attributions: Attribution[]; billing: Billing[] } = {
    attributions: [],
    billing: [],
  };
  return { state };
});

const createBalanceTransaction = vi.hoisted(() => vi.fn());
const listBalanceTransactions = vi.hoisted(() => vi.fn());
const readReferralRewardLedger = vi.hoisted(() => vi.fn());
const grantReferralRewardMonth = vi.hoisted(() => vi.fn());
const isSaaS = vi.hoisted(() => vi.fn(() => true));
const isReferralRewardsEnabled = vi.hoisted(() => vi.fn(async () => true));
const logger = vi.hoisted(() => ({
  warn: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  debug: vi.fn(),
}));

vi.mock("@/lib/billing/stripe-client", () => ({
  getStripeClient: () => ({
    customers: { createBalanceTransaction, listBalanceTransactions },
  }),
}));

vi.mock("@/lib/billing/stripe-mode", () => ({
  resolveStripeAccountMode: async () => "live" as const,
}));

vi.mock("@/lib/captain/referral/referral-reward-ledger", () => ({
  readReferralRewardLedger,
  grantReferralRewardMonth,
}));

vi.mock("@/lib/captain/referral/referral-rewards-flag", () => ({
  isReferralRewardsEnabled,
}));

vi.mock("@/lib/deployment/mode", () => ({
  isSaaS,
}));

vi.mock("@/lib/logger", () => ({ logger }));

const reportException = vi.hoisted(() => vi.fn());
const reportWarning = vi.hoisted(() => vi.fn());

vi.mock("@/lib/observability/report-exception", () => ({
  reportException,
  reportWarning,
}));

function readSql(value: unknown): SqlNode | null {
  if (value == null || typeof value !== "object") return null;
  const obj = value as Record<string, unknown>;
  if (Array.isArray(obj.queryChunks)) {
    return {
      kind: "sql",
      parts: obj.queryChunks
        .map(readSql)
        .filter((part): part is SqlNode => part != null),
    };
  }
  if (
    Array.isArray(obj.value) &&
    obj.value.every((part) => typeof part === "string")
  ) {
    return { kind: "text", text: obj.value.join("") };
  }
  if (typeof obj.name === "string" && "table" in obj) {
    return { kind: "col", name: obj.name };
  }
  if ("encoder" in obj && "value" in obj) {
    return { kind: "param", value: obj.value };
  }
  return null;
}

function meaningful(parts: SqlNode[]): SqlNode[] {
  return parts.filter(
    (part) => !(part.kind === "text" && part.text.trim() === ""),
  );
}

function parsePred(node: SqlNode): Pred {
  if (node.kind !== "sql") {
    throw new Error(`expected sql, got ${node.kind}`);
  }
  const parts = meaningful(node.parts);
  if (parts.length === 1 && parts[0]?.kind === "sql")
    return parsePred(parts[0]);
  if (
    parts.length === 3 &&
    parts[0]?.kind === "text" &&
    parts[0].text === "(" &&
    parts[2]?.kind === "text" &&
    parts[2].text === ")" &&
    parts[1]?.kind === "sql"
  ) {
    return parseJoin(parts[1]);
  }
  return parseComparison(parts);
}

function parseJoin(node: SqlNode): Pred {
  if (node.kind !== "sql") throw new Error("expected join sql");
  const parts = meaningful(node.parts);
  const separators = parts
    .filter(
      (part): part is { kind: "text"; text: string } => part.kind === "text",
    )
    .map((part) => part.text);
  const items = parts.filter((part) => part.kind === "sql");
  if (separators.every((text) => text === " and ")) {
    return { op: "and", of: items.map(parsePred) };
  }
  if (separators.every((text) => text === " or ")) {
    return { op: "or", of: items.map(parsePred) };
  }
  throw new Error(`unknown join: ${separators.join("|")}`);
}

function parseComparison(parts: SqlNode[]): Pred {
  const nodes = meaningful(parts);
  const column = nodes.find((part) => part.kind === "col");
  const text = nodes
    .filter(
      (part): part is { kind: "text"; text: string } => part.kind === "text",
    )
    .map((part) => part.text)
    .join("");
  const param = nodes.find((part) => part.kind === "param");
  if (column?.kind !== "col") {
    throw new Error(`comparison without column: ${text}`);
  }
  if (text.includes("is not null")) {
    return { op: "isNotNull", column: column.name };
  }
  if (text.includes("is null")) return { op: "isNull", column: column.name };
  if (text.includes("<=") && param?.kind === "param") {
    return { op: "lte", column: column.name, value: param.value };
  }
  if (text.includes("=") && param?.kind === "param") {
    return { op: "eq", column: column.name, value: param.value };
  }
  throw new Error(`unsupported comparison: ${text}`);
}

function fieldValue(row: Record<string, unknown>, column: string): unknown {
  const key = COLUMN_TO_FIELD[column];
  if (!key) throw new Error(`unknown column ${column}`);
  return row[key];
}

function valuesEqual(left: unknown, right: unknown): boolean {
  if (left instanceof Date && right instanceof Date) {
    return left.getTime() === right.getTime();
  }
  return left === right;
}

function matchesPred(pred: Pred, row: Record<string, unknown>): boolean {
  switch (pred.op) {
    case "and":
      return pred.of.every((item) => matchesPred(item, row));
    case "or":
      return pred.of.some((item) => matchesPred(item, row));
    case "eq":
      return valuesEqual(fieldValue(row, pred.column), pred.value);
    case "isNull":
      return fieldValue(row, pred.column) == null;
    case "isNotNull":
      return fieldValue(row, pred.column) != null;
    case "lte": {
      const left = fieldValue(row, pred.column);
      if (!(left instanceof Date) || !(pred.value instanceof Date))
        return false;
      return left.getTime() <= pred.value.getTime();
    }
    default:
      return false;
  }
}

function matches(condition: unknown, row: Record<string, unknown>): boolean {
  const node = readSql(condition);
  if (!node) throw new Error("where clause was not SQL");
  return matchesPred(parsePred(node), row);
}

function limited(run: () => Record<string, unknown>[]) {
  const promise = Promise.resolve().then(run) as Promise<
    Record<string, unknown>[]
  > & {
    limit: (count: number) => Promise<Record<string, unknown>[]>;
  };
  promise.limit = (count) =>
    Promise.resolve().then(() => run().slice(0, count));
  return promise;
}

function sortByPaidAt<T extends { referredPaidAt?: Date | null }>(
  rows: T[],
): T[] {
  return [...rows].sort((a, b) => {
    const left =
      a.referredPaidAt instanceof Date ? a.referredPaidAt.getTime() : 0;
    const right =
      b.referredPaidAt instanceof Date ? b.referredPaidAt.getTime() : 0;
    return left - right;
  });
}

function project(
  row: Record<string, unknown>,
  shape?: Record<string, unknown>,
): Record<string, unknown> {
  if (!shape) return { ...row };
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(shape)) out[key] = row[key];
  return out;
}

function createDb() {
  return {
    select(shape?: Record<string, unknown>) {
      return {
        from(table: unknown) {
          return {
            where(condition: unknown) {
              const matched = () => {
                const name = getTableName(
                  table as Parameters<typeof getTableName>[0],
                );
                const rows =
                  name === "referral_attributions"
                    ? harness.state.attributions
                    : name === "household_billing"
                      ? harness.state.billing
                      : null;
                if (!rows) throw new Error(`unexpected table ${name}`);
                return rows
                  .filter((row) =>
                    matches(
                      condition,
                      row as unknown as Record<string, unknown>,
                    ),
                  )
                  .map((row) =>
                    project(row as unknown as Record<string, unknown>, shape),
                  );
              };
              const promise = limited(matched) as ReturnType<typeof limited> & {
                orderBy: () => ReturnType<typeof limited>;
              };
              promise.orderBy = () =>
                limited(() =>
                  sortByPaidAt(matched() as { referredPaidAt?: Date | null }[]),
                );
              return promise;
            },
          };
        },
      };
    },
    update(table: unknown) {
      return {
        set(values: Record<string, unknown>) {
          return {
            where(condition: unknown) {
              const apply = () => {
                const name = getTableName(
                  table as Parameters<typeof getTableName>[0],
                );
                if (name !== "referral_attributions") {
                  throw new Error(`unexpected update ${name}`);
                }
                const updated: Record<string, unknown>[] = [];
                for (const row of harness.state.attributions) {
                  if (
                    matches(
                      condition,
                      row as unknown as Record<string, unknown>,
                    )
                  ) {
                    Object.assign(row, values);
                    updated.push({ ...row });
                  }
                }
                return updated;
              };
              let applied: Record<string, unknown>[] | undefined;
              const run = () => {
                if (applied === undefined) applied = apply();
                return applied;
              };
              const promise = Promise.resolve().then(run) as Promise<
                Record<string, unknown>[]
              > & {
                returning: (
                  shape?: Record<string, unknown>,
                ) => Promise<Record<string, unknown>[]>;
              };
              promise.returning = (shape?: Record<string, unknown>) =>
                Promise.resolve().then(() =>
                  run().map((row) => project(row, shape)),
                );
              return promise;
            },
          };
        },
      };
    },
  };
}

vi.mock("@/lib/db", () => ({
  withServiceDb: async (
    fn: (db: ReturnType<typeof createDb>) => Promise<unknown>,
  ) => fn(createDb()),
}));

const referrer = "household-referrer";
const referred = "household-referred";
const paidAt = new Date("2026-02-01T00:00:00.000Z");
const afterHold = new Date("2026-02-16T00:00:00.000Z");

function attribution(overrides: Partial<Attribution> = {}): Attribution {
  return {
    id: "attr-1",
    codeId: "code-1",
    referrerHouseholdId: referrer,
    referredHouseholdId: referred,
    signedUpAt: new Date("2026-01-01T00:00:00.000Z"),
    referredPaidAt: paidAt,
    rewardSkippedAt: null,
    referrerGrantedAt: null,
    referredGrantedAt: null,
    referrerStripeCreditedAt: null,
    referredStripeCreditedAt: null,
    referrerLedgerReservedAt: null,
    referredLedgerReservedAt: null,
    referrerStripeIntentAt: null,
    referredStripeIntentAt: null,
    ...overrides,
  };
}

function billing(householdId: string, planId = "saas_pro"): Billing {
  return {
    householdId,
    planId,
    billingMode: planId === "saas_free" ? "none" : "subscription",
    stripeCustomerId: planId === "saas_free" ? null : "cus_test",
    stripeCustomerIdSandbox: null,
  };
}

function ledgerRow(monthsGranted: number, remaining: number) {
  return {
    householdId: referrer,
    calendarYear: 2026,
    monthsGranted,
    remaining,
  };
}

describe("referral reward settle", () => {
  beforeEach(() => {
    harness.state.attributions = [];
    harness.state.billing = [];
    createBalanceTransaction.mockReset();
    createBalanceTransaction.mockResolvedValue({ id: "cbtxn_test" });
    listBalanceTransactions.mockReset();
    listBalanceTransactions.mockResolvedValue({ data: [] });
    readReferralRewardLedger.mockReset();
    grantReferralRewardMonth.mockReset();
    isSaaS.mockReset();
    isSaaS.mockReturnValue(true);
    isReferralRewardsEnabled.mockReset();
    isReferralRewardsEnabled.mockResolvedValue(true);
    logger.warn.mockReset();
    logger.error.mockReset();
    reportException.mockReset();
    reportWarning.mockReset();
    readReferralRewardLedger.mockResolvedValue(ledgerRow(0, 12));
    grantReferralRewardMonth.mockImplementation(
      async (householdId: string) => ({
        householdId,
        calendarYear: 2026,
        monthsGranted: 1,
        remaining: 11,
      }),
    );
  });

  it("does not credit Stripe or set grantedAt when the year is already at 12 months", async () => {
    harness.state.attributions.push(attribution());
    harness.state.billing.push(billing(referrer));
    readReferralRewardLedger.mockResolvedValue(ledgerRow(12, 0));

    await settleReferralRewardsForHousehold(referrer, afterHold);

    expect(readReferralRewardLedger).toHaveBeenCalledWith(referrer, afterHold);
    expect(createBalanceTransaction).not.toHaveBeenCalled();
    expect(grantReferralRewardMonth).not.toHaveBeenCalled();
    const row = harness.state.attributions[0];
    expect(row?.referrerGrantedAt).toBeNull();
    expect(row?.referrerStripeCreditedAt).toBeNull();
  });

  it("does not credit Stripe when the ledger throws, then grants and credits once on retry", async () => {
    harness.state.attributions.push(attribution());
    harness.state.billing.push(billing(referrer));
    grantReferralRewardMonth
      .mockRejectedValueOnce(new Error("ledger down"))
      .mockResolvedValueOnce(ledgerRow(1, 11));

    await settleReferralRewardsForHousehold(referrer, afterHold);

    expect(createBalanceTransaction).not.toHaveBeenCalled();
    expect(grantReferralRewardMonth).toHaveBeenCalledTimes(1);
    expect(harness.state.attributions[0]?.referrerLedgerReservedAt).toBeNull();
    expect(harness.state.attributions[0]?.referrerStripeCreditedAt).toBeNull();
    expect(harness.state.attributions[0]?.referrerGrantedAt).toBeNull();

    await settleReferralRewardsForHousehold(referrer, afterHold);

    expect(createBalanceTransaction).toHaveBeenCalledTimes(1);
    expect(createBalanceTransaction).toHaveBeenCalledWith(
      "cus_test",
      {
        amount: -1299,
        currency: "eur",
        description: "Westara referral month",
        metadata: { attributionId: "attr-1", side: "referrer" },
      },
      { idempotencyKey: "referral-month:attr-1:referrer" },
    );
    expect(grantReferralRewardMonth).toHaveBeenCalledTimes(2);
    expect(harness.state.attributions[0]?.referrerGrantedAt).toEqual(afterHold);
    expect(harness.state.attributions[0]?.referrerStripeCreditedAt).toEqual(
      afterHold,
    );
    expect(harness.state.attributions[0]?.referrerStripeIntentAt).toEqual(
      afterHold,
    );
  });

  it("does not credit Stripe or close the side when the ledger refuses the month", async () => {
    harness.state.attributions.push(attribution());
    harness.state.billing.push(billing(referrer));
    grantReferralRewardMonth.mockResolvedValue(null);

    await settleReferralRewardsForHousehold(referrer, afterHold);

    expect(createBalanceTransaction).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalled();
    expect(harness.state.attributions[0]?.referrerLedgerReservedAt).toBeNull();
    expect(harness.state.attributions[0]?.referrerStripeCreditedAt).toBeNull();
    expect(harness.state.attributions[0]?.referrerGrantedAt).toBeNull();
  });

  it("credits Stripe and closes the side on the legitimate 12th ledger month", async () => {
    harness.state.attributions.push(attribution());
    harness.state.billing.push(billing(referrer));
    grantReferralRewardMonth.mockResolvedValue(ledgerRow(12, 0));

    await settleReferralRewardsForHousehold(referrer, afterHold);

    expect(createBalanceTransaction).toHaveBeenCalledTimes(1);
    expect(logger.warn).not.toHaveBeenCalled();
    expect(harness.state.attributions[0]?.referrerGrantedAt).toEqual(afterHold);
    expect(harness.state.attributions[0]?.referrerStripeCreditedAt).toEqual(
      afterHold,
    );
  });

  it("does not mark a Stripe credit when the household has no customer id", async () => {
    harness.state.attributions.push(attribution());
    harness.state.billing.push({
      ...billing(referrer),
      stripeCustomerId: null,
    });

    await settleReferralRewardsForHousehold(referrer, afterHold);

    expect(createBalanceTransaction).not.toHaveBeenCalled();
    expect(grantReferralRewardMonth).toHaveBeenCalledTimes(1);
    expect(harness.state.attributions[0]?.referrerStripeCreditedAt).toBeNull();
    expect(harness.state.attributions[0]?.referrerGrantedAt).toEqual(afterHold);
  });

  it("holds the credit until 14 days after the first payment, then settles", async () => {
    harness.state.attributions.push(attribution());
    harness.state.billing.push(billing(referrer));
    const duringHold = new Date("2026-02-10T00:00:00.000Z");

    await settleReferralRewardsForHousehold(referrer, duringHold);

    expect(createBalanceTransaction).not.toHaveBeenCalled();
    expect(grantReferralRewardMonth).not.toHaveBeenCalled();
    expect(harness.state.attributions[0]?.referrerGrantedAt).toBeNull();

    await settleReferralRewardsForHousehold(referrer, afterHold);

    expect(createBalanceTransaction).toHaveBeenCalledTimes(1);
    expect(grantReferralRewardMonth).toHaveBeenCalledWith(referrer, afterHold);
    expect(harness.state.attributions[0]?.referrerStripeCreditedAt).toEqual(
      afterHold,
    );
    expect(harness.state.attributions[0]?.referrerGrantedAt).toEqual(afterHold);
  });

  it("selects only due rows for the cron and skips the pass when rewards are off", async () => {
    const youngPaidAt = new Date("2026-02-10T00:00:00.000Z");
    harness.state.attributions.push(
      attribution({ id: "young", referredPaidAt: youngPaidAt }),
      attribution({ id: "due", referredPaidAt: paidAt }),
      attribution({
        id: "done",
        referredPaidAt: paidAt,
        referrerGrantedAt: afterHold,
        referredGrantedAt: afterHold,
      }),
    );
    harness.state.billing.push(
      billing(referrer),
      billing(referred, "saas_free"),
    );

    const held = await settleDueReferralRewards({
      now: new Date("2026-02-12T00:00:00.000Z"),
    });
    expect(held).toEqual({ scanned: 0, due: 0, settled: 0, errors: 0 });
    expect(createBalanceTransaction).not.toHaveBeenCalled();

    const due = await settleDueReferralRewards({ now: afterHold });
    expect(due.scanned).toBe(1);
    expect(due.due).toBe(1);
    expect(due.errors).toBe(0);
    expect(createBalanceTransaction).toHaveBeenCalledTimes(1);
    expect(createBalanceTransaction).toHaveBeenCalledWith(
      "cus_test",
      expect.objectContaining({ amount: -1299 }),
      { idempotencyKey: "referral-month:due:referrer" },
    );
    const dueRow = harness.state.attributions.find((row) => row.id === "due");
    const youngRow = harness.state.attributions.find(
      (row) => row.id === "young",
    );
    expect(dueRow?.referrerGrantedAt).toEqual(afterHold);
    expect(youngRow?.referrerGrantedAt).toBeNull();

    createBalanceTransaction.mockClear();
    isReferralRewardsEnabled.mockResolvedValue(false);
    const off = await settleDueReferralRewards({ now: afterHold });
    expect(off).toEqual({ scanned: 0, due: 0, settled: 0, errors: 0 });
    expect(createBalanceTransaction).not.toHaveBeenCalled();
  });

  it("lets only one of two concurrent attributions at remaining === 1 credit Stripe", async () => {
    const first = attribution({
      id: "attr-a",
      referredHouseholdId: "referred-a",
    });
    const second = attribution({
      id: "attr-b",
      referredHouseholdId: "referred-b",
    });
    harness.state.attributions.push(first, second);
    harness.state.billing.push(
      billing(referrer),
      billing("referred-a"),
      billing("referred-b"),
    );
    let monthsGranted = 11;
    grantReferralRewardMonth.mockImplementation(
      async (_householdId: string) => {
        await new Promise((resolve) => {
          setTimeout(resolve, 15);
        });
        if (monthsGranted >= 12) return null;
        monthsGranted += 1;
        return ledgerRow(monthsGranted, 12 - monthsGranted);
      },
    );

    const [left, right] = await Promise.all([
      settleReferralRewardsForHousehold(referrer, afterHold),
      settleReferralRewardsForHousehold(referrer, afterHold),
    ]);

    expect(left.errors + right.errors).toBe(0);
    expect(grantReferralRewardMonth).toHaveBeenCalledTimes(2);
    expect(createBalanceTransaction).toHaveBeenCalledTimes(1);
    const credited = harness.state.attributions.filter(
      (row) => row.referrerStripeCreditedAt != null,
    );
    const granted = harness.state.attributions.filter(
      (row) => row.referrerGrantedAt != null,
    );
    expect(credited).toHaveLength(1);
    expect(granted).toHaveLength(1);
    expect(credited[0]?.id).toBe(granted[0]?.id);
    const leftover = harness.state.attributions.find(
      (row) => row.id !== granted[0]?.id,
    );
    expect(leftover?.referrerGrantedAt).toBeNull();
    expect(leftover?.referrerStripeCreditedAt).toBeNull();
    expect(leftover?.referrerLedgerReservedAt).toBeNull();
  });

  it("on a same-side double call, reserves once and credits Stripe once", async () => {
    harness.state.attributions.push(attribution());
    harness.state.billing.push(billing(referrer));
    grantReferralRewardMonth.mockImplementation(async (householdId: string) => {
      await new Promise((resolve) => {
        setTimeout(resolve, 15);
      });
      return {
        householdId,
        calendarYear: 2026,
        monthsGranted: 1,
        remaining: 11,
      };
    });

    const [left, right] = await Promise.all([
      settleReferralRewardsForHousehold(referrer, afterHold),
      settleReferralRewardsForHousehold(referrer, afterHold),
    ]);

    expect(left.errors + right.errors).toBe(0);
    expect(grantReferralRewardMonth).toHaveBeenCalledTimes(1);
    expect(createBalanceTransaction).toHaveBeenCalledTimes(1);
    expect(createBalanceTransaction).toHaveBeenCalledWith(
      "cus_test",
      expect.objectContaining({
        metadata: { attributionId: "attr-1", side: "referrer" },
      }),
      { idempotencyKey: "referral-month:attr-1:referrer" },
    );
    expect(harness.state.attributions[0]?.referrerGrantedAt).toEqual(afterHold);
    expect(harness.state.attributions[0]?.referrerStripeCreditedAt).toEqual(
      afterHold,
    );
  });

  it("reconciles a lost Stripe response after 20 hours instead of crediting again", async () => {
    const intentAt = new Date(afterHold.getTime() - 21 * 60 * 60 * 1000);
    harness.state.attributions.push(
      attribution({
        referrerLedgerReservedAt: intentAt,
        referrerStripeIntentAt: intentAt,
      }),
    );
    harness.state.billing.push(billing(referrer));
    listBalanceTransactions.mockResolvedValue({
      data: [
        {
          id: "cbtxn_existing",
          metadata: { attributionId: "attr-1", side: "referrer" },
        },
      ],
    });

    await settleReferralRewardsForHousehold(referrer, afterHold);

    expect(listBalanceTransactions).toHaveBeenCalledWith("cus_test", {
      limit: 100,
    });
    expect(createBalanceTransaction).not.toHaveBeenCalled();
    expect(grantReferralRewardMonth).not.toHaveBeenCalled();
    expect(harness.state.attributions[0]?.referrerStripeCreditedAt).toEqual(
      afterHold,
    );
    expect(harness.state.attributions[0]?.referrerGrantedAt).toEqual(afterHold);
  });

  it("settles a due row even when more than `limit` stuck rows are older", async () => {
    const older = new Date("2026-01-15T00:00:00.000Z");
    for (let i = 0; i < 3; i += 1) {
      const stuckReferrer = `stuck-referrer-${i}`;
      harness.state.attributions.push(
        attribution({
          id: `stuck-${i}`,
          referrerHouseholdId: stuckReferrer,
          referredHouseholdId: `stuck-referred-${i}`,
          referredPaidAt: older,
        }),
      );
      harness.state.billing.push(
        billing(stuckReferrer, "saas_free"),
        billing(`stuck-referred-${i}`, "saas_free"),
      );
    }
    harness.state.attributions.push(
      attribution({
        id: "due-later",
        referrerHouseholdId: "due-referrer",
        referredHouseholdId: "due-referred",
        referredPaidAt: paidAt,
      }),
    );
    harness.state.billing.push(
      billing("due-referrer"),
      billing("due-referred", "saas_free"),
    );

    const pass = await settleDueReferralRewards({ now: afterHold, limit: 2 });
    expect(pass.due).toBe(1);
    expect(pass.scanned).toBe(1);
    expect(pass.errors).toBe(0);
    expect(createBalanceTransaction).toHaveBeenCalledTimes(1);
    expect(createBalanceTransaction).toHaveBeenCalledWith(
      "cus_test",
      expect.objectContaining({
        metadata: { attributionId: "due-later", side: "referrer" },
      }),
      { idempotencyKey: "referral-month:due-later:referrer" },
    );
    const dueRow = harness.state.attributions.find(
      (row) => row.id === "due-later",
    );
    const stuckRow = harness.state.attributions.find(
      (row) => row.id === "stuck-0",
    );
    expect(dueRow?.referrerGrantedAt).toEqual(afterHold);
    expect(stuckRow?.referrerGrantedAt).toBeNull();
  });

  it("reports a failed household settle to Sentry and counts the error", async () => {
    harness.state.attributions.push(attribution());
    harness.state.billing.push(billing(referrer));
    const failure = new Error("stripe down");
    grantReferralRewardMonth.mockRejectedValueOnce(failure);

    const result = await settleReferralRewardsForHousehold(referrer, afterHold);

    expect(result.errors).toBe(1);
    expect(reportException).toHaveBeenCalledTimes(1);
    expect(reportException).toHaveBeenCalledWith(failure, {
      route: "referral.reward_settle",
      tags: { event: "referral.reward_settle_failed" },
      extras: { householdId: referrer, attributionId: "attr-1" },
    });
  });

  it("raises a Sentry warning for a side reserved but never finished", async () => {
    harness.state.attributions.push(
      attribution({ referrerLedgerReservedAt: afterHold }),
    );
    harness.state.billing.push(billing(referrer));

    await settleReferralRewardsForHousehold(referrer, afterHold);

    expect(createBalanceTransaction).not.toHaveBeenCalled();
    expect(grantReferralRewardMonth).not.toHaveBeenCalled();
    expect(reportWarning).toHaveBeenCalledTimes(1);
    expect(reportWarning).toHaveBeenCalledWith(
      "referral.reward_reserved_incomplete",
      {
        route: "referral.reward_settle",
        tags: {
          alert: "referral.reward_reserved_incomplete",
          side: "referrer",
        },
        extras: {
          attributionId: "attr-1",
          householdId: referrer,
          side: "referrer",
        },
      },
    );
  });

  it("skips a reserved-only row in the cron and stays quiet", async () => {
    harness.state.attributions.push(
      attribution({ referrerLedgerReservedAt: afterHold }),
    );
    harness.state.billing.push(
      billing(referrer),
      billing(referred, "saas_free"),
    );

    const pass = await settleDueReferralRewards({ now: afterHold });

    expect(pass).toEqual({ scanned: 0, due: 0, settled: 0, errors: 0 });
    expect(createBalanceTransaction).not.toHaveBeenCalled();
    expect(grantReferralRewardMonth).not.toHaveBeenCalled();
    expect(reportWarning).not.toHaveBeenCalled();
  });

  it("settles only the due side in the cron when its sibling side is reserved-only", async () => {
    harness.state.attributions.push(
      attribution({ referrerLedgerReservedAt: afterHold }),
    );
    harness.state.billing.push(billing(referrer), billing(referred));

    const pass = await settleDueReferralRewards({ now: afterHold });

    expect(pass).toEqual({ scanned: 1, due: 1, settled: 1, errors: 0 });
    expect(grantReferralRewardMonth).toHaveBeenCalledTimes(1);
    expect(grantReferralRewardMonth).toHaveBeenCalledWith(referred, afterHold);
    expect(readReferralRewardLedger).not.toHaveBeenCalledWith(
      referrer,
      expect.anything(),
    );
    expect(createBalanceTransaction).toHaveBeenCalledTimes(1);
    expect(createBalanceTransaction).toHaveBeenCalledWith(
      "cus_test",
      expect.objectContaining({
        metadata: { attributionId: "attr-1", side: "referred" },
      }),
      { idempotencyKey: "referral-month:attr-1:referred" },
    );
    expect(reportWarning).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalledWith(
      "referral.reward_reserved_incomplete",
      expect.anything(),
    );
    const row = harness.state.attributions[0];
    expect(row?.referredGrantedAt).toEqual(afterHold);
    expect(row?.referredStripeCreditedAt).toEqual(afterHold);
    expect(row?.referrerLedgerReservedAt).toEqual(afterHold);
    expect(row?.referrerGrantedAt).toBeNull();
    expect(row?.referrerStripeIntentAt).toBeNull();
    expect(row?.referrerStripeCreditedAt).toBeNull();
  });

  it("stays idempotent and quiet across repeated cron runs on a mixed-side row", async () => {
    harness.state.attributions.push(
      attribution({ referredLedgerReservedAt: afterHold }),
    );
    harness.state.billing.push(billing(referrer), billing(referred));

    const first = await settleDueReferralRewards({ now: afterHold });
    const second = await settleDueReferralRewards({ now: afterHold });
    const third = await settleDueReferralRewards({
      now: new Date(afterHold.getTime() + 24 * 60 * 60 * 1000),
    });

    expect(first).toEqual({ scanned: 1, due: 1, settled: 1, errors: 0 });
    expect(second).toEqual({ scanned: 0, due: 0, settled: 0, errors: 0 });
    expect(third).toEqual({ scanned: 0, due: 0, settled: 0, errors: 0 });
    expect(grantReferralRewardMonth).toHaveBeenCalledTimes(1);
    expect(grantReferralRewardMonth).toHaveBeenCalledWith(referrer, afterHold);
    expect(createBalanceTransaction).toHaveBeenCalledTimes(1);
    expect(createBalanceTransaction).toHaveBeenCalledWith(
      "cus_test",
      expect.objectContaining({
        metadata: { attributionId: "attr-1", side: "referrer" },
      }),
      { idempotencyKey: "referral-month:attr-1:referrer" },
    );
    expect(reportWarning).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalledWith(
      "referral.reward_reserved_incomplete",
      expect.anything(),
    );
    const row = harness.state.attributions[0];
    expect(row?.referrerGrantedAt).toEqual(afterHold);
    expect(row?.referredGrantedAt).toBeNull();
    expect(row?.referredStripeIntentAt).toBeNull();
    expect(row?.referredStripeCreditedAt).toBeNull();
  });

  it("settles a household's due row in the cron without re-warning its other reserved-only row", async () => {
    harness.state.attributions.push(
      attribution({
        id: "attr-due",
        referredHouseholdId: "referred-due",
      }),
      attribution({
        id: "attr-stuck",
        referredHouseholdId: "referred-stuck",
        referrerLedgerReservedAt: afterHold,
      }),
    );
    harness.state.billing.push(
      billing(referrer),
      billing("referred-due", "saas_free"),
      billing("referred-stuck", "saas_free"),
    );

    const first = await settleDueReferralRewards({ now: afterHold });
    const second = await settleDueReferralRewards({ now: afterHold });

    expect(first).toEqual({ scanned: 1, due: 1, settled: 1, errors: 0 });
    expect(second).toEqual({ scanned: 0, due: 0, settled: 0, errors: 0 });
    expect(grantReferralRewardMonth).toHaveBeenCalledTimes(1);
    expect(createBalanceTransaction).toHaveBeenCalledTimes(1);
    expect(createBalanceTransaction).toHaveBeenCalledWith(
      "cus_test",
      expect.objectContaining({
        metadata: { attributionId: "attr-due", side: "referrer" },
      }),
      { idempotencyKey: "referral-month:attr-due:referrer" },
    );
    expect(reportWarning).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalledWith(
      "referral.reward_reserved_incomplete",
      expect.anything(),
    );
    const stuck = harness.state.attributions.find(
      (row) => row.id === "attr-stuck",
    );
    expect(stuck?.referrerGrantedAt).toBeNull();
    expect(stuck?.referrerStripeIntentAt).toBeNull();
    expect(stuck?.referrerLedgerReservedAt).toEqual(afterHold);
  });

  it("still warns reward_reserved_incomplete on a manual settle of a shared household", async () => {
    harness.state.attributions.push(
      attribution({
        id: "attr-due",
        referredHouseholdId: "referred-due",
      }),
      attribution({
        id: "attr-stuck",
        referredHouseholdId: "referred-stuck",
        referrerLedgerReservedAt: afterHold,
      }),
    );
    harness.state.billing.push(billing(referrer));

    const result = await settleReferralRewardsForHousehold(referrer, afterHold);

    expect(result).toEqual({ errors: 0 });
    expect(grantReferralRewardMonth).toHaveBeenCalledTimes(1);
    expect(createBalanceTransaction).toHaveBeenCalledTimes(1);
    expect(reportWarning).toHaveBeenCalledTimes(1);
    expect(reportWarning).toHaveBeenCalledWith(
      "referral.reward_reserved_incomplete",
      expect.objectContaining({
        extras: {
          attributionId: "attr-stuck",
          householdId: referrer,
          side: "referrer",
        },
      }),
    );
    expect(logger.warn).toHaveBeenCalledWith(
      "referral.reward_reserved_incomplete",
      { attributionId: "attr-stuck", householdId: referrer, side: "referrer" },
    );
  });

  it("keeps an intent-stamped row due in the cron", async () => {
    harness.state.attributions.push(
      attribution({
        referrerLedgerReservedAt: afterHold,
        referrerStripeIntentAt: afterHold,
      }),
    );
    harness.state.billing.push(billing(referrer));

    const pass = await settleDueReferralRewards({ now: afterHold });

    expect(pass.due).toBe(1);
    expect(pass.errors).toBe(0);
  });

  it("does not abort a settle when the Sentry exception report throws", async () => {
    harness.state.attributions.push(attribution());
    harness.state.billing.push(billing(referrer));
    grantReferralRewardMonth.mockRejectedValueOnce(new Error("stripe down"));
    reportException.mockImplementationOnce(() => {
      throw new Error("sentry down");
    });

    const result = await settleReferralRewardsForHousehold(referrer, afterHold);

    expect(result).toEqual({ errors: 1 });
    expect(reportException).toHaveBeenCalledTimes(1);
  });

  it("does not abort a settle when the Sentry warning report throws", async () => {
    harness.state.attributions.push(
      attribution({ referrerLedgerReservedAt: afterHold }),
    );
    harness.state.billing.push(billing(referrer));
    reportWarning.mockImplementationOnce(() => {
      throw new Error("sentry down");
    });

    await expect(
      settleReferralRewardsForHousehold(referrer, afterHold),
    ).resolves.toEqual({ errors: 0 });
    expect(reportWarning).toHaveBeenCalledTimes(1);
  });

  it("stays quiet on a clean pass", async () => {
    harness.state.attributions.push(attribution());
    harness.state.billing.push(billing(referrer));

    await settleDueReferralRewards({ now: afterHold });

    expect(reportException).not.toHaveBeenCalled();
    expect(reportWarning).not.toHaveBeenCalled();
  });
});
