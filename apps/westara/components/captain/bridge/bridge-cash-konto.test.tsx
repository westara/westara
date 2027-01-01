/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  BridgeCashKontoMeta,
  BridgeCashKontoProvider,
  BridgeCashKontoRow,
  BridgeCashKontoTail,
  bridgeCashKontoStandsDiffer,
} from "@/components/captain/bridge/bridge-cash-konto";
import { writeBridgeWealthAmountsHidden } from "@/lib/captain/bridge/bridge-wealth-privacy-shared";
import type { CashOverviewClient } from "@/lib/captain/budget/budget-cash-wallet-client-shared";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("next-intl", () => ({
  useTranslations:
    (ns: string) => (key: string, values?: Record<string, unknown>) => {
      if (!values) return `${ns}.${key}`;
      if ("amount" in values) {
        return `${ns}.${key}:{amount=${String(values.amount)}}`;
      }
      if ("count" in values) {
        return `${ns}.${key}:${String(values.count)}`;
      }
      return `${ns}.${key}`;
    },
}));
vi.mock("@/hooks/use-base-currency", () => ({ useBaseCurrency: () => "EUR" }));
vi.mock("@/hooks/use-format-base-money", async () => {
  const { formatMoney } = await vi.importActual<
    typeof import("@/lib/captain/core/formatters")
  >("@/lib/captain/core/formatters");
  return {
    useFormatBaseMoney: () => ({
      money: (v: number) => formatMoney(v, "EUR", true, "de-DE"),
      formatLocale: "de-DE",
    }),
  };
});
vi.mock("@/components/captain/accounts/account-form-sheet", () => ({
  AccountFormSheet: () => null,
}));
vi.mock("@/components/captain/cash/cash-spend-sheet", () => ({
  CashSpendSheet: () => null,
}));
vi.mock("@/components/captain/cash/cash-deposit-sheet", () => ({
  CashDepositSheet: () => null,
}));
vi.mock("@/components/captain/accounts/account-type-mark", () => ({
  AccountTypeMark: () => null,
}));

const wallet = (
  userId: string,
  balance: number,
  id = userId,
): CashOverviewClient["wallets"][number] => ({
  id,
  userId,
  name: "Portemonnaie",
  ownerLabel: null,
  balance,
  isPortemonnaie: true,
});

function overview(patch: Partial<CashOverviewClient> = {}): CashOverviewClient {
  return {
    wallets: [wallet("u1", 50)],
    total: 50,
    open: [],
    openTotal: 0,
    setup: [],
    recentAtm: false,
    promotable: [],
    suggestions: [],
    ...patch,
  };
}

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  host.remove();
  writeBridgeWealthAmountsHidden(false);
  vi.unstubAllGlobals();
});

function stubOverview(next: CashOverviewClient) {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(JSON.stringify({ ok: true, overview: next }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    ),
  );
}

async function renderRow(
  next: CashOverviewClient,
  extra: {
    rowValue?: number;
    actorUserId?: string;
    walletsOnly?: boolean;
    hasPortemonnaieRow?: boolean;
    comingEnabled?: boolean;
    person?: string | null;
  } = {},
) {
  stubOverview(next);
  const rowValue = extra.rowValue ?? next.total;
  await act(async () => {
    root.render(
      <BridgeCashKontoProvider
        person={extra.person ?? null}
        actorUserId={extra.actorUserId ?? "u1"}
        walletsOnly={extra.walletsOnly ?? false}
        comingEnabled={extra.comingEnabled ?? true}
        hasPortemonnaieRow={extra.hasPortemonnaieRow ?? true}
      >
        <div>
          <BridgeCashKontoRow rowValue={rowValue}>
            <BridgeCashKontoMeta rowValue={rowValue} />
          </BridgeCashKontoRow>
          <BridgeCashKontoTail />
        </div>
      </BridgeCashKontoProvider>,
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe("bridgeCashKontoStandsDiffer", () => {
  it("stays quiet for one person", () => {
    expect(
      bridgeCashKontoStandsDiffer({
        memberCount: 1,
        rowValue: 50,
        spendStand: 50,
      }),
    ).toBe(false);
  });

  it("names your stand when the row total is not the tin you can spend", () => {
    expect(
      bridgeCashKontoStandsDiffer({
        memberCount: 2,
        rowValue: 700,
        spendStand: 10,
      }),
    ).toBe(true);
    expect(
      bridgeCashKontoStandsDiffer({
        memberCount: 2,
        rowValue: 20,
        spendStand: 20,
      }),
    ).toBe(false);
  });
});

describe("Konten Portemonnaie row", () => {
  it("links the row to Bargeld and offers Ausgabe when the stand is above zero", async () => {
    await renderRow(overview());
    const link = host.querySelector("a[data-bridge-cash-row]");
    const spend = host.querySelector("[data-bridge-cash-spend]");
    const grid = host.querySelector(".bridge-account-card__cash-grid");
    expect(link?.getAttribute("href")).toBe("/cash");
    expect(link?.classList.contains("captain-focus-ring")).toBe(true);
    expect(host.querySelectorAll("a[data-bridge-cash-row]")).toHaveLength(1);
    expect(spend?.tagName).toBe("BUTTON");
    expect(spend?.textContent).toBe("cash.actions.expense");
    expect(link?.contains(spend as Node)).toBe(false);
    expect(grid?.contains(spend as Node)).toBe(true);
    expect(host.querySelector(".bridge-cash-wallet")).toBeNull();
    expect(host.querySelector("[data-bridge-cash-stand]")).toBeNull();
    expect(link?.getAttribute("aria-label")).toContain("50,00");
  });

  it("masks the Portemonnaie amount in the hit-link aria-label when privacy is on", async () => {
    writeBridgeWealthAmountsHidden(true);
    await renderRow(overview());
    const link = host.querySelector("a[data-bridge-cash-row]");
    const label = link?.getAttribute("aria-label") ?? "";
    expect(label).toContain("Amount hidden");
    expect(label).not.toContain("50,00");
  });

  it("keeps the household person on the Bargeld link", async () => {
    await renderRow(overview(), { person: "me" });
    expect(
      host.querySelector("a[data-bridge-cash-row]")?.getAttribute("href"),
    ).toBe("/cash?person=me");
  });

  it("lets the hit link take the row click and leaves Ausgabe its own control", () => {
    const css = readFileSync(
      path.join(process.cwd(), "app/globals.css"),
      "utf8",
    );
    const gridRule = css.slice(
      css.indexOf(".bridge-account-card__cash-grid {"),
      css.indexOf(".bridge-account-card__cash-hit {"),
    );
    expect(gridRule).toContain("pointer-events: none");
    const hitRule = css.slice(
      css.indexOf(".bridge-account-card__cash-hit {"),
      css.indexOf(".bridge-account-card__cash-meta {"),
    );
    expect(hitRule).toContain("min-height: 2.75rem");
    const rowRule = css.slice(
      css.indexOf(".bridge-account-card__row--cash {"),
      css.indexOf(".bridge-account-card__cash-grid {"),
    );
    expect(rowRule).toContain("min-height: 2.75rem");
    const spendRule = css.slice(
      css.indexOf(".bridge-account-card__cash-spend {"),
      css.indexOf(".bridge-account-card__cash-spend::before"),
    );
    expect(spendRule).toContain("pointer-events: auto");
    const card = readFileSync(
      path.join(
        process.cwd(),
        "components/captain/bridge/bridge-account-card.tsx",
      ),
      "utf8",
    );
    expect(card).toContain("announcedByHitLink={cashLine || helped}");
    expect(card).toContain("aria-hidden={announcedByHitLink || undefined}");
  });

  it("drops Ausgabe at zero", async () => {
    await renderRow(overview({ wallets: [wallet("u1", 0)], total: 0 }));
    expect(host.querySelector("[data-bridge-cash-row]")).not.toBeNull();
    expect(host.querySelector("[data-bridge-cash-spend]")).toBeNull();
  });

  it("shows the minus hint and no Ausgabe when the tin is below zero", async () => {
    await renderRow(overview({ wallets: [wallet("u1", -5)], total: -5 }));
    expect(host.textContent).toContain("cash.card.negativeHint");
    expect(host.querySelector("[data-bridge-cash-spend]")).toBeNull();
  });

  it("names the spendable stand when the household total is someone else's cash", async () => {
    await renderRow(
      overview({
        wallets: [wallet("u1", 10, "a"), wallet("u2", 690, "b")],
        total: 700,
      }),
      { rowValue: 700, actorUserId: "u1" },
    );
    expect(
      host.querySelector("[data-bridge-cash-stand]")?.textContent,
    ).toContain("cash.card.yourStand");
    expect(
      host.querySelector("[data-bridge-cash-stand]")?.textContent,
    ).toContain("10,00\u00a0€");
    expect(host.querySelector("[data-bridge-cash-spend]")).not.toBeNull();
  });

  it("keeps an open deposit on the row", async () => {
    await renderRow(
      overview({
        deposits: {
          open: [
            {
              budgetTransactionId: "d1",
              date: "2026-10-12",
              amount: 120,
              bankAccountId: "giro",
            },
          ],
          noWalletOffer: [],
        },
      }),
    );
    expect(
      host.querySelector("[data-cash-deposit-open]")?.textContent,
    ).toContain("cash.card.assign");
  });

  it("offers to create a wallet when Konten has no Portemonnaie row", async () => {
    await renderRow(
      overview({
        wallets: [],
        total: 0,
        setup: [{ bankAccountId: "giro", ownerLabel: null, count: 3 }],
      }),
      { hasPortemonnaieRow: false, rowValue: 0 },
    );
    expect(
      host.querySelector("[data-bridge-cash-create]")?.textContent,
    ).toContain("cash.card.createWallet");
    expect(
      host.querySelector("[data-bridge-cash-create]")?.textContent,
    ).toContain("cash.empty.foundOther:3");
  });

  it("hides the create line in portfolio focus", async () => {
    await renderRow(overview({ wallets: [], total: 0 }), {
      walletsOnly: true,
      hasPortemonnaieRow: false,
      rowValue: 0,
    });
    expect(host.querySelector("[data-bridge-cash-create]")).toBeNull();
  });
});
