import { describe, expect, it } from "vitest";

import {
  realizedKpiFromOwnerGroups,
  realizedKpiYtdYearBerlin,
} from "@/lib/captain/bridge/bridge-realized-kpi-shared";
import type { ClosedRoundEvent } from "@/lib/captain/reports/closed-positions-from-logbook-shared";
import { positionEventOwnerPositionKey } from "@/lib/captain/reports/logbook-position-events-shared";

function event(
  partial: Partial<ClosedRoundEvent> &
    Pick<ClosedRoundEvent, "transactionType" | "quantity">,
): ClosedRoundEvent {
  return {
    price: null,
    amountEur: 0,
    transactionDate: "2024-01-01",
    createdAt: new Date("2024-01-01T00:00:00.000Z"),
    ...partial,
  };
}

describe("realizedKpiFromOwnerGroups", () => {
  it("keeps two members with the same ticker in separate FIFO streams", () => {
    const aKey = positionEventOwnerPositionKey("user-a", "acct-a", "AAPL");
    const bKey = positionEventOwnerPositionKey("user-b", "acct-b", "AAPL");
    expect(aKey).not.toBe(bKey);

    const methods = new Map([
      ["user-a", "fifo" as const],
      ["user-b", "fifo" as const],
    ]);
    const kpi = realizedKpiFromOwnerGroups(
      [
        {
          userId: "user-a",
          events: [
            event({
              transactionType: "buy",
              quantity: 1,
              price: 100,
              amountEur: 100,
              transactionDate: "2024-01-02",
            }),
            event({
              transactionType: "sell",
              quantity: 1,
              price: 110,
              amountEur: -110,
              transactionDate: "2024-01-03",
            }),
          ],
        },
        {
          userId: "user-b",
          events: [
            event({
              transactionType: "buy",
              quantity: 1,
              price: 10,
              amountEur: 10,
              transactionDate: "2024-01-01",
            }),
          ],
        },
      ],
      methods,
    );

    // Per-person: A sells vs 100 → +10. Merged FIFO would sell vs B's 10 → +100.
    expect(kpi.realizedAllTimePnl).toBeCloseTo(10);
    expect(kpi.realizedSellCount).toBe(1);
  });

  it("treats zero sells as zeros, not null", () => {
    const kpi = realizedKpiFromOwnerGroups([], new Map());
    expect(kpi.realizedAllTimePnl).toBe(0);
    expect(kpi.realizedSellCount).toBe(0);
    expect(kpi.realizedYtdYear).toBe(realizedKpiYtdYearBerlin());
  });
});
