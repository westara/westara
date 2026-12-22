import { afterEach, describe, expect, it, vi } from "vitest";

const captureMessage = vi.hoisted(() => vi.fn());
const setTag = vi.hoisted(() => vi.fn());
const setExtra = vi.hoisted(() => vi.fn());

vi.mock("@sentry/nextjs", () => ({
  withScope: (fn: (scope: unknown) => void) =>
    fn({
      setTag,
      setExtra,
      setUser: vi.fn(),
    }),
  captureMessage,
  captureException: vi.fn(),
}));

import { reportWarning } from "@/lib/observability/report-exception";

describe("reportWarning", () => {
  afterEach(() => {
    captureMessage.mockClear();
    setTag.mockClear();
    setExtra.mockClear();
    vi.unstubAllEnvs();
  });

  it("no-ops when the DSN is unset", () => {
    vi.stubEnv("SENTRY_DSN", "");
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");
    reportWarning("billing.stripe_tax_not_recorded", {
      extras: { taxAmountCents: 207 },
    });
    expect(captureMessage).not.toHaveBeenCalled();
  });

  it("captures a warning in Sentry", () => {
    vi.stubEnv("SENTRY_DSN", "https://public@sentry.test/1");
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");
    reportWarning("billing.stripe_tax_not_recorded", {
      route: "billing/tax-documents",
      tags: { alert: "billing.stripe_tax_not_recorded" },
      extras: { taxAmountCents: 207 },
    });
    expect(captureMessage).toHaveBeenCalledWith(
      "billing.stripe_tax_not_recorded",
      "warning",
    );
    expect(setTag).toHaveBeenCalledWith("route", "billing/tax-documents");
    expect(setTag).toHaveBeenCalledWith(
      "alert",
      "billing.stripe_tax_not_recorded",
    );
    expect(setExtra).toHaveBeenCalledWith("taxAmountCents", 207);
  });
});
