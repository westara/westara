import { describe, expect, it } from "vitest";

import { shouldSentryMappedFailure } from "@/lib/api/mapped-route-error-shared";

describe("shouldSentryMappedFailure", () => {
  it("skips catalogued 503s and 4xx", () => {
    expect(shouldSentryMappedFailure(503)).toBe(false);
    expect(shouldSentryMappedFailure(409)).toBe(false);
    expect(shouldSentryMappedFailure(400)).toBe(false);
  });

  it("reports unknown 5xx", () => {
    expect(shouldSentryMappedFailure(500)).toBe(true);
    expect(shouldSentryMappedFailure(502)).toBe(true);
  });
});
