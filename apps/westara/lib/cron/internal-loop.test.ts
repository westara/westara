import { describe, expect, it, vi } from "vitest";

import { liveConnectCatalogEntry } from "@/lib/captain/live-connect/live-connect-catalog-shared";
import { PRICE_CACHE_HEALTH_STALE_MINUTES } from "@/lib/captain/pricing/price-refresh-schedule-shared";
import { isPriceCacheFreshForRefresh } from "@/lib/captain/pricing/price-ttl-shared";
import {
  createInternalCronLoop,
  currentTurn,
  INTERNAL_CRON_JOBS,
  type InternalCronSettings,
  isAppReady,
  isInternalCronEnabled,
  readInternalCronSettings,
} from "@/lib/cron/internal-loop";
import { CRON_PATHS } from "@/lib/cron-auth";

const ENV = {
  INTERNAL_CRON_ENABLED: "true",
  DEPLOYMENT_MODE: "sovereign",
  CRON_SECRET: "test-cron-secret",
};

const PRICES = "/api/prices/refresh?shard=0&shards=1";

/** Jobs a self-hosted install never needs. A new cron path must join a list. */
const HOSTED_ONLY = [
  "/api/bank-ais/cron-sync",
  "/api/bank-ais/cron-disconnect",
  "/api/billing/btcpay/renewal-cron",
  "/api/billing/btcpay/lifecycle-cron",
  "/api/billing/signup-trial/expire-cron",
  "/api/referral/settle-cron",
  "/api/ops/support/waiting-close-cron",
  "/api/ops/support/purge-cron",
  "/api/auth/signup-attribution-purge-cron",
  "/api/analytics/posthog-deletion-retry-cron",
  "/api/demo/showcase-replay-cron",
  "/api/watchlist/pulse-cron",
];

const pathname = (path: string) => path.split("?")[0] ?? "";

function settings(env: Record<string, string> = {}): InternalCronSettings {
  const result = readInternalCronSettings({ ...ENV, ...env });
  if (!("jobs" in result)) throw new Error(JSON.stringify(result));
  return result;
}

const ok = () => Promise.resolve(new Response("{}", { status: 200 }));

function startLoop(
  startedAt: string,
  options: {
    env?: Record<string, string>;
    fetch?: (url: string, init?: RequestInit) => Promise<Response>;
  } = {},
) {
  const fetchMock = vi.fn(options.fetch ?? ok);
  const lines: string[] = [];
  const loop = createInternalCronLoop(
    settings(options.env),
    {
      fetch: fetchMock as unknown as typeof fetch,
      log: (line) => lines.push(line),
    },
    new Date(startedAt),
  );
  return {
    lines,
    fetchMock,
    /** Paths started by a tick at this time. */
    async at(time: string): Promise<string[]> {
      fetchMock.mockClear();
      await Promise.all(loop.tick(new Date(time)));
      return fetchMock.mock.calls.map(([url]) =>
        url.replace("http://127.0.0.1:3003", ""),
      );
    },
    tick: (time: string) => loop.tick(new Date(time)),
  };
}

describe("internal cron jobs", () => {
  it("calls only known cron paths, each one once", () => {
    const paths = INTERNAL_CRON_JOBS.map((job) => pathname(job.path));
    for (const path of paths) expect(CRON_PATHS).toContain(path);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it("covers every cron path, or names it as hosted-only", () => {
    const scheduled = INTERNAL_CRON_JOBS.map((job) => pathname(job.path));
    expect([...scheduled, ...HOSTED_ONLY].sort()).toEqual(
      [...CRON_PATHS].sort(),
    );
  });

  it("refreshes prices with a single shard", () => {
    expect(
      INTERNAL_CRON_JOBS.filter((job) => job.path.includes("prices")),
    ).toEqual([expect.objectContaining({ path: PRICES, runOnStart: true })]);
  });

  it("uses the same switches as the connections themselves", () => {
    expect(
      INTERNAL_CRON_JOBS.flatMap((job) => job.onlyWhen ?? []).sort(),
    ).toEqual(
      (["etoro", "wealthapi", "ibkr"] as const)
        .map((id) => liveConnectCatalogEntry(id).envEnabledKey)
        .sort(),
    );
  });
});

describe("readInternalCronSettings", () => {
  it.each(["true", "1", "yes", " TRUE "])("is on for %j", (value) => {
    expect(isInternalCronEnabled({ INTERNAL_CRON_ENABLED: value })).toBe(true);
  });

  it.each([undefined, "", "false", "0", "on?"])("is off for %j", (value) => {
    expect(
      readInternalCronSettings({ ...ENV, INTERNAL_CRON_ENABLED: value }),
    ).toEqual({ off: true });
  });

  it("refuses to run next to the hosted service", () => {
    expect(
      readInternalCronSettings({ ...ENV, DEPLOYMENT_MODE: undefined }),
    ).toEqual({ problem: expect.stringContaining("DEPLOYMENT_MODE") });
  });

  it("names a missing secret or a wrong time zone", () => {
    expect(readInternalCronSettings({ ...ENV, CRON_SECRET: "" })).toEqual({
      problem: expect.stringContaining("CRON_SECRET"),
    });
    expect(readInternalCronSettings({ ...ENV, TZ: "Mars/Olympus" })).toEqual({
      problem: expect.stringContaining("TZ"),
    });
  });

  it("calls the app on its own port, in Berlin time by default", () => {
    expect(settings()).toMatchObject({
      baseUrl: "http://127.0.0.1:3003",
      timeZone: "Europe/Berlin",
    });
    expect(settings({ PORT: "8080", TZ: "UTC" })).toMatchObject({
      baseUrl: "http://127.0.0.1:8080",
      timeZone: "UTC",
    });
  });

  it("calls another container when told to", () => {
    expect(
      settings({ INTERNAL_CRON_BASE_URL: "http://app:3003/", PORT: "8080" }),
    ).toMatchObject({ baseUrl: "http://app:3003" });
    for (const value of ["app:3003", "not an address"]) {
      expect(
        readInternalCronSettings({ ...ENV, INTERNAL_CRON_BASE_URL: value }),
      ).toEqual({ problem: expect.stringContaining("INTERNAL_CRON_BASE_URL") });
    }
  });

  it("leaves out connection syncs until their switch is on", () => {
    const off = settings();
    expect(off.skipped.map((job) => job.onlyWhen)).toEqual([
      "ETORO_CONNECT_ENABLED",
      "WEALTHAPI_ENABLED",
      "IBKR_CONNECT_ENABLED",
    ]);
    const on = settings({ IBKR_CONNECT_ENABLED: "true" });
    expect(on.jobs.map((job) => job.path)).toContain(
      "/api/ibkr-connect/sync-cron",
    );
    expect(on.skipped).toHaveLength(2);
  });
});

describe("currentTurn", () => {
  const daily = { dailyAt: "02:00" } as const;
  const turn = (time: string) =>
    currentTurn(daily, new Date(time), "Europe/Berlin");

  it("starts a daily job at its local time", () => {
    expect(turn("2026-12-22T00:59:00Z")).toBeNull();
    expect(turn("2026-12-22T01:00:00Z")).toBe("2026-12-22");
    expect(turn("2026-12-22T22:59:00Z")).toBe("2026-12-22");
    expect(turn("2026-12-22T23:00:00Z")).toBeNull();
  });

  it("keeps the daily job on the day summer time skips 02:00", () => {
    // 28 March 2027: 01:59 is followed by 03:00.
    expect(turn("2027-03-28T00:59:00Z")).toBeNull();
    expect(turn("2027-03-28T01:00:00Z")).toBe("2027-03-28");
  });

  it("has one turn on the day 02:00 comes twice", () => {
    // 31 October 2027: 02:00 to 02:59 happens twice.
    const turns = ["2027-10-31T00:00:00Z", "2027-10-31T01:00:00Z"].map(turn);
    expect(turns).toEqual(["2027-10-31", "2027-10-31"]);
  });
});

describe("internal cron loop", () => {
  it("fetches prices on start and nothing else", async () => {
    const loop = startLoop("2026-12-22T12:10:00Z");
    expect(await loop.at("2026-12-22T12:10:00Z")).toEqual([PRICES]);
    expect(await loop.at("2026-12-22T12:10:15Z")).toEqual([]);
  });

  it("sends the bearer and does not follow a redirect", async () => {
    const loop = startLoop("2026-12-22T12:10:00Z");
    await Promise.all(loop.tick("2026-12-22T12:10:00Z"));
    expect(loop.fetchMock.mock.calls[0]?.[1]).toMatchObject({
      headers: { authorization: "Bearer test-cron-secret" },
      redirect: "manual",
    });
  });

  it("keeps the half-hourly and hourly rhythm", async () => {
    const loop = startLoop("2026-12-22T12:10:00Z");
    await loop.at("2026-12-22T12:10:00Z");
    expect(await loop.at("2026-12-22T12:30:05Z")).toEqual([
      PRICES,
      "/api/btc-watch/sync-cron",
    ]);
    expect(await loop.at("2026-12-22T13:00:05Z")).toEqual([
      PRICES,
      "/api/alerts/check",
    ]);
  });

  it("never lets a price reach the health limit, whenever it starts", async () => {
    // The price job skips a price that is still fresh, so the schedule has to
    // come back before that same price counts as outdated.
    const noon = Date.parse("2026-12-22T12:00:00Z");
    for (let startMinute = 0; startMinute < 30; startMinute++) {
      let now = noon + startMinute * 60_000;
      let fetchedAt: Date | null = null;
      const loop = startLoop(new Date(now).toISOString(), {
        fetch: (url) => {
          if (
            url.includes("prices") &&
            !isPriceCacheFreshForRefresh(fetchedAt, now)
          ) {
            fetchedAt = new Date(now);
          }
          return ok();
        },
      });
      let oldest = 0;
      for (const end = now + 90 * 60_000; now <= end; now += 60_000) {
        const age = fetchedAt ? now - (fetchedAt as Date).getTime() : 0;
        oldest = Math.max(oldest, age / 60_000);
        await Promise.all(loop.tick(new Date(now).toISOString()));
      }
      expect(oldest, `started at minute ${startMinute}`).toBeLessThanOrEqual(
        PRICE_CACHE_HEALTH_STALE_MINUTES,
      );
    }
  });

  it("runs a daily job once a day, also when the tick is late", async () => {
    const loop = startLoop("2026-12-22T00:40:00Z");
    await loop.at("2026-12-22T00:40:00Z");
    expect(await loop.at("2026-12-22T01:20:00Z")).toContain(
      "/api/momentum/backfill",
    );
    expect(await loop.at("2026-12-22T01:40:00Z")).not.toContain(
      "/api/momentum/backfill",
    );
    expect(await loop.at("2026-12-23T01:00:00Z")).toContain(
      "/api/momentum/backfill",
    );
  });

  it("does not repeat today's daily jobs after a restart", async () => {
    const loop = startLoop("2026-12-22T12:10:00Z");
    const paths = await loop.at("2026-12-22T12:59:00Z");
    expect(paths).not.toContain("/api/momentum/backfill");
    expect(paths).not.toContain("/api/watchlist/pulse-cron");
  });

  it("does not start a job that is still running", async () => {
    let finish: (response: Response) => void = () => undefined;
    const loop = startLoop("2026-12-22T12:10:00Z", {
      fetch: (url) =>
        url.includes("prices")
          ? new Promise((resolve) => {
              finish = resolve;
            })
          : ok(),
    });
    const first = loop.tick("2026-12-22T12:10:00Z");
    expect(first).toHaveLength(1);

    const second = loop.tick("2026-12-22T12:30:00Z");
    expect(loop.lines).toContain(
      `${PRICES} is still running, so this turn is left out`,
    );
    await Promise.all(second);
    expect(
      loop.fetchMock.mock.calls.filter(([url]) => url.includes("prices")),
    ).toHaveLength(1);

    finish(new Response("{}"));
    await Promise.all(first);
    // Free again, so the next turn starts it (this call stays open, too).
    loop.fetchMock.mockClear();
    loop.tick("2026-12-22T13:00:00Z");
    expect(loop.fetchMock.mock.calls.map(([url]) => url)).toContain(
      `http://127.0.0.1:3003${PRICES}`,
    );
  });

  it.each([
    [
      "an error status",
      () => Promise.resolve(new Response("", { status: 500 })),
      "status 500",
    ],
    [
      "a redirect to the login",
      () => Promise.resolve(new Response("", { status: 307 })),
      "status 307",
    ],
    [
      "an app that is down",
      () =>
        Promise.reject(
          new TypeError("fetch failed", {
            cause: Object.assign(new Error("x"), { code: "ECONNREFUSED" }),
          }),
        ),
      "ECONNREFUSED",
    ],
    [
      "no answer in time",
      () => Promise.reject(new DOMException("x", "TimeoutError")),
      "no answer in time",
    ],
  ])("survives %s and tries again next time", async (_, fetch, reason) => {
    const loop = startLoop("2026-12-22T12:10:00Z", { fetch });
    await loop.at("2026-12-22T12:10:00Z");
    expect(loop.lines.at(-1)).toMatch(/FAILED/);
    expect(loop.lines.at(-1)).toContain(reason);
    expect(await loop.at("2026-12-22T12:30:00Z")).toContain(PRICES);
  });

  it("never logs the secret or a job's answer", async () => {
    const loop = startLoop("2026-12-22T12:10:00Z", {
      fetch: () => Promise.resolve(new Response('{"holdings":"private"}')),
    });
    await loop.at("2026-12-22T12:10:00Z");
    expect(loop.lines.join("\n")).not.toMatch(/test-cron-secret|private/);
  });
});

describe("isAppReady", () => {
  it.each([
    ["200", () => Promise.resolve(new Response("{}")), true],
    ["503", () => Promise.resolve(new Response("{}", { status: 503 })), false],
    ["no answer", () => Promise.reject(new TypeError("fetch failed")), false],
  ])("on %s", async (_, answer, expected) => {
    const fetchMock = vi.fn(answer);
    expect(
      await isAppReady(settings(), {
        fetch: fetchMock as unknown as typeof fetch,
      }),
    ).toBe(expected);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://127.0.0.1:3003/api/health/ready",
      expect.anything(),
    );
  });
});
