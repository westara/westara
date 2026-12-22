import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  bridgeCashCardFullRow,
  bridgeCashCardState,
  cashAssignOpen,
  formatCashCardDay,
  formatCashCardFullDate,
} from "@/lib/captain/bridge/bridge-cash-card-state-shared";

type Overview = Parameters<typeof bridgeCashCardState>[0]["overview"];

const wallet = (balance: number, createdAt: string | null = "2026-09-01") => ({
  id: "w1",
  userId: "u1",
  name: "Portemonnaie",
  ownerLabel: null,
  balance,
  createdAt,
});
const slip = (date: string) =>
  ({ budgetTransactionId: `t-${date}`, date, amount: 100 }) as never;
const ov = (o: Partial<NonNullable<Overview>>): Overview =>
  ({ wallets: [], open: [], setup: [], ...o }) as NonNullable<Overview>;
const st = (overview: Overview, comingEnabled = false) =>
  bridgeCashCardState({ loaded: true, error: false, overview, comingEnabled });

describe("bridgeCashCardState (Portemonnaie v3 §3)", () => {
  it("loading and error", () => {
    expect(
      bridgeCashCardState({
        loaded: false,
        error: false,
        overview: null,
        comingEnabled: false,
      }),
    ).toBe("loading");
    expect(st(null)).toBe("error");
    expect(
      bridgeCashCardState({
        loaded: true,
        error: true,
        overview: ov({}),
        comingEnabled: false,
      }),
    ).toBe("error");
  });

  it("empty vs one-tap offer", () => {
    expect(st(ov({}))).toBe("empty");
    expect(st(ov({ setup: [{ bankAccountId: "b" } as never] }))).toBe("offer");
  });

  it("open1 / openN / nothing / negative", () => {
    expect(st(ov({ wallets: [wallet(240)], open: [slip("2026-10-14")] }))).toBe(
      "open1",
    );
    expect(
      st(
        ov({
          wallets: [wallet(240)],
          open: [slip("2026-10-14"), slip("2026-10-15")],
        }),
      ),
    ).toBe("openN");
    expect(st(ov({ wallets: [wallet(240)] }))).toBe("nothing");
    expect(st(ov({ wallets: [wallet(-35)] }))).toBe("negative");
  });

  it("S4-a (D1): first only for an auto-created, undismissed wallet, flag on", () => {
    // Manual wallet created on the day of the withdrawal: never first.
    const manualSameDay = ov({
      wallets: [wallet(100, "2026-10-14T09:00:00Z")],
      open: [slip("2026-10-14")],
    });
    expect(st(manualSameDay, true)).toBe("open1");
    // Auto-created (server sets firstExplainer until dismissed).
    const auto = ov({
      wallets: [
        { ...wallet(100, "2026-09-01T09:00:00Z"), firstExplainer: true },
      ],
      open: [slip("2026-10-14")],
    });
    expect(st(auto, true)).toBe("first");
    expect(st(auto, false)).toBe("open1");
  });
});

describe("cashAssignOpen", () => {
  it("keeps Kontotransfer rows and drops Bargeld ausgegeben rests", () => {
    const rows = cashAssignOpen([
      { autoRest: true, id: "spent" },
      { id: "transfer" },
      { partlySplit: true, id: "rest" },
    ]);
    expect(rows.map((row) => row.id)).toEqual(["transfer", "rest"]);
  });
});

describe("long12", () => {
  it("sits under the chart once Konten has more than six rows", () => {
    expect(bridgeCashCardFullRow(6)).toBe(false);
    expect(bridgeCashCardFullRow(7)).toBe(true);
  });
});

describe("DE dates (no trailing dot)", () => {
  const de = JSON.parse(
    readFileSync(path.join(process.cwd(), "messages/de.json"), "utf8"),
  ) as {
    cash: { card: { firstExplainer: string; openOne: string } };
    cashLegacy: { card: { firstExplainer: string } };
  };

  it("full date never ends in a dot", () => {
    expect(formatCashCardFullDate("2026-10-14", "de-DE")).toBe("14.10.2026");
    expect(formatCashCardDay("2026-10-14", "de-DE")).toBe("14.10.");
  });

  it("rendered DE strings never contain '..'", () => {
    const first = de.cash.card.firstExplainer.replace(
      "{date}",
      formatCashCardFullDate("2026-10-14", "de-DE"),
    );
    expect(first).toBe(
      "Angelegt nach der Abhebung vom 14.10.2026. Zählt einmal im Vermögen.",
    );
    // Flag-off snapshot stays the longer sentence. Live cash.card does not.
    expect(de.cashLegacy.card.firstExplainer).toBe(
      "Automatisch angelegt nach der Abhebung vom {date}. Zählt einmal im Vermögen.",
    );
    const one = de.cash.card.openOne
      .replace("{amount}", "240,00 €")
      .replace("{date}", formatCashCardDay("2026-10-14", "de-DE"));
    expect(first).not.toContain("..");
    expect(one).not.toContain("..");
  });
});
