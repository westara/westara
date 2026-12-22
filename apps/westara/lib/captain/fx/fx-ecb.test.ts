import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  fetchEcbReferenceRate,
  parseEcbCsv,
  resetEcbCacheForTests,
} from "@/lib/captain/fx/fx-ecb";

const HEADER =
  "KEY,FREQ,CURRENCY,CURRENCY_DENOM,EXR_TYPE,EXR_SUFFIX,TIME_PERIOD,OBS_VALUE,OBS_STATUS,OBS_CONF";
function csv(ccy: string, date: string, value: string) {
  return `${HEADER}\nEXR.D.${ccy}.EUR.SP00.A,D,${ccy},EUR,SP00,A,${date},${value},A,\n`;
}

function fetchFor(map: Record<string, string>) {
  return vi.fn(async (url: unknown) => {
    const ccy = /EXR\/D\.([A-Z]{3})\./.exec(String(url))?.[1] ?? "";
    const body = map[ccy];
    return body
      ? new Response(body, { status: 200 })
      : new Response("", { status: 404 });
  });
}

beforeEach(() => resetEcbCacheForTests());

describe("parseEcbCsv", () => {
  it("reads the last observation by header name", () => {
    expect(parseEcbCsv(csv("USD", "2026-12-17", "1.1750"))).toEqual({
      perEur: 1.175,
      date: "2026-12-17",
    });
  });

  it("rejects empty, malformed and non-positive payloads", () => {
    expect(parseEcbCsv("")).toBeNull();
    expect(parseEcbCsv(HEADER)).toBeNull();
    expect(parseEcbCsv("a,b\n1,2")).toBeNull();
    expect(parseEcbCsv(csv("USD", "2026-12-17", "0"))).toBeNull();
    expect(parseEcbCsv(csv("USD", "17.12.2026", "1.1"))).toBeNull();
  });
});

describe("fetchEcbReferenceRate", () => {
  it("inverts units-per-EUR to EUR per 1 CCY and requests the csvdata series", async () => {
    const fetchImpl = fetchFor({ USD: csv("USD", "2026-12-17", "1.25") });
    const out = await fetchEcbReferenceRate("USD", "EUR", {
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(out).toEqual({ rate: 0.8, asOfDate: "2026-12-17" });
    expect(String(fetchImpl.mock.calls[0]?.[0])).toBe(
      "https://data-api.ecb.europa.eu/service/data/EXR/D.USD.EUR.SP00.A?lastNObservations=1&format=csvdata",
    );
  });

  it("EUR → CCY is the observation itself", async () => {
    const out = await fetchEcbReferenceRate("EUR", "USD", {
      fetchImpl: fetchFor({
        USD: csv("USD", "2026-12-17", "1.25"),
      }) as unknown as typeof fetch,
    });
    expect(out?.rate).toBeCloseTo(1.25, 10);
  });

  it("triangulates through EUR and reports the older observation date", async () => {
    const out = await fetchEcbReferenceRate("USD", "CHF", {
      fetchImpl: fetchFor({
        USD: csv("USD", "2026-12-17", "1.25"),
        CHF: csv("CHF", "2026-12-16", "0.8"),
      }) as unknown as typeof fetch,
    });
    // 1 USD = 0.8 EUR; 1 CHF = 1.25 EUR → 0.64 CHF
    expect(out?.rate).toBeCloseTo(0.64, 10);
    expect(out?.asOfDate).toBe("2026-12-16");
  });

  it("does not support BTC or bad codes (no request)", async () => {
    const fetchImpl = vi.fn();
    const deps = { fetchImpl: fetchImpl as unknown as typeof fetch };
    expect(await fetchEcbReferenceRate("BTC", "EUR", deps)).toBeNull();
    expect(await fetchEcbReferenceRate("EUR", "BTC", deps)).toBeNull();
    expect(await fetchEcbReferenceRate("USD", "USD", deps)).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("caches per day and negative-caches an outage", async () => {
    const ok = fetchFor({ USD: csv("USD", "2026-12-17", "1.25") });
    const deps = { fetchImpl: ok as unknown as typeof fetch };
    await fetchEcbReferenceRate("USD", "EUR", deps);
    await fetchEcbReferenceRate("USD", "EUR", deps);
    expect(ok).toHaveBeenCalledTimes(1);

    resetEcbCacheForTests();
    const down = vi.fn(async () => {
      throw new Error("down");
    });
    const d2 = { fetchImpl: down as unknown as typeof fetch };
    expect(await fetchEcbReferenceRate("USD", "EUR", d2)).toBeNull();
    expect(await fetchEcbReferenceRate("USD", "EUR", d2)).toBeNull();
    expect(down).toHaveBeenCalledTimes(1);
  });
});
