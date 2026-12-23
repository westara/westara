import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { loadPostizOpsSnapshot } from "@/lib/ops/postiz-ops";
import {
  normalizePostizChannel,
  parsePostizConfig,
  summarizePostizPosts,
} from "@/lib/ops/postiz-ops-shared";

const NOW = new Date("2026-03-18T12:00:00.000Z");
const WEEK_START_MS = Date.parse("2026-03-15T23:00:00.000Z");

describe("postiz-ops-shared", () => {
  it("parses only https Postiz configs without embedded credentials", () => {
    expect(parsePostizConfig({})).toBeNull();
    expect(
      parsePostizConfig({
        POSTIZ_BASE_URL: "http://postiz.local",
        POSTIZ_API_KEY: "pk_test",
      }),
    ).toBeNull();
    expect(
      parsePostizConfig({
        POSTIZ_BASE_URL: "https://user:pass@postiz.westara.io",
        POSTIZ_API_KEY: "pk_test",
      }),
    ).toBeNull();
    expect(
      parsePostizConfig({
        POSTIZ_BASE_URL: "https://postiz.westara.io/app/",
        POSTIZ_API_KEY: "pk_test",
      }),
    ).toEqual({
      baseUrl: "https://postiz.westara.io",
      apiKey: "pk_test",
    });
  });

  it("normalizes provider identifiers to canonical channels", () => {
    expect(normalizePostizChannel("x")).toBe("x");
    expect(normalizePostizChannel("twitter-v2")).toBe("x");
    expect(normalizePostizChannel("youtube")).toBe("youtube");
    expect(normalizePostizChannel("linkedin-page")).toBe("linkedin");
    expect(normalizePostizChannel("instagram-standalone")).toBe("instagram");
    expect(normalizePostizChannel("facebook")).toBe("facebook");
    expect(normalizePostizChannel("tiktok")).toBeNull();
  });

  it("summarizes weekly published, scheduled, and failed counts without post content", () => {
    const summary = summarizePostizPosts({
      now: NOW,
      weekStartMs: WEEK_START_MS,
      dashboardUrl: "https://postiz.westara.io",
      body: {
        posts: [
          {
            state: "PUBLISHED",
            publishDate: "2026-03-17T08:00:00.000Z",
            integration: { providerIdentifier: "x" },
            content: "Secret draft body should never appear",
          },
          {
            state: "QUEUE",
            publishDate: "2026-03-19T08:00:00.000Z",
            integration: { providerIdentifier: "linkedin-page" },
          },
          {
            state: "ERROR",
            publishDate: "2026-03-18T07:00:00.000Z",
            integration: { providerIdentifier: "instagram" },
          },
        ],
      },
    });

    expect(summary?.status).toBe("warn");
    expect(summary?.publishedThisWeekTotal).toBe(1);
    expect(summary?.scheduledNext7dTotal).toBe(1);
    expect(summary?.failedCount).toBe(1);
    expect(
      summary?.channels.find((c) => c.channel === "x")?.publishedThisWeek,
    ).toBe(1);
    expect(
      summary?.channels.find((c) => c.channel === "linkedin")?.scheduledNext7d,
    ).toBe(1);
    expect(JSON.stringify(summary)).not.toContain("Secret draft body");
  });
});

describe("loadPostizOpsSnapshot", () => {
  it("returns unconfigured when env is unset and fails soft on HTTP errors", async () => {
    const unconfigured = await loadPostizOpsSnapshot({
      config: null,
      now: NOW,
    });
    expect(unconfigured.status).toBe("unconfigured");

    const failed = await loadPostizOpsSnapshot({
      now: NOW,
      config: { baseUrl: "https://postiz.westara.io", apiKey: "pk_test" },
      fetchImpl: async () => ({
        ok: false,
        status: 503,
        json: async () => ({}),
      }),
    });
    expect(failed.status).toBe("unavailable");

    const ok = await loadPostizOpsSnapshot({
      now: NOW,
      config: { baseUrl: "https://postiz.westara.io", apiKey: "pk_test" },
      fetchImpl: async (url, init) => {
        expect(url).toContain("/public/v1/posts");
        expect(init.headers.Authorization).toBe("pk_test");
        return {
          ok: true,
          status: 200,
          json: async () => [
            {
              state: "PUBLISHED",
              publishDate: "2026-03-17T08:00:00.000Z",
              integration: { providerIdentifier: "youtube" },
            },
          ],
        };
      },
    });
    expect(ok.status).toBe("ok");
    expect(ok.publishedThisWeekTotal).toBe(1);
  });
});
