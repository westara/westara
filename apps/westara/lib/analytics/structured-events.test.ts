import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { forwardStructuredAnalyticsEvent } from "@/lib/analytics/structured-events";

describe("forwardStructuredAnalyticsEvent", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("POSTHOG_API_KEY", "phc_test");
    vi.stubEnv("POSTHOG_HOST", "");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("sends to the EU host without raw ids or IP", () => {
    forwardStructuredAnalyticsEvent("billing.checkout_started", {
      userId: "user-raw-id",
      householdId: "hh-raw-id",
      planId: "saas_pro",
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://eu.i.posthog.com/capture/");
    const body = String(init.body);
    expect(body).not.toContain("user-raw-id");
    expect(body).not.toContain("hh-raw-id");
    const parsed = JSON.parse(body);
    expect(parsed.properties.$ip).toBeNull();
    expect(parsed.properties.$geoip_disable).toBe(true);
    expect(parsed.properties.planId).toBe("saas_pro");
  });

  it("does nothing without POSTHOG_API_KEY", () => {
    vi.stubEnv("POSTHOG_API_KEY", "");
    forwardStructuredAnalyticsEvent("x", {});
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
