import { afterEach, describe, expect, it, vi } from "vitest";
import { buildFunnelWeeks } from "@/lib/analytics/funnel-shared";
import {
  loadUmamiAttributionMetrics,
  loadUmamiFunnelWeeks,
} from "@/lib/analytics/umami-funnel-load";
import {
  applyUmamiMeasurement,
  berlinMidnightUtcMs,
  mergeUmamiMetricRows,
  parseUmamiFunnelConfig,
  readUmamiMeasurement,
  readUmamiMetricRows,
  UMAMI_FUNNEL_DISCONNECTED_NOTE,
  UMAMI_FUNNEL_EVENT_NAMES,
  UMAMI_FUNNEL_UNAVAILABLE_NOTE,
  umamiBucketDay,
  umamiEventRows,
} from "@/lib/analytics/umami-funnel-shared";
import { UMAMI_EVENTS } from "@/lib/captain/analytics/umami-event-client";

const NOW = new Date("2026-03-18T12:00:00.000Z");
const WEBSITE = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

function weeks() {
  return buildFunnelWeeks([], NOW);
}

function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

describe("umami funnel mapping", () => {
  it("lists every tracker event the app sends", () => {
    expect(UMAMI_FUNNEL_EVENT_NAMES).toEqual(
      expect.arrayContaining(Object.values(UMAMI_EVENTS)),
    );
  });

  it("reads Berlin midnights in CET and CEST", () => {
    expect(berlinMidnightUtcMs("2026-03-16")).toBe(
      Date.parse("2026-03-15T23:00:00.000Z"),
    );
    expect(berlinMidnightUtcMs("2026-06-15")).toBe(
      Date.parse("2026-06-14T22:00:00.000Z"),
    );
  });

  it("keeps a naive Umami day and converts a zoned instant", () => {
    expect(umamiBucketDay("2026-03-18 00:00:00")).toBe("2026-03-18");
    expect(umamiBucketDay("2026-03-17T23:00:00.000Z")).toBe("2026-03-18");
  });

  it("fills visits and counts one sign-up click once on the Berlin ISO week", () => {
    const filled = applyUmamiMeasurement(weeks(), {
      visitDays: [
        { day: "2026-03-18", count: 4 },
        { day: "2026-03-15", count: 7 },
        { day: "2025-01-01", count: 99 },
      ],
      events: [
        // Each signup CTA click fires both signup_click and marketing_cta_click;
        // signupClicks must count signup_click once (not sum both).
        { name: "signup_click", day: "2026-03-18", count: 2 },
        { name: "marketing_cta_click", day: "2026-03-18", count: 2 },
        { name: "marketing_cta_click", day: "2026-03-16", count: 1 },
        { name: "ais_holen_success", day: "2026-03-18", count: 5 },
      ],
    });
    const current = filled.find((week) => week.weekStart === "2026-03-16");
    const previous = filled.find((week) => week.weekStart === "2026-03-09");
    expect(current?.visits).toBe(4);
    expect(current?.signupClicks).toBe(2);
    expect(previous?.visits).toBe(7);
    expect(previous?.signupClicks).toBe(0);
    expect(filled.every((week) => week.visits != null)).toBe(true);

    // Other marketing CTA reporting stays intact in the event rows table.
    expect(
      umamiEventRows(
        [
          { name: "signup_click", day: "2026-03-18", count: 2 },
          { name: "marketing_cta_click", day: "2026-03-18", count: 2 },
          { name: "marketing_cta_click", day: "2026-03-16", count: 1 },
        ],
        true,
      ),
    ).toEqual(
      expect.arrayContaining([
        { name: "signup_click", count: 2 },
        { name: "marketing_cta_click", count: 3 },
      ]),
    );
  });

  it("drops denied event names and sums the rest", () => {
    const measurement = readUmamiMeasurement(
      {
        sessions: [{ x: "2026-03-18 00:00:00", y: "4" }],
        pageviews: [{ x: "2026-03-18 00:00:00", y: 9 }],
      },
      [
        { x: "signup_click", t: "2026-03-18 00:00:00", y: 2 },
        { x: "email", t: "2026-03-18 00:00:00", y: 8 },
        { x: "fleet_price_refresh", t: "2026-03-17T23:00:00.000Z", y: 1 },
      ],
    );
    expect(measurement?.visitDays).toEqual([{ day: "2026-03-18", count: 4 }]);
    expect(measurement?.events.map((event) => event.name)).toEqual([
      "signup_click",
      "fleet_price_refresh",
    ]);
    expect(umamiEventRows(measurement?.events ?? [], true)).toEqual(
      expect.arrayContaining([
        { name: "signup_click", count: 2 },
        { name: "ais_holen_start", count: 0 },
        { name: "fleet_price_refresh", count: 1 },
      ]),
    );
  });

  it("rejects a tokenless or non-https config", () => {
    expect(
      parseUmamiFunnelConfig({
        NEXT_PUBLIC_UMAMI_WEBSITE_ID: WEBSITE,
      }),
    ).toBeNull();
    expect(
      parseUmamiFunnelConfig({
        UMAMI_API_TOKEN: "umami_test",
        NEXT_PUBLIC_UMAMI_WEBSITE_ID: "not-a-uuid",
      }),
    ).toBeNull();
    expect(
      parseUmamiFunnelConfig({
        UMAMI_API_TOKEN: "umami_test",
        NEXT_PUBLIC_UMAMI_WEBSITE_ID: WEBSITE,
        NEXT_PUBLIC_UMAMI_HOST: "http://stats.westara.io",
      }),
    ).toBeNull();
    expect(
      parseUmamiFunnelConfig({
        UMAMI_API_KEY: "umami_test",
        UMAMI_WEBSITE_IDS: `${WEBSITE},${OTHER}`,
      }),
    ).toEqual({
      host: "https://stats.westara.io",
      websiteIds: [WEBSITE, OTHER],
      token: "umami_test",
    });
  });
});

describe("umami funnel loader", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("leaves the weeks blank when the token is unset", async () => {
    const loaded = await loadUmamiFunnelWeeks({
      weeks: weeks(),
      config: null,
      fetchImpl: async () => {
        throw new Error("should not fetch");
      },
    });
    expect(loaded.connected).toBe(false);
    expect(loaded.note).toBe(UMAMI_FUNNEL_DISCONNECTED_NOTE);
    expect(loaded.weeks.every((week) => week.visits === null)).toBe(true);
    expect(loaded.events.every((event) => event.count === null)).toBe(true);
    expect(loaded.events.map((event) => event.name)).toEqual([
      ...UMAMI_FUNNEL_EVENT_NAMES,
    ]);
  });

  it("sums both websites and keeps the token out of the url", async () => {
    const urls: string[] = [];
    const loaded = await loadUmamiFunnelWeeks({
      weeks: weeks(),
      now: NOW,
      config: {
        host: "https://stats.westara.io",
        websiteIds: [WEBSITE, OTHER],
        token: "umami_test",
      },
      fetchImpl: async (url, init) => {
        urls.push(url);
        expect(url).not.toContain("umami_test");
        expect(init.headers.Authorization).toBe("Bearer umami_test");
        expect(url).toContain("timezone=Europe%2FBerlin");
        expect(url).toContain(
          `startAt=${Date.parse("2025-12-28T23:00:00.000Z")}`,
        );
        if (url.includes("/pageviews")) {
          const count = url.includes(OTHER) ? 1 : 3;
          return jsonResponse({
            sessions: [{ x: "2026-03-18 00:00:00", y: count }],
            pageviews: [{ x: "2026-03-18 00:00:00", y: 100 }],
          });
        }
        return jsonResponse([
          { x: "signup_click", t: "2026-03-18 00:00:00", y: 2 },
          { x: "import_complete", t: "2026-03-18 00:00:00", y: 1 },
        ]);
      },
    });
    expect(urls).toHaveLength(4);
    expect(loaded.connected).toBe(true);
    expect(loaded.note).toBeNull();
    const current = loaded.weeks.find(
      (week) => week.weekStart === "2026-03-16",
    );
    expect(current?.visits).toBe(4);
    expect(current?.signupClicks).toBe(4);
    expect(loaded.events).toEqual(
      expect.arrayContaining([
        { name: "signup_click", count: 4 },
        { name: "import_complete", count: 2 },
        { name: "marketing_cta_click", count: 0 },
      ]),
    );
  });

  it("keeps product weeks blank when Umami answers with an error", async () => {
    const loaded = await loadUmamiFunnelWeeks({
      weeks: weeks(),
      config: {
        host: "https://stats.westara.io",
        websiteIds: [WEBSITE],
        token: "umami_test",
      },
      fetchImpl: async () => jsonResponse({ error: "no" }, 401),
    });
    expect(loaded.connected).toBe(false);
    expect(loaded.note).toBe(UMAMI_FUNNEL_UNAVAILABLE_NOTE);
    expect(loaded.weeks.every((week) => week.visits === null)).toBe(true);
  });

  it("forwards Authorization + AbortSignal and sets cache no-store on the real fetch", async () => {
    const fetchSpy = vi.fn(async (_url: string, init?: RequestInit) => {
      if (!init) throw new Error("expected RequestInit");
      expect(init.cache).toBe("no-store");
      const headers = init.headers as Record<string, string>;
      expect(headers.Authorization).toBe("Bearer umami_test");
      expect(init.signal).toBeInstanceOf(AbortSignal);
      const url = String(_url);
      // F24: URL+init must be valid for the Request constructor (not only a spy).
      const request = new Request(url, init);
      expect(request.url).toContain(url.split("?")[0] ?? url);
      expect(request.headers.get("Authorization")).toBe("Bearer umami_test");
      expect(request.headers.get("Accept")).toBe("application/json");
      expect(request.cache).toBe("no-store");
      expect(request.signal).toBeInstanceOf(AbortSignal);
      expect(request.signal.aborted).toBe(init.signal?.aborted ?? false);
      if (url.includes("/pageviews")) {
        return jsonResponse({
          sessions: [{ x: "2026-03-18 00:00:00", y: 2 }],
          pageviews: [{ x: "2026-03-18 00:00:00", y: 2 }],
        });
      }
      return jsonResponse([
        { x: "signup_click", t: "2026-03-18 00:00:00", y: 1 },
      ]);
    });
    vi.stubGlobal("fetch", fetchSpy);

    const loaded = await loadUmamiFunnelWeeks({
      weeks: weeks(),
      now: NOW,
      config: {
        host: "https://stats.westara.io",
        websiteIds: [WEBSITE],
        token: "umami_test",
      },
      // omit fetchImpl → defaultFetch → global fetch
    });

    expect(fetchSpy).toHaveBeenCalled();
    expect(loaded.connected).toBe(true);
    expect(loaded.note).toBeNull();
    const current = loaded.weeks.find(
      (week) => week.weekStart === "2026-03-16",
    );
    expect(current?.visits).toBe(2);
    expect(current?.signupClicks).toBe(1);
  });

  it("sanitizes Umami UTM and /help/* metrics and fails soft per metric", async () => {
    expect(
      readUmamiMetricRows(
        [
          { x: "X", y: 12 },
          { x: "x", y: 3 },
          { x: "user@example.com", y: 9 },
          { x: "bad space", y: 4 },
        ],
        "utm",
      ),
    ).toEqual([{ value: "x", count: 15 }]);

    expect(
      readUmamiMetricRows(
        [
          { x: "/help/start-self-host?utm_source=x", y: 8 },
          { x: "/help/start-self-host/", y: 2 },
          { x: "/plans", y: 20 },
          { x: "/help/anna@example.com", y: 5 },
        ],
        "helpPath",
      ),
    ).toEqual([{ value: "/help/start-self-host", count: 10 }]);

    expect(
      mergeUmamiMetricRows([
        [{ value: "x", count: 5 }],
        [
          { value: "x", count: 4 },
          { value: "youtube", count: 7 },
        ],
      ]),
    ).toEqual([
      { value: "x", count: 9 },
      { value: "youtube", count: 7 },
    ]);

    expect(
      await loadUmamiAttributionMetrics({ config: null, now: NOW }),
    ).toBeNull();

    const loaded = await loadUmamiAttributionMetrics({
      now: NOW,
      windowDays: 28,
      config: {
        host: "https://stats.westara.io",
        websiteIds: [WEBSITE],
        token: "umami_test",
      },
      fetchImpl: async (url) => {
        if (url.includes("type=utm_source")) {
          return jsonResponse([{ x: "x", y: 14 }]);
        }
        if (url.includes("type=utm_campaign")) {
          return jsonResponse({ error: "unsupported" }, 400);
        }
        return jsonResponse([
          { x: "/help/family-sharing", y: 11 },
          { x: "/plans", y: 50 },
        ]);
      },
    });
    expect(loaded).toEqual({
      windowDays: 28,
      bySource: [{ value: "x", count: 14 }],
      byCampaign: [],
      topHelpPages: [{ value: "/help/family-sharing", count: 11 }],
    });
  });
});
