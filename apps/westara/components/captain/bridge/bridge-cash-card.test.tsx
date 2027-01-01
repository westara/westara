/**
 * @vitest-environment happy-dom
 *
 * Bargeld card with the exact prod response from the QA re-test (synthetic
 * "QA Portemonnaie", 50 €, no ATM slip, no setup offer).
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  BridgeCashCard,
  bridgeCashCardVariant,
  bridgeCashCardVisible,
  formatCashDayMonth,
} from "@/components/captain/bridge/bridge-cash-card";
import { writeBridgeCashCardHidden } from "@/lib/captain/bridge/bridge-cash-card-hidden-shared";
import { writeBridgeWealthAmountsHidden } from "@/lib/captain/bridge/bridge-wealth-privacy-shared";
import type { CashOverviewClient } from "@/lib/captain/budget/budget-cash-wallet-client-shared";
import type { CashOpenWithdrawal } from "@/lib/captain/budget/budget-cash-wallet-shared";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/hooks/use-budget-copy", () => ({
  useBudgetCopy: () => ({ categoryLabel: (category: string) => category }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("next-intl", () => ({
  useTranslations:
    (ns: string) => (key: string, values?: Record<string, unknown>) =>
      values?.name ? `${ns}.${key}:${String(values.name)}` : `${ns}.${key}`,
}));
vi.mock("@/components/captain/cash/legacy/cash-legacy-copy", () => ({
  CashLegacyCopy: ({ children }: { children: unknown }) => children,
}));
vi.mock("@/hooks/use-base-currency", () => ({ useBaseCurrency: () => "EUR" }));
vi.mock("@/hooks/use-format-base-money", async () => {
  // The app's real money formatter (de-DE, EUR): "50,00 €", "−35,00 €".
  const { formatMoney } = await vi.importActual<
    typeof import("@/lib/captain/core/formatters")
  >("@/lib/captain/core/formatters");
  return {
    useFormatBaseMoney: () => ({
      money: (v: number) => formatMoney(v, "EUR", true, "de-DE"),
      signed: (v: number) => formatMoney(v, "EUR", true, "de-DE"),
      formatLocale: "de-DE",
    }),
  };
});
vi.mock("@/components/captain/accounts/account-form-sheet", () => ({
  AccountFormSheet: () => null,
}));
vi.mock("@/components/captain/cash/cash-split-sheet", () => ({
  CashSplitSheet: () => null,
}));
vi.mock("@/components/captain/cash/cash-spend-sheet", () => ({
  CashSpendSheet: () => null,
}));
vi.mock("@/components/captain/cash/cash-expense-sheet", () => ({
  CashExpenseSheet: () => null,
}));
vi.mock("@/components/captain/illustration", () => ({
  Illustration: () => null,
}));

const QA_OVERVIEW: CashOverviewClient = {
  wallets: [
    {
      id: "00000000-0000-4000-8000-000000000001",
      userId: "u1",
      name: "QA Portemonnaie",
      ownerLabel: null,
      balance: 50,
    },
  ],
  total: 50,
  open: [],
  openTotal: 0,
  setup: [],
  recentAtm: false,
  promotable: [],
  suggestions: [],
};

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(JSON.stringify({ ok: true, overview: QA_OVERVIEW }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    ),
  );
});

afterEach(() => {
  act(() => {
    writeBridgeWealthAmountsHidden(false);
    writeBridgeCashCardHidden(false);
    root.unmount();
  });
  host.remove();
  vi.unstubAllGlobals();
});

function stubOverview(overview: CashOverviewClient) {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(JSON.stringify({ ok: true, overview }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    ),
  );
}

async function renderCard(
  walletsOnly: boolean,
  extra: {
    comingEnabled?: boolean;
    fullRow?: boolean;
    actorUserId?: string;
  } = {},
) {
  await act(async () => {
    root.render(
      createElement(BridgeCashCard, { person: null, walletsOnly, ...extra }),
    );
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

const card = () => host.querySelector("[data-bridge-cash-state]");
const slip = (date: string, amount = 100) =>
  ({ budgetTransactionId: `t-${date}`, date, amount }) as CashOpenWithdrawal;

describe("BridgeCashCard v3: manual wallet, nothing open", () => {
  for (const walletsOnly of [false, true]) {
    it(`navy face with the balance, nothing open (walletsOnly=${walletsOnly})`, async () => {
      await renderCard(walletsOnly);
      expect(card()?.getAttribute("data-bridge-cash-state")).toBe("nothing");
      expect(card()?.textContent).toContain("cash.walletLabel");
      expect(
        host
          .querySelector("#bridge-cash-heading")
          ?.classList.contains("bridge-account-card__title"),
      ).toBe(true);
      expect(host.querySelector(".bridge-cash-wallet__label")).toBeNull();
      // Face uses the Konten rows' FormattedAmount chrome: "50,00 €" (U+00A0).
      expect(host.querySelector(".bridge-cash-wallet__amt")?.textContent).toBe(
        "50,00\u00a0€",
      );
      expect(host.querySelector(".bridge-cash-wallet__snap")).not.toBeNull();
      expect(host.querySelector("[data-bridge-cash-view-all]")).not.toBeNull();
      expect(card()?.classList.contains("cursor-pointer")).toBe(false);
      expect(card()?.textContent).not.toContain("cash.card.nothingOpen");
      expect(card()?.textContent).not.toContain("cash.actions.split");
      expect(
        host.querySelector('[data-bridge-cash-face="balance"]'),
      ).not.toBeNull();
      expect(card()?.textContent?.match(/50,00\u00a0€/g)).toHaveLength(1);
    });
  }

  it("hides the Portemonnaie amount when values are hidden", async () => {
    writeBridgeWealthAmountsHidden(true);
    await renderCard(false, { comingEnabled: true, actorUserId: "u1" });
    const amt = host.querySelector(".bridge-cash-wallet__amt");
    const mask = amt?.querySelector(".bridge-wealth-hero__mask");
    expect(mask?.textContent).toBe("••••");
    expect(mask?.getAttribute("aria-hidden")).toBe("true");
    expect(amt?.querySelector(".captain-amount")).toBeNull();
    // Eye on: screen readers hear “Amount hidden”, never the value.
    expect(amt?.querySelector(".sr-only")?.textContent).toBe("Amount hidden");
    expect(amt?.textContent).not.toContain("50,00");
    expect(
      amt
        ?.closest(".bridge-cash-wallet")
        ?.classList.contains("bridge-cash-wallet--masked"),
    ).toBe(true);
  });
  it("visibility: wallets always show; empty CTA never in portfolio focus", () => {
    expect(bridgeCashCardVisible(QA_OVERVIEW)).toBe(true);
    expect(bridgeCashCardVisible(QA_OVERVIEW, true)).toBe(true);
    const empty = { ...QA_OVERVIEW, wallets: [], total: 0 };
    // Household / All focus: the empty CTA always renders.
    expect(bridgeCashCardVisible(empty)).toBe(true);
    expect(bridgeCashCardVisible(empty, true)).toBe(false);
    expect(bridgeCashCardVisible({ ...empty, recentAtm: true })).toBe(true);
    expect(bridgeCashCardVisible({ ...empty, recentAtm: true }, true)).toBe(
      false,
    );
    expect(bridgeCashCardVisible(null)).toBe(false);
  });
});

describe("BridgeCashCard v3: states", () => {
  it("error: loadFailed + retry", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 500 })),
    );
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await renderCard(false);
    expect(card()?.getAttribute("data-bridge-cash-state")).toBe("error");
    expect(card()?.textContent).toContain("cash.errors.loadFailed");
    expect(card()?.textContent).toContain("cash.actions.retry");
  });

  it("empty: dashed face + create CTA", async () => {
    stubOverview({ ...QA_OVERVIEW, wallets: [], total: 0 });
    await renderCard(false);
    expect(card()?.getAttribute("data-bridge-cash-state")).toBe("empty");
    expect(card()?.textContent).toContain("cash.card.emptyText");
    expect(card()?.textContent).toContain("cash.card.createWallet");
    expect(
      host.querySelector('[data-bridge-cash-face="empty"]'),
    ).not.toBeNull();
    expect(host.querySelector(".bridge-cash-wallet__snap")).toBeNull();
  });

  it("portfolio focus without a wallet: hidden marker", async () => {
    stubOverview({ ...QA_OVERVIEW, wallets: [], total: 0 });
    await renderCard(true);
    expect(card()?.getAttribute("data-bridge-cash-state")).toBe("hidden");
  });

  it("open1, flag off: no COMING claims (no hint, no Aufteilen)", async () => {
    stubOverview({
      ...QA_OVERVIEW,
      open: [slip("2026-10-14", 240)],
      openTotal: 240,
    });
    await renderCard(false);
    expect(card()?.getAttribute("data-bridge-cash-state")).toBe("open1");
    expect(card()?.textContent).toContain("cash.card.openOne");
    expect(card()?.textContent).not.toContain("cash.card.openHint");
    expect(card()?.textContent).not.toContain("cash.actions.split");
  });

  it("open1, flag on: face, Alle and Ausgabe, no open sentence", async () => {
    stubOverview({
      ...QA_OVERVIEW,
      open: [slip("2026-10-14", 240)],
      openTotal: 240,
    });
    await renderCard(false, { comingEnabled: true });
    expect(host.querySelector("[data-bridge-cash-assign]")).toBeNull();
    expect(host.querySelector("[data-bridge-cash-view-all]")).not.toBeNull();
    expect(
      host.querySelector("[data-bridge-cash-spend]")?.textContent,
    ).toContain("cash.card.addExpense");
    expect(card()?.textContent).not.toContain("cash.card.openOne");
    expect(card()?.textContent).not.toContain("cash.card.noteOpen");
    expect(card()?.textContent).not.toContain("cash.card.assign");
    expect(card()?.textContent).not.toContain("cash.actions.split");
    expect(host.querySelector(".captain-gold-cta")).toBeNull();
  });

  it("openN, flag on: Alle stays, no open count", async () => {
    stubOverview({
      ...QA_OVERVIEW,
      open: [slip("2026-10-14"), slip("2026-10-15")],
      openTotal: 200,
    });
    await renderCard(false, { comingEnabled: true });
    expect(card()?.getAttribute("data-bridge-cash-state")).toBe("openN");
    expect(host.querySelector("[data-bridge-cash-assign]")).toBeNull();
    expect(host.querySelector("[data-bridge-cash-view-all]")).not.toBeNull();
    expect(host.querySelector(".bridge-cash-wallet__amt")?.textContent).toBe(
      "50,00\u00a0€",
    );
    expect(
      host.querySelector("[data-bridge-cash-spend]")?.textContent,
    ).toContain("cash.card.addExpense");
    expect(card()?.textContent).not.toContain("cash.card.openMany");
    expect(card()?.textContent).not.toContain("cash.actions.split");
    expect(card()?.textContent).not.toContain("cash.actions.view");
  });

  it("flag on: a Bargeld ausgegeben rest adds no assign control", async () => {
    stubOverview({
      ...QA_OVERVIEW,
      open: [{ ...slip("2026-10-14"), autoRest: true }, slip("2026-10-15")],
      openTotal: 200,
    });
    await renderCard(false, { comingEnabled: true });
    expect(host.querySelector("[data-bridge-cash-assign]")).toBeNull();
    expect(card()?.textContent).not.toContain("cash.card.assign");
    expect(host.querySelector("[data-bridge-cash-spend]")).not.toBeNull();
  });

  it("flag on, stand above zero: the wallet, one button and Alle", async () => {
    await renderCard(false, { comingEnabled: true, actorUserId: "u1" });
    expect(card()?.getAttribute("data-bridge-cash-state")).toBe("nothing");
    expect(host.querySelector(".bridge-cash-card")).not.toBeNull();
    expect(host.querySelector("[data-bridge-cash-view-all]")).not.toBeNull();
    const spend = host.querySelectorAll("[data-bridge-cash-spend]");
    expect(spend).toHaveLength(1);
    expect(spend[0]?.tagName).toBe("BUTTON");
    expect(spend[0]?.textContent).toContain("cash.card.addExpense");
    // The leather shows the balance; it is no second button.
    expect(host.querySelector("[data-bridge-cash-face]")?.tagName).toBe("DIV");
    expect(host.querySelector(".bridge-cash-wallet__amt")?.textContent).toBe(
      "50,00\u00a0€",
    );
    expect(host.querySelector(".captain-button-gold")).toBeNull();
    expect(host.querySelector("[data-bridge-cash-recent]")).toBeNull();
  });

  it("flag on: the last cash expenses open their booking", async () => {
    stubOverview({
      ...QA_OVERVIEW,
      recentSpends: [
        {
          id: "s1",
          date: "2026-12-20",
          amount: 7.5,
          category: "Groceries",
          note: "Bakery",
        },
      ],
    });
    await renderCard(false, { comingEnabled: true, actorUserId: "u1" });
    const link = host.querySelector<HTMLAnchorElement>(
      "[data-bridge-cash-recent] a",
    );
    expect(link?.getAttribute("href")).toBe(
      "/budget/spend?year=2026&month=12&tx=s1",
    );
    expect(link?.textContent).toContain("Bakery");
    expect(link?.textContent).toContain("7,50");
  });

  it("flag on, 0 € wallet with recent spends: shows 1-click quick-add button", async () => {
    const base = QA_OVERVIEW
      .wallets[0] as CashOverviewClient["wallets"][number];
    stubOverview({
      ...QA_OVERVIEW,
      wallets: [{ ...base, balance: 0 }],
      total: 0,
      recentSpends: [
        {
          id: "s1",
          date: "2026-12-20",
          amount: 12,
          category: "Other",
          note: "Barber",
        },
      ],
    });
    await renderCard(false, { comingEnabled: true, actorUserId: "u1" });
    const quickAdd = host.querySelector("[data-bridge-cash-quick-add]");
    expect(quickAdd?.tagName).toBe("BUTTON");
    expect(quickAdd?.textContent).toContain("cash.card.addExpense");
  });

  it("flag on, no wallet: one slim line with Create wallet", async () => {
    stubOverview({ ...QA_OVERVIEW, wallets: [], total: 0 });
    await renderCard(false, { comingEnabled: true });
    expect(card()?.getAttribute("data-bridge-cash-layout")).toBe("line");
    expect(host.querySelector(".bridge-cash-card")).toBeNull();
    expect(host.querySelector("[data-bridge-cash-face]")).toBeNull();
    expect(card()?.textContent).toContain("cash.card.emptyText");
    expect(
      host.querySelector("[data-bridge-cash-create-wallet]")?.textContent,
    ).toBe("cash.card.createWallet");
  });

  it("hidden on this device: no card and no request", async () => {
    writeBridgeCashCardHidden(true);
    await renderCard(false, { comingEnabled: true, actorUserId: "u1" });
    expect(card()?.getAttribute("data-bridge-cash-state")).toBe("hidden");
    expect(fetch).not.toHaveBeenCalled();
    await act(async () => {
      writeBridgeCashCardHidden(false);
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(host.querySelector(".bridge-cash-card")).not.toBeNull();
  });

  it("flag on, empty tin: one slim line with Alle, no Ausgabe", async () => {
    const base = QA_OVERVIEW
      .wallets[0] as CashOverviewClient["wallets"][number];
    stubOverview({
      ...QA_OVERVIEW,
      wallets: [{ ...base, balance: 0 }],
      total: 0,
    });
    await renderCard(false, { comingEnabled: true, actorUserId: "u1" });
    expect(card()?.getAttribute("data-bridge-cash-layout")).toBe("line");
    expect(card()?.textContent).toContain("0,00");
    expect(host.querySelector("[data-bridge-cash-spend]")).toBeNull();
    expect(host.querySelector("[data-bridge-cash-view-all]")).not.toBeNull();
  });

  it("flag on: Ausgabe follows the signed-in face", async () => {
    const base = QA_OVERVIEW
      .wallets[0] as CashOverviewClient["wallets"][number];
    stubOverview({
      ...QA_OVERVIEW,
      wallets: [
        {
          ...base,
          id: "w-jonas",
          userId: "u-jonas",
          ownerLabel: "Jonas",
          balance: 240,
        },
        {
          ...base,
          id: "w-lea",
          userId: "u-lea",
          ownerLabel: "Lea",
          balance: 0,
        },
      ],
      total: 240,
    });
    await renderCard(false, { comingEnabled: true, actorUserId: "u-lea" });
    expect(host.querySelector("[data-bridge-cash-spend]")).toBeNull();
    await renderCard(false, { comingEnabled: true, actorUserId: "u-jonas" });
    const spend = host.querySelector("[data-bridge-cash-spend]");
    expect(spend?.tagName).toBe("BUTTON");
    expect(host.querySelectorAll("[data-bridge-cash-spend]")).toHaveLength(1);
    expect(host.querySelector(".captain-button-gold")).toBeNull();
  });

  it("negative: red face + hint, no link in the hint", async () => {
    stubOverview({
      ...QA_OVERVIEW,
      wallets: [
        {
          ...(QA_OVERVIEW.wallets[0] as CashOverviewClient["wallets"][number]),
          balance: -35,
        },
      ],
      total: -35,
    });
    await renderCard(false);
    expect(card()?.getAttribute("data-bridge-cash-state")).toBe("negative");
    expect(card()?.textContent).toContain("cash.card.negativeHint");
    expect(host.querySelector(".bridge-cash-wallet--negative")).not.toBeNull();
    // Same chrome as the Konten rows: sign span "−", U+00A0 before € ("−35,00 €").
    const amt = host.querySelector(".bridge-cash-wallet__amt");
    expect(amt?.textContent).toBe("\u221235,00\u00a0€");
    expect(amt?.querySelector(".captain-amount-sign")?.textContent).toBe(
      "\u2212",
    );
    expect(amt?.textContent).not.toMatch(/^[-\u2212]\s/);
  });

  it("partner: two members get 'Portemonnaie · {name}' faces", async () => {
    const base = QA_OVERVIEW
      .wallets[0] as CashOverviewClient["wallets"][number];
    stubOverview({
      ...QA_OVERVIEW,
      wallets: [
        {
          ...base,
          id: "w-jonas",
          userId: "u-jonas",
          ownerLabel: "Jonas",
          balance: 240,
        },
        {
          ...base,
          id: "w-lea",
          userId: "u-lea",
          ownerLabel: "Lea",
          balance: 80,
        },
      ],
      total: 320,
    });
    await renderCard(false);
    const labels = [...host.querySelectorAll(".bridge-cash-wallet__label")].map(
      (el) => el.textContent,
    );
    expect(labels).toEqual([
      "cash.card.ownerWallet:Jonas",
      "cash.card.ownerWallet:Lea",
    ]);
  });

  it("two wallets on one login collapse to one card", async () => {
    const base = QA_OVERVIEW
      .wallets[0] as CashOverviewClient["wallets"][number];
    stubOverview({
      ...QA_OVERVIEW,
      wallets: [
        { ...base, id: "w-a", ownerLabel: "Alex", balance: 240 },
        { ...base, id: "w-b", ownerLabel: "Sam", balance: 80 },
      ],
      total: 320,
    });
    await renderCard(false);
    expect(host.querySelectorAll(".bridge-cash-wallet")).toHaveLength(1);
    expect(host.querySelector(".bridge-cash-wallet__amt")?.textContent).toBe(
      "320,00\u00a0€",
    );
    // One login: no second face label. The heading still names the wallet.
    expect(host.querySelector(".bridge-cash-wallet__label")).toBeNull();
    expect(host.querySelector("#bridge-cash-heading")?.textContent).toBe(
      "cash.walletLabel",
    );
  });

  it("single wallet omits the face label even with an owner", async () => {
    const base = QA_OVERVIEW
      .wallets[0] as CashOverviewClient["wallets"][number];
    stubOverview({
      ...QA_OVERVIEW,
      wallets: [{ ...base, ownerLabel: "Jonas" }],
    });
    await renderCard(false);
    expect(host.querySelector(".bridge-cash-wallet__label")).toBeNull();
    expect(host.querySelector("#bridge-cash-heading")?.textContent).toBe(
      "cash.walletLabel",
    );
  });

  it("long12: wallet sits under the chart, not a full-width band", async () => {
    await renderCard(false, { fullRow: true });
    expect(card()?.classList.contains("bridge-cash-card--fullrow")).toBe(true);
  });

  it("variant order and day-month format", () => {
    expect(bridgeCashCardVariant(QA_OVERVIEW)).toBe("wallets");
    const none = { ...QA_OVERVIEW, wallets: [], total: 0 };
    expect(bridgeCashCardVariant(none)).toBe("empty");
    expect(
      bridgeCashCardVariant({
        ...none,
        setup: [{ bankAccountId: "b", ownerLabel: null, count: 1 }],
      }),
    ).toBe("offer");
    expect(formatCashDayMonth("2026-10-12", "de-DE")).toBe("12.10.");
  });
});
