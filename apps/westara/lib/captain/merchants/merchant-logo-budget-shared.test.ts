import { describe, expect, it } from "vitest";

import {
  LOGO_DEV_API_DAILY_CAP_DEFAULT,
  LOGO_DEV_TRANSACTION_DAILY_CAP,
  logoDevBlockSeconds,
  logoDevDailyCap,
  logoDevDayUtc,
  logoDevSearchFallbackOn,
} from "@/lib/captain/merchants/merchant-logo-budget-shared";

function headers(values: Record<string, string>) {
  return { get: (name: string) => values[name.toLowerCase()] ?? null };
}

describe("logoDevDailyCap", () => {
  it("keeps Transaction under the 1,000 beta cap", () => {
    expect(logoDevDailyCap("transaction", {})).toBe(
      LOGO_DEV_TRANSACTION_DAILY_CAP,
    );
    expect(
      logoDevDailyCap("transaction", {
        LOGO_DEV_TRANSACTION_DAILY_CAP: "5000",
      }),
    ).toBe(LOGO_DEV_TRANSACTION_DAILY_CAP);
    expect(
      logoDevDailyCap("transaction", { LOGO_DEV_TRANSACTION_DAILY_CAP: "200" }),
    ).toBe(200);
  });

  it("reads the API cap and ignores junk", () => {
    expect(logoDevDailyCap("search", {})).toBe(LOGO_DEV_API_DAILY_CAP_DEFAULT);
    expect(logoDevDailyCap("logo", { LOGO_DEV_DAILY_API_CAP: "40" })).toBe(40);
    expect(logoDevDailyCap("logo", { LOGO_DEV_DAILY_API_CAP: "-1" })).toBe(
      LOGO_DEV_API_DAILY_CAP_DEFAULT,
    );
  });
});

describe("logoDevSearchFallbackOn", () => {
  it("is off unless set to on", () => {
    expect(logoDevSearchFallbackOn({})).toBe(false);
    expect(logoDevSearchFallbackOn({ LOGO_DEV_SEARCH_FALLBACK: "off" })).toBe(
      false,
    );
    expect(logoDevSearchFallbackOn({ LOGO_DEV_SEARCH_FALLBACK: " ON " })).toBe(
      true,
    );
  });
});

describe("logoDevBlockSeconds", () => {
  const now = Date.UTC(2026, 9, 15, 7, 0, 0);

  it("stops an hour on a refused key", () => {
    expect(logoDevBlockSeconds(401, headers({}), now)).toBe(3600);
    expect(logoDevBlockSeconds(403, headers({}), now)).toBe(3600);
  });

  it("waits out Retry-After on 409, 429 and 503", () => {
    expect(
      logoDevBlockSeconds(429, headers({ "retry-after": "17" }), now),
    ).toBe(17);
    expect(logoDevBlockSeconds(409, headers({}), now)).toBe(2);
    expect(logoDevBlockSeconds(503, headers({}), now)).toBe(60);
  });

  it("stops early when the remaining allowance is low", () => {
    expect(
      logoDevBlockSeconds(
        200,
        headers({ "x-ratelimit-remaining": "10", "x-ratelimit-reset": "120" }),
        now,
      ),
    ).toBe(120);
    expect(
      logoDevBlockSeconds(
        200,
        headers({
          "x-ratelimit-remaining": "3",
          "x-ratelimit-reset": String(now / 1000 + 300),
        }),
        now,
      ),
    ).toBe(300);
    expect(
      logoDevBlockSeconds(
        200,
        headers({ "x-ratelimit-remaining": "400" }),
        now,
      ),
    ).toBeNull();
    expect(logoDevBlockSeconds(200, headers({}), now)).toBeNull();
  });
});

describe("logoDevDayUtc", () => {
  it("uses the UTC day the provider resets on", () => {
    expect(logoDevDayUtc(Date.UTC(2026, 9, 14, 23, 30))).toBe("2026-10-14");
  });
});
