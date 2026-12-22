import { describe, expect, it } from "vitest";

import {
  resolveBankAisVendorCallbackAction,
  signBankAisCallbackConnection,
  verifyBankAisCallbackSignature,
  withBankAisCallbackSignature,
} from "@/lib/captain/bank-ais/bank-ais-callback-guard";

const SECRET = "test-secret-at-least-32-characters-long";
const CONNECTION_ID = "0f8fad5b-d9cb-469f-a165-70867728950e";

describe("bank AIS callback signature", () => {
  it("verifies its own signature and rejects others", () => {
    const sig = signBankAisCallbackConnection(CONNECTION_ID, SECRET);
    expect(verifyBankAisCallbackSignature(CONNECTION_ID, sig, SECRET)).toBe(
      true,
    );
    expect(
      verifyBankAisCallbackSignature(
        "7c9e6679-7425-40de-944b-e07fc1f90ae7",
        sig,
        SECRET,
      ),
    ).toBe(false);
    expect(
      verifyBankAisCallbackSignature(CONNECTION_ID, sig, `${SECRET}x`),
    ).toBe(false);
    expect(verifyBankAisCallbackSignature(CONNECTION_ID, null, SECRET)).toBe(
      false,
    );
    expect(verifyBankAisCallbackSignature(CONNECTION_ID, "short", SECRET)).toBe(
      false,
    );
  });

  it("stamps sig on the callback URL without dropping ref", () => {
    const url = new URL(
      withBankAisCallbackSignature(
        `https://app.example/api/bank-ais/callback?ref=captain.${CONNECTION_ID}.integrations`,
        CONNECTION_ID,
        SECRET,
      ),
    );
    expect(url.searchParams.get("ref")).toBe(
      `captain.${CONNECTION_ID}.integrations`,
    );
    expect(
      verifyBankAisCallbackSignature(
        CONNECTION_ID,
        url.searchParams.get("sig"),
        SECRET,
      ),
    ).toBe(true);
  });
});

describe("resolveBankAisVendorCallbackAction", () => {
  it("ignores unknown statuses", () => {
    expect(
      resolveBankAisVendorCallbackAction({
        outcome: "ignore",
        needsCallbackComplete: true,
        failureAuthorized: true,
      }),
    ).toBe("noop");
  });

  it("is a no-op once the connection no longer awaits its callback", () => {
    for (const outcome of ["complete", "failed"] as const) {
      expect(
        resolveBankAisVendorCallbackAction({
          outcome,
          needsCallbackComplete: false,
          failureAuthorized: true,
        }),
      ).toBe("noop");
    }
  });

  it("requires authorization before a failure revokes pending consent", () => {
    expect(
      resolveBankAisVendorCallbackAction({
        outcome: "failed",
        needsCallbackComplete: true,
        failureAuthorized: false,
      }),
    ).toBe("noop");
    expect(
      resolveBankAisVendorCallbackAction({
        outcome: "failed",
        needsCallbackComplete: true,
        failureAuthorized: true,
      }),
    ).toBe("fail");
  });

  it("completes a pending connection without a signature", () => {
    expect(
      resolveBankAisVendorCallbackAction({
        outcome: "complete",
        needsCallbackComplete: true,
        failureAuthorized: false,
      }),
    ).toBe("complete");
  });
});
