import { describe, expect, it } from "vitest";

import {
  hasValidWithdrawalEarlyPerformanceConsent,
  WITHDRAWAL_CONSENT_METADATA,
  WITHDRAWAL_CONSENT_VERSION,
  withdrawalConsentToStripeMetadata,
} from "./withdrawal-consent-shared";

describe("hasValidWithdrawalEarlyPerformanceConsent", () => {
  it("requires both affirmative acts", () => {
    expect(hasValidWithdrawalEarlyPerformanceConsent(undefined)).toBe(false);
    expect(
      hasValidWithdrawalEarlyPerformanceConsent({
        requestEarlyPerformance: true,
        acknowledgeLossOfWithdrawal: false,
      }),
    ).toBe(false);
    expect(
      hasValidWithdrawalEarlyPerformanceConsent({
        requestEarlyPerformance: false,
        acknowledgeLossOfWithdrawal: true,
      }),
    ).toBe(false);
    expect(
      hasValidWithdrawalEarlyPerformanceConsent({
        requestEarlyPerformance: true,
        acknowledgeLossOfWithdrawal: true,
      }),
    ).toBe(true);
  });
});

describe("withdrawalConsentToStripeMetadata", () => {
  it("emits audit keys only when valid", () => {
    expect(
      withdrawalConsentToStripeMetadata({
        requestEarlyPerformance: false,
        acknowledgeLossOfWithdrawal: true,
      }),
    ).toEqual({});

    const meta = withdrawalConsentToStripeMetadata(
      {
        requestEarlyPerformance: true,
        acknowledgeLossOfWithdrawal: true,
      },
      "2026-08-02T12:00:00.000Z",
    );
    expect(meta[WITHDRAWAL_CONSENT_METADATA.requestEarly]).toBe("true");
    expect(meta[WITHDRAWAL_CONSENT_METADATA.acknowledgeLoss]).toBe("true");
    expect(meta[WITHDRAWAL_CONSENT_METADATA.consentedAt]).toBe(
      "2026-08-02T12:00:00.000Z",
    );
    expect(meta[WITHDRAWAL_CONSENT_METADATA.version]).toBe(
      WITHDRAWAL_CONSENT_VERSION,
    );
  });
});
