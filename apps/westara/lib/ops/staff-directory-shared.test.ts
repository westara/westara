import { describe, expect, it } from "vitest";

import {
  buildStaffMfaPosture,
  type StaffDirectoryRow,
} from "@/lib/ops/staff-directory-shared";

function row(
  overrides: Partial<StaffDirectoryRow> & Pick<StaffDirectoryRow, "userId">,
): StaffDirectoryRow {
  return {
    email: `${overrides.userId}@example.com`,
    name: null,
    roles: ["support"],
    note: null,
    mfaStatus: "enabled",
    lastSeenAt: null,
    legacyEnvFallback: false,
    revoked: false,
    revokedAt: null,
    ...overrides,
  };
}

describe("buildStaffMfaPosture", () => {
  it("flags gaps when MFA incomplete", () => {
    const posture = buildStaffMfaPosture([
      row({ userId: "a", mfaStatus: "enabled" }),
      row({ userId: "b", mfaStatus: "disabled" }),
      row({ userId: "c", mfaStatus: "pending" }),
      row({ userId: "d", mfaStatus: "enabled", revoked: true }),
    ]);
    expect(posture.activeCount).toBe(3);
    expect(posture.enabledCount).toBe(1);
    expect(posture.disabledCount).toBe(1);
    expect(posture.pendingCount).toBe(1);
    expect(posture.needsAttention).toBe(true);
    expect(posture.detail).toContain("1/3");
  });

  it("is calm when all enabled", () => {
    const posture = buildStaffMfaPosture([
      row({ userId: "a", mfaStatus: "enabled" }),
      row({ userId: "b", mfaStatus: "enabled" }),
    ]);
    expect(posture.needsAttention).toBe(false);
    expect(posture.detail).toMatch(/All 2/);
  });
});
