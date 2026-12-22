import { describe, expect, it } from "vitest";

import { WITHDRAWAL_CONSENT_AUDIT_ACTION } from "./withdrawal-consent-audit";

describe("withdrawal consent audit", () => {
  it("uses a stable audit_log action name", () => {
    expect(WITHDRAWAL_CONSENT_AUDIT_ACTION).toBe("billing.withdrawal_consent");
  });
});
