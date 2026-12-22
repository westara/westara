/**
 * A cleared hashed twin (the drop side of a reconcile or twin-import pair)
 * must not settle a logbook trade. Two identical buys share one Giro
 * Wertpapierabrechnung. Its twin used to settle the second buy, so that buy
 * vanished from the pending list and from cross-month valuta.
 *  - getPendingSettlementSnapshot (Open Banking Giro actuals),
 *  - getCrossMonthValuta (this month's Giro actuals for last month's trades).
 * Controls: the kept booking still settles one buy, and a cleared manual row
 * without hash (a Bargeld flag) still settles like any booking.
 *
 * Synthetic data only.
 */

import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  revalidateTag: () => undefined,
  revalidatePath: () => undefined,
  unstable_cache: (fn: unknown) => fn,
}));

import {
  addIsoUtcDays,
  emptyCrossMonthValuta,
} from "@/lib/captain/bridge/pending-settlement-shared";
import {
  calendarDayYmdInTimeZone,
  DEFAULT_CAPTAIN_TIMEZONE,
} from "@/lib/captain/profile/timezone-shared";
import { withOwnerDb, withUserDb } from "@/lib/db";
import {
  accounts,
  bankAisConnections,
  budgetTransactions,
  transactions,
} from "@/lib/db/domain-schema";
import { createEphemeralCaptainTracker } from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
const BANK = "Vitest Twin Bank";
const PAYEE = "Wertpapierabrechnung Kauf VTWN";

type Seed = { userId: string; depotId: string; giroId: string };

describe.skipIf(!hasDb)(
  "Pending settlement: cleared hashed twins never settle a trade",
  () => {
    const tenants = createEphemeralCaptainTracker();
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    let seq = 0;

    afterAll(async () => {
      await tenants.cleanup();
    });

    /** Depot + Giro on one bank, two identical 1000 € buys on `tradeDay`. */
    async function seed(
      label: string,
      tradeDay: string,
      opts: { openBanking: boolean },
    ): Promise<Seed> {
      seq += 1;
      const captain = await tenants.register(`ps-twin-${label}`);
      const userId = captain.id;
      const [depotId, giroId] = await withUserDb(userId, async (db) => {
        const rows = await db
          .insert(accounts)
          .values([
            {
              userId,
              name: `Vitest Depot ${seq}`,
              slug: `vitest-ps-depot-${seq}-${stamp}`,
              accountType: "bank_portfolio",
              nativeCurrency: "EUR",
              institutionName: BANK,
            },
            {
              userId,
              name: `Vitest Konto ${seq}`,
              slug: `vitest-ps-cash-${seq}-${stamp}`,
              accountType: "bank_cash",
              nativeCurrency: "EUR",
              institutionName: BANK,
            },
          ])
          .returning({ id: accounts.id });
        return [rows[0]?.id ?? "", rows[1]?.id ?? ""];
      });
      await withOwnerDb(async (db) => {
        if (opts.openBanking) {
          await db.insert(bankAisConnections).values({
            userId,
            accountId: giroId,
            institutionId: "vitest-twin-bank",
            institutionName: BANK,
            requisitionId: `vitest-ps-req-${seq}-${stamp}`,
            remoteKind: "cash",
            status: "linked",
          });
        }
        await db.insert(transactions).values(
          [1, 2].map(() => ({
            userId,
            accountId: depotId,
            symbol: "VTWN",
            name: "Vitest Twin AG",
            transactionType: "buy" as const,
            quantity: "10",
            price: "100",
            amount: "1000",
            amountEur: "1000",
            currency: "EUR",
            transactionDate: tradeDay,
          })),
        );
      });
      return { userId, depotId, giroId };
    }

    async function addGiroRow(
      s: Seed,
      day: string,
      row: { importHash: string | null; cleared: boolean },
    ): Promise<void> {
      await withOwnerDb((db) =>
        db.insert(budgetTransactions).values({
          userId: s.userId,
          accountId: s.giroId,
          flow: "expense",
          date: day,
          payee: PAYEE,
          amount: "1000.00",
          category: "Investments",
          importHash: row.importHash,
          cleared: row.cleared,
        }),
      );
    }

    const kept = (s: Seed, day: string) =>
      addGiroRow(s, day, {
        importHash: `vitest-ps-kept-${seq}-${stamp}`,
        cleared: false,
      });
    const twin = (s: Seed, day: string) =>
      addGiroRow(s, day, {
        importHash: `vitest-ps-twin-${seq}-${stamp}`,
        cleared: true,
      });

    describe("getPendingSettlementSnapshot", () => {
      // Same calendar day the service uses (profile timezone, default Berlin).
      const asOf = calendarDayYmdInTimeZone(DEFAULT_CAPTAIN_TIMEZONE);
      const tradeDay = addIsoUtcDays(asOf, -1);

      async function read(userId: string) {
        const { getPendingSettlementSnapshot } = await import(
          "@/lib/captain/bridge/pending-settlement"
        );
        return getPendingSettlementSnapshot(userId, { kind: "all" });
      }

      it("the twin does not settle the second buy", async () => {
        const s = await seed("snap-twin", tradeDay, { openBanking: true });
        await kept(s, tradeDay);
        const before = await read(s.userId);
        expect(before.tradeCount).toBe(1);
        expect(before.unsettledCashDelta).toBeCloseTo(-1000, 2);
        await twin(s, tradeDay);
        expect(await read(s.userId)).toEqual(before);
      });

      it("no Giro booking: both buys stay pending", async () => {
        const s = await seed("snap-none", tradeDay, { openBanking: true });
        const snap = await read(s.userId);
        expect(snap.tradeCount).toBe(2);
        expect(snap.unsettledCashDelta).toBeCloseTo(-2000, 2);
        expect(snap.trades.map((row) => row.symbol)).toEqual(["VTWN", "VTWN"]);
      });

      it("a cleared manual row without hash still settles a buy", async () => {
        const s = await seed("snap-flag", tradeDay, { openBanking: true });
        await kept(s, tradeDay);
        await addGiroRow(s, tradeDay, { importHash: null, cleared: true });
        const snap = await read(s.userId);
        expect(snap.tradeCount).toBe(0);
        expect(snap.unsettledCashDelta).toBe(0);
      });
    });

    describe("getCrossMonthValuta", () => {
      const month = {
        monthStart: "2026-11-01",
        nextMonthStart: "2026-12-01",
        closed: true,
      };
      const tradeDay = "2026-10-30";
      const giroDay = "2026-11-02";

      async function read(userId: string) {
        const { getCrossMonthValuta } = await import(
          "@/lib/captain/bridge/pending-settlement"
        );
        return getCrossMonthValuta(userId, month);
      }

      it("the twin does not add a second settled buy", async () => {
        const s = await seed("valuta-twin", tradeDay, { openBanking: false });
        await kept(s, giroDay);
        const before = await read(s.userId);
        expect(before.amount).toBeCloseTo(-1000, 2);
        expect(before.trades).toEqual([
          { symbol: "VTWN", date: tradeDay, cashEffect: -1000 },
        ]);
        await twin(s, giroDay);
        expect(await read(s.userId)).toEqual(before);
      });

      it("only a twin on Giro: nothing settled this month", async () => {
        const s = await seed("valuta-only", tradeDay, { openBanking: false });
        await twin(s, giroDay);
        expect(await read(s.userId)).toEqual(emptyCrossMonthValuta());
      });

      it("a cleared manual row without hash still settles a buy", async () => {
        const s = await seed("valuta-flag", tradeDay, { openBanking: false });
        await kept(s, giroDay);
        await addGiroRow(s, giroDay, { importHash: null, cleared: true });
        const valuta = await read(s.userId);
        expect(valuta.amount).toBeCloseTo(-2000, 2);
        expect(valuta.trades).toHaveLength(2);
      });
    });
  },
);
