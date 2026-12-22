import { describe, expect, it } from "vitest";

import {
  BANK_AIS_DISCONNECT_AUDIT_ACTION,
  BANK_AIS_REVOKE_MANUAL_PREFIX,
  BANK_AIS_REVOKE_MAX_ATTEMPTS,
  BANK_AIS_VENDOR_REVOKE_DELAY_MS,
  BANK_AIS_WIPE_AUDIT_ACTION,
  BANK_AIS_WIPE_RESTORE_MS,
  bankAisDisconnectHostNames,
  bankAisDisconnectUndoRemainingMs,
  bankAisVendorGroupAllowsWipe,
  bankAisVendorGroupShouldShowOnIntegrationen,
  bankAisWipeBatchMatchesVendorGroup,
  bankAisWipeConfirmMatches,
  bankAisWipeRestoreLogbookFeeFields,
  nextBankAisRevokeRetry,
  normalizeBankAisWipeConfirm,
  parseBankAisDisconnectRestoreStatus,
  parseBankAisRevokeAttempts,
} from "./bank-ais-disconnect-shared";

describe("bankAisWipeConfirmMatches", () => {
  it("matches trimmed case-insensitive bank names", () => {
    expect(bankAisWipeConfirmMatches("  Musterbank eG ", "Musterbank eG")).toBe(
      true,
    );
    expect(bankAisWipeConfirmMatches("vr bank", "VR Bank")).toBe(true);
  });

  it("rejects empty or mismatch", () => {
    expect(bankAisWipeConfirmMatches("", "VR Bank")).toBe(false);
    expect(bankAisWipeConfirmMatches("VR", "VR Bank")).toBe(false);
    expect(normalizeBankAisWipeConfirm("  a  b ")).toBe("a b");
  });
});

describe("bankAisDisconnectUndoRemainingMs", () => {
  it("returns leftover delay then zero", () => {
    const scheduled = "2026-09-19T10:00:00.000Z";
    const start = Date.parse(scheduled);
    expect(
      bankAisDisconnectUndoRemainingMs(scheduled, start, 30 * 60 * 1000),
    ).toBe(30 * 60 * 1000);
    expect(
      bankAisDisconnectUndoRemainingMs(
        scheduled,
        start + 30 * 60 * 1000,
        30 * 60 * 1000,
      ),
    ).toBe(0);
  });
});

describe("AIS Konto unlink vs bank Trennen", () => {
  it("treats vendor revoke as a separate Integrationen action", () => {
    expect(BANK_AIS_DISCONNECT_AUDIT_ACTION).toBe("bank.ais_disconnect");
    expect(BANK_AIS_WIPE_AUDIT_ACTION).toBe("bank.ais_wipe");
    expect(BANK_AIS_VENDOR_REVOKE_DELAY_MS).toBe(30 * 60 * 1000);
    expect(BANK_AIS_WIPE_RESTORE_MS).toBe(30 * 24 * 60 * 60 * 1000);
  });
});

describe("bankAisVendorGroupAllowsWipe", () => {
  it("refuses a live login and allows revoked or scheduled Trennen", () => {
    expect(bankAisVendorGroupAllowsWipe([{ status: "linked" }])).toBe(false);
    expect(
      bankAisVendorGroupAllowsWipe([
        { status: "linked" },
        { status: "revoked" },
      ]),
    ).toBe(false);
    expect(bankAisVendorGroupAllowsWipe([{ status: "revoked" }])).toBe(true);
    expect(
      bankAisVendorGroupAllowsWipe([
        {
          status: "expired",
          disconnectScheduledAt: "2026-09-19T10:00:00.000Z",
        },
      ]),
    ).toBe(true);
  });
});

describe("parseBankAisDisconnectRestoreStatus", () => {
  it("keeps expired/error/pending and defaults to linked", () => {
    expect(parseBankAisDisconnectRestoreStatus("expired")).toBe("expired");
    expect(parseBankAisDisconnectRestoreStatus("error")).toBe("error");
    expect(parseBankAisDisconnectRestoreStatus("pending")).toBe("pending");
    expect(parseBankAisDisconnectRestoreStatus("revoked")).toBe("linked");
    expect(parseBankAisDisconnectRestoreStatus(null)).toBe("linked");
  });
});

describe("bankAisWipeRestoreLogbookFeeFields", () => {
  it("round-trips depot fee, tax, and exchange", () => {
    expect(
      bankAisWipeRestoreLogbookFeeFields({
        feeBase: "1.20",
        taxBase: "0.30",
        exchange: "XETR",
      }),
    ).toEqual({ feeBase: "1.20", taxBase: "0.30", exchange: "XETR" });
    expect(bankAisWipeRestoreLogbookFeeFields({})).toEqual({
      feeBase: null,
      taxBase: null,
      exchange: null,
    });
  });
});

describe("bankAisVendorGroupShouldShowOnIntegrationen", () => {
  it("keeps a revoked bank when an unrestored wipe batch matches", () => {
    const group = {
      id: "origin-1",
      connections: [
        {
          id: "origin-1",
          status: "revoked",
          vendorConnectionId: "3000015",
        },
      ],
    };
    expect(
      bankAisVendorGroupShouldShowOnIntegrationen(group, [
        {
          originConnectionId: "origin-1",
          vendorConnectionId: "3000015",
          restoredAt: null,
        },
      ]),
    ).toBe(true);
    expect(
      bankAisVendorGroupShouldShowOnIntegrationen(group, [
        {
          originConnectionId: "origin-1",
          vendorConnectionId: "3000015",
          restoredAt: "2026-09-19T12:00:00.000Z",
        },
      ]),
    ).toBe(false);
  });

  it("hides a removed login as soon as vendor DELETE has finished", () => {
    const group = {
      id: "origin-1",
      connections: [
        {
          id: "origin-1",
          status: "revoked",
          updatedAt: "2026-09-19T10:00:00.000Z",
        },
      ],
    };
    expect(bankAisVendorGroupShouldShowOnIntegrationen(group, [])).toBe(false);
  });
});

describe("bankAisWipeBatchMatchesVendorGroup", () => {
  it("matches origin or vendor id and rejects another bank", () => {
    const group = {
      id: "origin-1",
      connections: [
        { id: "origin-1", vendorConnectionId: "3000015" },
        { id: "remote-2", vendorConnectionId: "3000015" },
      ],
    };
    expect(
      bankAisWipeBatchMatchesVendorGroup(
        { originConnectionId: "origin-1", vendorConnectionId: "3000015" },
        group,
      ),
    ).toBe(true);
    expect(
      bankAisWipeBatchMatchesVendorGroup(
        { originConnectionId: "other", vendorConnectionId: "3000015" },
        group,
      ),
    ).toBe(true);
    expect(
      bankAisWipeBatchMatchesVendorGroup(
        { originConnectionId: "other", vendorConnectionId: "99" },
        group,
      ),
    ).toBe(false);
  });
});

describe("bankAisDisconnectHostNames", () => {
  it("dedupes hosts and drops blank names", () => {
    expect(
      bankAisDisconnectHostNames([
        { id: "a", name: "Giro" },
        { id: "a", name: "Giro" },
        { id: "b", name: "  Sparkonto " },
        { id: "c", name: "  " },
      ]),
    ).toEqual(["Giro", "Sparkonto"]);
  });
});

describe("parseBankAisRevokeAttempts", () => {
  it("parses retry prefix and ignores others", () => {
    expect(parseBankAisRevokeAttempts(null)).toBe(0);
    expect(parseBankAisRevokeAttempts("")).toBe(0);
    expect(
      parseBankAisRevokeAttempts("VENDOR_REVOKE_RETRY:3:FINAPI_HTTP_403"),
    ).toBe(3);
    expect(parseBankAisRevokeAttempts("VENDOR_REVOKE_MANUAL:8:x")).toBe(0);
    expect(parseBankAisRevokeAttempts("foo")).toBe(0);
  });
});

describe("nextBankAisRevokeRetry", () => {
  it("produces backoff 1h,2h,4h,8h,16h,24h,24h then manual at 8", () => {
    const now = new Date("2026-10-09T12:00:00.000Z");
    const delays: number[] = [];
    let attempts = 0;
    for (;;) {
      const r = nextBankAisRevokeRetry({
        attempts,
        now,
        code: "FINAPI_HTTP_403",
      });
      if (r.manual) {
        expect(r.nextAt).toBeNull();
        expect(r.lastError).toBe(
          `${BANK_AIS_REVOKE_MANUAL_PREFIX}8:FINAPI_HTTP_403`,
        );
        expect(parseBankAisRevokeAttempts(r.lastError)).toBe(0);
        break;
      }
      delays.push(((r.nextAt?.getTime() ?? 0) - now.getTime()) / 3_600_000);
      attempts = parseBankAisRevokeAttempts(r.lastError);
    }
    expect(delays).toEqual([1, 2, 4, 8, 16, 24, 24]);
    expect(attempts + 1).toBe(BANK_AIS_REVOKE_MAX_ATTEMPTS);
  });

  it("sanitises code (strip colons, cap 40)", () => {
    const r = nextBankAisRevokeRetry({
      attempts: 0,
      now: new Date(),
      code: "a:b:c".repeat(20),
    });
    // lastError keeps prefix ":", but the code portion (after second ":") has no ":" and <=40
    const parts = r.lastError.split(":");
    expect(parts[0]).toBe("VENDOR_REVOKE_RETRY");
    expect(parts[2]?.includes(":")).toBe(false);
    expect((parts[2] ?? "").length).toBeLessThanOrEqual(40);
  });
});
