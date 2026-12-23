/**
 * @vitest-environment happy-dom
 */
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { send } = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/reports",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/api/captain-fetch-shared", async (load) => ({
  ...(await load<typeof import("@/lib/api/captain-fetch-shared")>()),
  captainFetchJson: send,
}));

import { YearEndAumPanel } from "@/components/captain/reports/year-end-aum-panel";
import type { YearEndAumRow } from "@/lib/captain/reports/aum-report-shared";
import de from "@/messages/de.json";

const row = {
  year: 2025,
  asOfDate: "2025-12-31",
  totalAum: 5000,
  stocksEur: null,
  btcEur: null,
  cashEur: null,
  taxRefundEur: null,
  btcWeightPct: null,
  notes: null,
  yoyChange: null,
  yoyChangePct: null,
  isExactDec31: true,
} as YearEndAumRow;

let root: Root;
let host: HTMLDivElement;

function type(id: string, text: string) {
  const input = document.querySelector<HTMLInputElement>(`#${id}`);
  if (!input) throw new Error(`no field ${id}`);
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set?.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  send.mockResolvedValue({ ok: true });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("YearEndAumPanel", () => {
  it("saves typed thousands as money in the total and the breakdown", async () => {
    act(() =>
      root.render(
        <NextIntlClientProvider
          locale="de"
          timeZone="Europe/Berlin"
          messages={de}
        >
          <YearEndAumPanel
            rows={[row]}
            summary={{
              latestYear: 2025,
              latestAum: 5000,
              allTimeGrowthEur: null,
              allTimeGrowthPct: null,
              bestYear: null,
              bestYoyPct: null,
              worstYear: null,
              worstYoyPct: null,
              lastUpdatedAt: null,
            }}
            chartSeries={[]}
            liveSnapshot={{
              hasData: false,
              asOfDate: "2026-12-22",
              totalAum: 0,
              stocksEur: 0,
              btcEur: 0,
              cashEur: 0,
              btcWeightPct: 0,
              fxIncomplete: false,
              omittedCount: 0,
            }}
            snapshotYear={2026}
            captainName="Test"
          />
        </NextIntlClientProvider>,
      ),
    );
    const edit = de.reports.aum.editYearAria.replace("{year}", "2025");
    await act(async () =>
      host.querySelector<HTMLButtonElement>(`[aria-label="${edit}"]`)?.click(),
    );
    type("year-end-aum", "1.250.000");
    type("year-end-stocks", "1.246.000");
    type("year-end-cash", "4.000");
    await act(async () => {
      document
        .querySelector("#year-end-aum")
        ?.closest("form")
        ?.dispatchEvent(
          new Event("submit", { bubbles: true, cancelable: true }),
        );
    });
    expect(send).toHaveBeenCalledTimes(1);
    expect(JSON.parse(send.mock.lastCall?.[1].body)).toMatchObject({
      totalAum: 1_250_000,
      stocksEur: 1_246_000,
      btcEur: null,
      cashEur: 4000,
    });
  });
});
