/**
 * @vitest-environment happy-dom
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { accept } = vi.hoisted(() => ({ accept: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/budget",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/captain/budget/budget-rules-client-shared", () => ({
  acceptBudgetRuleSuggestionsClient: accept,
  suggestBudgetRulesClient: vi.fn(),
}));

import { BudgetRulesSuggestSheet } from "@/components/captain/budget/budget-rules-suggest-sheet";
import type { SuggestBudgetRulesClientResult } from "@/lib/captain/budget/budget-rules-client-shared";
import de from "@/messages/de.json";

const result: SuggestBudgetRulesClientResult = {
  suggestions: [
    {
      action: "create",
      payeeContains: "synth markt",
      amountMin: 12.5,
      amountMax: null,
      category: "Groceries",
      flow: "expense",
      rationale: "Three lines",
      matchPreviewCount: 3,
      confidence: "high",
      clusterId: "c1",
    },
  ],
  coverage: {} as SuggestBudgetRulesClientResult["coverage"],
  clusterCount: 1,
  sourceTransactionCount: 3,
  grokSuggestionsUsed: false,
  previewTransactions: [],
  rulesSnapshot: [],
  portemonnaieAccountId: null,
};

let root: Root;
let host: HTMLDivElement;

function field(end: "min" | "max"): HTMLInputElement {
  const input = document.querySelector<HTMLInputElement>(
    `input[id$="-${end}"]`,
  );
  if (!input) throw new Error(`no field ${end}`);
  return input;
}

/** One change per key, as in the browser. */
function typeKeys(end: "min" | "max", text: string) {
  act(() => field(end).focus());
  const put = (value: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set?.call(field(end), value);
      field(end).dispatchEvent(new Event("input", { bubbles: true }));
    });
  if (field(end).value) put("");
  for (const key of text) put(field(end).value + key);
}

const save = () =>
  act(async () => {
    const button = [...document.querySelectorAll("button")].filter(
      (b) => !b.disabled,
    );
    button.at(-1)?.click();
  });

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ categories: [] })),
  );
  accept.mockResolvedValue({ created: [], updated: [], applied: 0, rules: [] });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root.render(
      <NextIntlClientProvider
        locale="de"
        timeZone="Europe/Berlin"
        messages={de}
      >
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { enabled: false } } })
          }
        >
          <BudgetRulesSuggestSheet
            open
            source={{ kind: "history" }}
            onOpenChange={() => {}}
            initialResult={result}
          />
        </QueryClientProvider>
      </NextIntlClientProvider>,
    ),
  );
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("BudgetRulesSuggestSheet amounts", () => {
  it.each([
    ["3.214", 3214, "3214,00"],
    ["1.250.000", 1_250_000, "1250000,00"],
    ["12,5", 12.5, "12,50"],
    ["3214,80", 3214.8, "3214,80"],
    ["3.214,80", 3214.8, "3214,80"],
  ])(
    "keeps %s as typed and saves it as money",
    async (typed, amount, shown) => {
      typeKeys("max", typed);
      act(() => field("max").blur());
      expect(field("max").value).toBe(shown);
      await save();
      expect(accept).toHaveBeenCalledTimes(1);
      expect(accept.mock.calls[0]?.[0].suggestions[0]).toMatchObject({
        amountMin: 12.5,
        amountMax: amount,
      });
    },
  );

  it.each(["", "0"])("saves %j as any amount", async (typed) => {
    typeKeys("min", typed);
    act(() => field("min").blur());
    await save();
    expect(accept.mock.calls[0]?.[0].suggestions[0].amountMin).toBeNull();
  });
});
