import { describe, expect, it } from "vitest";

import { getPlanDefinition } from "@/lib/entitlements/plans-shared";
import {
  canAcceptHouseholdInvite,
  canInviteHouseholdSeat,
  householdMembersFitLimit,
  householdSeatsInUse,
} from "@/lib/household/household-seats-shared";

const FAMILY_SEATS =
  getPlanDefinition("saas_family").quotas.max_household_members;

describe("household seats (inclusive, owner counts as a seat)", () => {
  it("Family has 6 seats including the owner", () => {
    expect(FAMILY_SEATS).toBe(6);
  });

  it("counts members (incl. owner) plus pending invites", () => {
    expect(householdSeatsInUse(5, 1)).toBe(6);
    expect(householdSeatsInUse(1, 0)).toBe(1);
  });

  it("owner + 4 members + 1 pending → new invite blocked", () => {
    expect(canInviteHouseholdSeat(FAMILY_SEATS, 1 + 4, 1)).toBe(false);
  });

  it("owner + 4 members, 0 pending → invite allowed (6th seat)", () => {
    expect(canInviteHouseholdSeat(FAMILY_SEATS, 1 + 4, 0)).toBe(true);
  });

  it("accept: 5 members → allowed, 6 members → blocked", () => {
    expect(canAcceptHouseholdInvite(FAMILY_SEATS, 5)).toBe(true);
    expect(canAcceptHouseholdInvite(FAMILY_SEATS, 6)).toBe(false);
  });

  it("Solo (1 seat) never allows an invite", () => {
    const solo = getPlanDefinition("saas_pro").quotas.max_household_members;
    expect(canInviteHouseholdSeat(solo, 1, 0)).toBe(false);
  });

  it("downgrade: 6 members fit Family, 7 do not; unlimited always fits", () => {
    expect(householdMembersFitLimit(6, FAMILY_SEATS)).toBe(true);
    expect(householdMembersFitLimit(7, FAMILY_SEATS)).toBe(false);
    expect(householdMembersFitLimit(2, 1)).toBe(false);
    expect(householdMembersFitLimit(1, 1)).toBe(true);
    expect(householdMembersFitLimit(100, -1)).toBe(true);
  });
});
