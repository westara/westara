/**
 * @vitest-environment happy-dom
 */
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from "vitest";

import { LogbookTransactionFormSheet } from "@/components/captain/logbook/logbook-transaction-form-sheet";
import type { LogbookRow } from "@/lib/captain/reports/logbook-shared";
import enMessages from "@/messages/en.json";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const undoPush = vi.hoisted(() => vi.fn());

vi.mock("@/hooks/use-undo-stack", () => ({
  useUndoStack: () => ({ push: undoPush }),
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

const SOURCE_ROW: LogbookRow = {
  id: "tx-source",
  transactionDate: "2026-03-10",
  transactionType: "buy",
  symbol: "VWCE",
  name: "Vanguard FTSE All-World",
  quantity: 12,
  price: 110.5,
  amountEur: 1326,
  fee: 1.5,
  tax: 0.25,
  currency: "EUR",
  accountId: DEPOT.id,
  accountName: DEPOT.name,
  accountColor: null,
  exchange: null,
  notes: "Fixture monthly plan",
};

type FetchCall = { url: string; method: string; body: unknown };

let container: HTMLDivElement;
let root: Root;
let calls: FetchCall[];
let onOpenChange: Mock<(open: boolean) => void>;
let onCreated: Mock<(transaction: LogbookRow) => void>;

function writeCalls(): FetchCall[] {
  return calls.filter(
    (call) =>
      call.url.includes("/api/logbook/transactions") && call.method !== "GET",
  );
}

function render(open = true) {
  act(() => {
    root.render(
      <NextIntlClientProvider
        locale="en"
        messages={enMessages}
        timeZone="Europe/Berlin"
      >
        <LogbookTransactionFormSheet
          open={open}
          mode="edit"
          transaction={SOURCE_ROW}
          accounts={[DEPOT]}
          knownInstruments={[]}
          onOpenChange={onOpenChange}
          onUpdated={vi.fn()}
          onCreated={onCreated}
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

function buttonByText(text: string): HTMLButtonElement {
  const match = Array.from(
    sheet().querySelectorAll<HTMLButtonElement>("button"),
  ).find((button) => button.textContent?.trim() === text);
  if (!match) throw new Error(`button "${text}" not found`);
  return match;
}

function fieldValue(idSuffix: string): string | null {
  return (
    sheet().querySelector<HTMLInputElement | HTMLTextAreaElement>(
      `[id$="-${idSuffix}"]`,
    )?.value ?? null
  );
}

function hasInputWithValue(value: string): boolean {
  return Array.from(sheet().querySelectorAll("input")).some(
    (input) => input.value === value,
  );
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

beforeEach(() => {
  calls = [];
  undoPush.mockReset();
  onOpenChange = vi.fn<(open: boolean) => void>();
  onCreated = vi.fn<(transaction: LogbookRow) => void>();
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      calls.push({
        url,
        method,
        body: init?.body ? JSON.parse(String(init.body)) : null,
      });
      if (url.includes("/api/logbook/transactions") && method === "POST") {
        return new Response(
          JSON.stringify({ transaction: { ...SOURCE_ROW, id: "tx-new" } }),
          { status: 201, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ events: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
  );
  vi.stubGlobal("fetch", fetchMock);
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

describe("LogbookTransactionFormSheet Copy", () => {
  it("opens a prefilled create form and sends no write request", async () => {
    render();
    await flush();
    expect(buttonByText("Save changes")).toBeTruthy();

    act(() => buttonByText("Copy").click());
    await flush();

    expect(writeCalls()).toEqual([]);
    expect(onCreated).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(undoPush).not.toHaveBeenCalled();

    // Create mode: create submit label, no Copy/Delete footer.
    expect(buttonByText("Log a trade")).toBeTruthy();
    expect(sheet().textContent).toContain("Log new transaction");
    expect(
      Array.from(sheet().querySelectorAll("button")).some(
        (button) => button.textContent?.trim() === "Copy",
      ),
    ).toBe(false);

    // Values copied from the source row (date kept).
    expect(hasInputWithValue("VWCE")).toBe(true);
    expect(fieldValue("date")).toContain("2026");
    expect(fieldValue("quantity")).toBe("12");
    expect(fieldValue("notes")).toBe("Fixture monthly plan");
  });

  it("Cancel after Copy sends no write request", async () => {
    render();
    await flush();
    act(() => buttonByText("Copy").click());
    await flush();

    act(() => buttonByText("Cancel").click());
    await flush();

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(writeCalls()).toEqual([]);
    expect(onCreated).not.toHaveBeenCalled();
  });

  it("Save after Copy runs one normal create POST without skipping the duplicate check", async () => {
    render();
    await flush();
    act(() => buttonByText("Copy").click());
    await flush();

    act(() => buttonByText("Log a trade").click());
    await flush();
    await flush();

    const writes = writeCalls();
    expect(writes).toHaveLength(1);
    expect(writes[0]?.method).toBe("POST");
    expect(writes[0]?.url).not.toContain("tx-source");
    const body = writes[0]?.body as Record<string, unknown>;
    expect(body.confirmDuplicate).toBeUndefined();
    expect(body.symbol).toBe("VWCE");
    expect(body.accountId).toBe(DEPOT.id);
    expect(body.transactionDate).toBe("2026-03-10");
    expect(body).not.toHaveProperty("id");
    expect(onCreated).toHaveBeenCalledTimes(1);
    expect(undoPush).toHaveBeenCalledTimes(1);
  });

  it("closing and reopening after Copy shows the edit form again", async () => {
    render();
    await flush();
    act(() => buttonByText("Copy").click());
    await flush();

    render(false);
    await flush();
    render(true);
    await flush();

    expect(buttonByText("Save changes")).toBeTruthy();
    expect(writeCalls()).toEqual([]);
  });
});
