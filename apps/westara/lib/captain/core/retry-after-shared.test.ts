import { describe, expect, it } from "vitest";

import { parseRetryAfterMs } from "@/lib/captain/core/retry-after-shared";

describe("parseRetryAfterMs", () => {
  const now = Date.parse("2026-09-28T12:00:00Z");

  it("parses delta-seconds", () => {
    expect(parseRetryAfterMs("5", now)).toBe(5_000);
    expect(parseRetryAfterMs(" 0 ", now)).toBe(0);
    expect(parseRetryAfterMs("1.5", now)).toBe(1_500);
  });

  it("parses HTTP-date relative to now", () => {
    expect(parseRetryAfterMs("Mon, 28 Sep 2026 12:00:30 GMT", now)).toBe(
      30_000,
    );
    expect(parseRetryAfterMs("Mon, 28 Sep 2026 11:59:00 GMT", now)).toBe(0);
  });

  it("returns null for missing or garbage", () => {
    expect(parseRetryAfterMs(null, now)).toBeNull();
    expect(parseRetryAfterMs("", now)).toBeNull();
    expect(parseRetryAfterMs("soon", now)).toBeNull();
    expect(parseRetryAfterMs("-3", now)).toBeNull();
  });
});
