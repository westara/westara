/**
 * @vitest-environment happy-dom
 */
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LogbookTransactionFormSheet } from "@/components/captain/logbook/logbook-transaction-form-sheet";
import type { LogbookRow } from "@/lib/captain/reports/logbook-shared";
import enMessages from "@/messages/en.json";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/hooks/use-undo-stack", () => ({
  useUndoStack: () => ({ push: vi.fn() }),
}));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/lib/captain/toast/captain-toast", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

const DEPOT = {
  id: "acct-depot",
  name: "Fixture Depot",
  color: null,
  accountType: "bank_portfolio",
  nativeCurrency: "EUR",
};

/** Card case as first typed: broker Kurs 0,7501 x 10.000 = 7.501,00 (0,14 too high). */
const DRIFTED_SELL: LogbookRow = {
  id: "tx-sell",
  transactionDate: "2026-11-20",
  transactionType: "sell",
  symbol: "FIXT",
  name: "Fixture Penny AG",
  quantity: -10000,
  price: 0.7501,
  amountEur: 7501,
  amount: 7501,
  fee: 0,
  tax: 0,
  currency: "EUR",
  accountId: DEPOT.id,
  accountName: DEPOT.name,
  accountColor: null,
  exchange: null,
  notes: null,
};

type FetchCall = { url: string; method: string; body: unknown };

let container: HTMLDivElement;
let root: Root;
let calls: FetchCall[];

function render(transaction: LogbookRow) {
  act(() => {
    root.render(
      <NextIntlClientProvider
        locale="en"
        messages={enMessages}
        timeZone="Europe/Berlin"
      >
        <LogbookTransactionFormSheet
          open
          mode="edit"
          transaction={transaction}
          accounts={[DEPOT]}
          knownInstruments={[]}
          onOpenChange={vi.fn()}
          onUpdated={vi.fn()}
          onCreated={vi.fn()}
          onDeleted={vi.fn()}
          baseCurrency="EUR"
        />
      </NextIntlClientProvider>,
    );
  });
}

function sheet(): HTMLElement {
  const el = document.querySelector<HTMLElement>(
    '[data-testid="logbook-trade-sheet"]',
  );
  if (!el) throw new Error("sheet not open");
  return el;
}

function input(idSuffix: string): HTMLInputElement | null {
  return sheet().querySelector<HTMLInputElement>(`input[id$="-${idSuffix}"]`);
}

function value(idSuffix: string): string | null {
  return input(idSuffix)?.value ?? null;
}

/** Focus, type, blur: the same path a captain takes through the field. */
function type(idSuffix: string, text: string) {
  const el = input(idSuffix);
  if (!el) throw new Error(`input ${idSuffix} not found`);
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )?.set;
  act(() => {
    el.focus();
  });
  act(() => {
    setter?.call(el, text);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  act(() => {
    el.blur();
  });
}

function buttonByText(text: string): HTMLButtonElement {
  const match = Array.from(
    sheet().querySelectorAll<HTMLButtonElement>("button"),
  ).find((button) => button.textContent?.trim() === text);
  if (!match) throw new Error(`button "${text}" not found`);
  return match;
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function patchBodies(): Record<string, unknown>[] {
  return calls
    .filter(
      (call) =>
        call.url.includes("/api/logbook/transactions") &&
        call.method === "PATCH",
    )
    .map((call) => call.body as Record<string, unknown>);
}

beforeEach(() => {
  calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (request: RequestInfo | URL, init?: RequestInit) => {
      const url = String(request);
      const method = (init?.method ?? "GET").toUpperCase();
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      calls.push({ url, method, body });
      if (url.includes("/api/logbook/transactions") && method === "PATCH") {
        return new Response(
          JSON.stringify({ transaction: { ...DRIFTED_SELL, ...body } }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ events: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }),
  );
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("Depot sell form net proceeds (card 355332756)", () => {
  it("net 7.500,86 fills amount and a 6-decimal price, and saves with 0,00 drift", async () => {
    render(DRIFTED_SELL);
    await flush();
    // Before: shown net is amount - fee - tax of the drifted entry.
    expect(value("net-proceeds")).toBe("7501,00");

    type("net-proceeds", "7500,86");
    await flush();

    expect(value("amount")).toBe("7500,86");
    expect(value("price")).toBe("0,750086");
    expect(value("net-proceeds")).toBe("7500,86");
    expect(value("quantity")).toBe("10000");
    // Preview price row keeps the 6 decimals (was rounded to 0,75).
    expect(sheet().textContent).toMatch(/0[.,]750086/);

    act(() => buttonByText("Save changes").click());
    await flush();
    await flush();

    const bodies = patchBodies();
    expect(bodies).toHaveLength(1);
    const body = bodies[0] ?? {};
    expect(Number(body.price)).toBe(0.750086);
    expect(Math.abs(Number(body.amountEur))).toBe(7500.86);
    const fee = Number(body.fee ?? 0);
    const tax = Number(body.tax ?? 0);
    // Broker net 7.500,86 to the cent.
    expect(
      Math.round(Math.abs(Number(body.amountEur)) * 100) -
        Math.round(fee * 100) -
        Math.round(tax * 100),
    ).toBe(750086);
  });

  it("edit hydrates a stored 0,750086 price without rounding to 0,7501", async () => {
    render({
      ...DRIFTED_SELL,
      price: 0.750086,
      amountEur: 7500.86,
      amount: 7500.86,
    });
    await flush();
    expect(value("price")).toBe("0,750086");
    expect(value("net-proceeds")).toBe("7500,86");
  });

  it("fee or tax typed after the net keeps the net and recomputes amount and price", async () => {
    render(DRIFTED_SELL);
    await flush();
    type("net-proceeds", "7483,54");
    await flush();
    type("fee", "4,95");
    await flush();
    type("tax", "12,37");
    await flush();

    expect(value("net-proceeds")).toBe("7483,54");
    expect(value("amount")).toBe("7500,86");
    expect(value("price")).toBe("0,750086");
  });

  it("editing quantity after the net updates the shown net instead of hiding the change", async () => {
    render(DRIFTED_SELL);
    await flush();
    type("net-proceeds", "7500,86");
    await flush();
    type("quantity", "5000");
    await flush();

    // Price 0,750086 x 5.000 = 3.750,43; net follows amount - fee - tax.
    expect(value("amount")).toBe("3750,43");
    expect(value("net-proceeds")).toBe("3750,43");
  });

  it("a net of 0 with no fee or tax is rejected with a message and changes nothing", async () => {
    render(DRIFTED_SELL);
    await flush();
    type("net-proceeds", "0");
    await flush();

    expect(value("amount")).toBe("7501,00");
    expect(value("price")).toBe("0,7501");
    expect(sheet().querySelector('[role="alert"]')?.textContent).toBe(
      "Net proceeds plus fee and tax must be above 0",
    );
    expect(input("net-proceeds")?.getAttribute("aria-invalid")).toBe("true");
  });

  it("blank net leaves amount and price as they are", async () => {
    render(DRIFTED_SELL);
    await flush();
    type("net-proceeds", "");
    await flush();

    expect(value("amount")).toBe("7501,00");
    expect(value("price")).toBe("0,7501");
    expect(value("net-proceeds")).toBe("");
  });

  it("buys have no net proceeds field", async () => {
    render({
      ...DRIFTED_SELL,
      transactionType: "buy",
      quantity: 10000,
      amountEur: -7501,
      amount: -7501,
    });
    await flush();
    expect(input("net-proceeds")).toBeNull();
    expect(input("amount")).not.toBeNull();
  });
});
