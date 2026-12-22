import { getTableName } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type LedgerRow = {
  householdId: string;
  calendarYear: number;
  monthsGranted: number;
};

const harness = vi.hoisted(() => ({
  state: { rows: [] as LedgerRow[] },
}));

function createDb() {
  return {
    update(table: unknown) {
      return {
        set(values: { monthsGranted?: unknown; updatedAt?: Date }) {
          return {
            where(condition: unknown) {
              const name = getTableName(
                table as Parameters<typeof getTableName>[0],
              );
              if (name !== "referral_reward_months") {
                throw new Error(`unexpected update ${name}`);
              }
              void condition;
              void values;
              const updated: { monthsGranted: number }[] = [];
              for (const row of harness.state.rows) {
                if (row.monthsGranted < 12) {
                  row.monthsGranted += 1;
                  updated.push({ monthsGranted: row.monthsGranted });
                }
              }
              const result = Promise.resolve(updated);
              (
                result as Promise<{ monthsGranted: number }[]> & {
                  returning: () => Promise<{ monthsGranted: number }[]>;
                }
              ).returning = () => Promise.resolve(updated);
              return result;
            },
          };
        },
      };
    },
    insert(table: unknown) {
      return {
        values(input: {
          householdId: string;
          calendarYear: number;
          monthsGranted: number;
        }) {
          const apply = () => {
            const name = getTableName(
              table as Parameters<typeof getTableName>[0],
            );
            if (name !== "referral_reward_months") {
              throw new Error(`unexpected insert ${name}`);
            }
            const exists = harness.state.rows.some(
              (row) =>
                row.householdId === input.householdId &&
                row.calendarYear === input.calendarYear,
            );
            if (exists) return [] as { monthsGranted: number }[];
            harness.state.rows.push({
              householdId: input.householdId,
              calendarYear: input.calendarYear,
              monthsGranted: input.monthsGranted,
            });
            return [{ monthsGranted: input.monthsGranted }];
          };
          const chain = {
            onConflictDoNothing() {
              const rows = apply();
              return {
                returning: () => Promise.resolve(rows),
              };
            },
          };
          return chain;
        },
      };
    },
    select() {
      return {
        from(table: unknown) {
          return {
            where() {
              const name = getTableName(
                table as Parameters<typeof getTableName>[0],
              );
              if (name !== "referral_reward_months") {
                throw new Error(`unexpected select ${name}`);
              }
              const promise = Promise.resolve(harness.state.rows) as Promise<
                LedgerRow[]
              > & {
                limit: (count: number) => Promise<LedgerRow[]>;
              };
              promise.limit = (count) =>
                Promise.resolve(harness.state.rows.slice(0, count));
              return promise;
            },
          };
        },
      };
    },
  };
}

vi.mock("@/lib/db", () => ({
  withOwnerDb: async (
    fn: (db: ReturnType<typeof createDb>) => Promise<unknown>,
  ) => fn(createDb()),
}));

import { grantReferralRewardMonth } from "./referral-reward-ledger";

const householdId = "household-ledger";
const now = new Date("2026-06-15T00:00:00.000Z");

describe("grantReferralRewardMonth ledger boundary", () => {
  beforeEach(() => {
    harness.state.rows = [];
  });

  it("allows the 12th month and refuses the 13th on a real ledger counter", async () => {
    let last = null as Awaited<ReturnType<typeof grantReferralRewardMonth>>;
    for (let month = 1; month <= 11; month += 1) {
      last = await grantReferralRewardMonth(householdId, now);
      expect(last).toMatchObject({
        householdId,
        calendarYear: 2026,
        monthsGranted: month,
        remaining: 12 - month,
      });
    }
    expect(harness.state.rows[0]?.monthsGranted).toBe(11);

    const twelfth = await grantReferralRewardMonth(householdId, now);
    expect(twelfth).toMatchObject({
      householdId,
      calendarYear: 2026,
      monthsGranted: 12,
      remaining: 0,
    });
    expect(harness.state.rows[0]?.monthsGranted).toBe(12);

    const thirteenth = await grantReferralRewardMonth(householdId, now);
    expect(thirteenth).toBeNull();
    expect(harness.state.rows[0]?.monthsGranted).toBe(12);
  });
});
