import { describe, expect, it } from "vitest";
import {
  isCaptainSessionTokenValid,
  isRevokeOthersReissueStillValid,
  MISSING_USER_TOKEN_VERSION,
  normalizeJwtTokenVersion,
  REVOKE_OTHERS_REISSUE_GRACE_MS,
  revokeOthersReissueUntil,
} from "./token-version-shared";

describe("isCaptainSessionTokenValid", () => {
  it("rejects missing-user sentinel (deleted tenant)", () => {
    expect(isCaptainSessionTokenValid(0, MISSING_USER_TOKEN_VERSION)).toBe(
      false,
    );
    expect(isCaptainSessionTokenValid(3, MISSING_USER_TOKEN_VERSION)).toBe(
      false,
    );
  });

  it("accepts matching non-negative versions", () => {
    expect(isCaptainSessionTokenValid(0, 0)).toBe(true);
    expect(isCaptainSessionTokenValid(2, 2)).toBe(true);
  });

  it("rejects version mismatch (password change / revoke)", () => {
    expect(isCaptainSessionTokenValid(0, 1)).toBe(false);
    expect(isCaptainSessionTokenValid(1, 0)).toBe(false);
  });

  it("rejects negative or non-finite session versions", () => {
    expect(isCaptainSessionTokenValid(-1, 0)).toBe(false);
    expect(isCaptainSessionTokenValid(Number.NaN, 0)).toBe(false);
  });
});

describe("isRevokeOthersReissueStillValid", () => {
  const now = new Date("2026-10-04T12:00:00.000Z");
  const open = revokeOthersReissueUntil(now);

  it("opens a 30 second window for the kept device", () => {
    expect(REVOKE_OTHERS_REISSUE_GRACE_MS).toBe(30_000);
    expect(open.toISOString()).toBe("2026-10-04T12:00:30.000Z");
  });

  it("keeps the current device during the window and signs the others out", () => {
    expect(
      isRevokeOthersReissueStillValid({
        sessionVersion: 4,
        currentVersion: 5,
        sidActive: true,
        reissueUntil: open,
        now: new Date("2026-10-04T12:00:29.000Z"),
      }),
    ).toBe(true);
    expect(
      isRevokeOthersReissueStillValid({
        sessionVersion: 4,
        currentVersion: 5,
        sidActive: false,
        reissueUntil: open,
        now,
      }),
    ).toBe(false);
    expect(
      isRevokeOthersReissueStillValid({
        sessionVersion: 4,
        currentVersion: 5,
        sidActive: true,
        reissueUntil: null,
        now,
      }),
    ).toBe(false);
    expect(
      isRevokeOthersReissueStillValid({
        sessionVersion: 4,
        currentVersion: 5,
        sidActive: true,
        reissueUntil: open,
        now: open,
      }),
    ).toBe(false);
    expect(
      isRevokeOthersReissueStillValid({
        sessionVersion: 3,
        currentVersion: 5,
        sidActive: true,
        reissueUntil: open,
        now,
      }),
    ).toBe(false);
    expect(
      isRevokeOthersReissueStillValid({
        sessionVersion: 0,
        currentVersion: MISSING_USER_TOKEN_VERSION,
        sidActive: true,
        reissueUntil: open,
        now,
      }),
    ).toBe(false);
    expect(
      isRevokeOthersReissueStillValid({
        sessionVersion: 5,
        currentVersion: 5,
        sidActive: false,
        reissueUntil: null,
        now,
      }),
    ).toBe(true);
  });
});

describe("normalizeJwtTokenVersion", () => {
  it("defaults missing claims to 0", () => {
    expect(normalizeJwtTokenVersion(undefined)).toBe(0);
    expect(normalizeJwtTokenVersion(null)).toBe(0);
    expect(normalizeJwtTokenVersion("1")).toBe(0);
  });

  it("keeps non-negative numbers", () => {
    expect(normalizeJwtTokenVersion(0)).toBe(0);
    expect(normalizeJwtTokenVersion(4)).toBe(4);
  });
});
