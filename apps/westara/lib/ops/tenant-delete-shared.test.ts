import { describe, expect, it } from "vitest";

import {
  emailsMatchForTenantDelete,
  evaluateOwnerAccountDeleteGuards,
  OPS_TENANT_DELETE_CONFIRM_PHRASE,
  phraseMatchesForTenantDelete,
} from "@/lib/ops/tenant-delete-shared";

describe("tenant-delete-shared", () => {
  it("matches emails case-insensitively", () => {
    expect(
      emailsMatchForTenantDelete("Erika@Example.net", "erika@example.net"),
    ).toBe(true);
    expect(emailsMatchForTenantDelete("a@b.com", "c@d.com")).toBe(false);
  });

  it("requires exact DELETE phrase", () => {
    expect(phraseMatchesForTenantDelete(OPS_TENANT_DELETE_CONFIRM_PHRASE)).toBe(
      true,
    );
    expect(phraseMatchesForTenantDelete("delete")).toBe(false);
    expect(phraseMatchesForTenantDelete(" DELETE ")).toBe(true);
  });

  it("blocks self-delete, staff owners, and multi-household owners", () => {
    expect(
      evaluateOwnerAccountDeleteGuards({
        actorUserId: "a",
        ownerUserId: "a",
        ownerIsStaff: false,
        otherOwnedHouseholdCount: 0,
      }).ok,
    ).toBe(false);

    expect(
      evaluateOwnerAccountDeleteGuards({
        actorUserId: "a",
        ownerUserId: "b",
        ownerIsStaff: true,
        otherOwnedHouseholdCount: 0,
      }).ok,
    ).toBe(false);

    const multi = evaluateOwnerAccountDeleteGuards({
      actorUserId: "a",
      ownerUserId: "b",
      ownerIsStaff: false,
      otherOwnedHouseholdCount: 2,
    });
    expect(multi.ok).toBe(false);
    if (!multi.ok) expect(multi.code).toBe("OTHER_OWNED_HOUSEHOLDS");

    expect(
      evaluateOwnerAccountDeleteGuards({
        actorUserId: "a",
        ownerUserId: "b",
        ownerIsStaff: false,
        otherOwnedHouseholdCount: 0,
      }).ok,
    ).toBe(true);
  });
});
