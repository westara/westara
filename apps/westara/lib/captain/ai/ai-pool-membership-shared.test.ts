import { describe, expect, it } from "vitest";

import {
  type AiPoolChargeRow,
  type AiPoolMembershipWindow,
  sumHouseholdPoolCredits,
} from "@/lib/captain/ai/ai-pool-membership-shared";

const HH = "hh-family";
const USER = "user-b";

function charge(
  at: string,
  credits: number,
  householdId?: string,
): AiPoolChargeRow {
  return {
    userId: USER,
    createdAt: new Date(at),
    metadata: {
      billedCredits: credits,
      ...(householdId ? { householdId } : {}),
    },
  };
}

describe("Family pool membership windows", () => {
  it("join mid-month does not pull in usage from before the join", () => {
    const windows: AiPoolMembershipWindow[] = [
      {
        userId: USER,
        joinedAt: new Date("2026-10-15T00:00:00.000Z"),
        leftAt: null,
      },
    ];
    const used = sumHouseholdPoolCredits(
      [
        charge("2026-10-02T12:00:00.000Z", 40),
        charge("2026-10-02T12:00:00.000Z", 7, "hh-other"),
        charge("2026-10-15T00:00:00.000Z", 4),
        charge("2026-10-20T12:00:00.000Z", 11),
        charge("2026-10-20T12:00:00.000Z", 5, HH),
      ],
      HH,
      windows,
    );
    expect(used).toBe(20);
  });

  it("leave mid-month keeps credits charged while they were a member", () => {
    const windows: AiPoolMembershipWindow[] = [
      {
        userId: USER,
        joinedAt: new Date("2026-10-01T00:00:00.000Z"),
        leftAt: new Date("2026-10-15T00:00:00.000Z"),
      },
    ];
    const used = sumHouseholdPoolCredits(
      [
        charge("2026-10-03T12:00:00.000Z", 20),
        charge("2026-10-10T12:00:00.000Z", 8, HH),
        charge("2026-10-15T00:00:00.000Z", 2),
        charge("2026-10-20T12:00:00.000Z", 50),
        charge("2026-10-20T12:00:00.000Z", 9, "hh-personal"),
      ],
      HH,
      windows,
    );
    expect(used).toBe(30);
  });

  it("a member for the whole month keeps every charge to this pool", () => {
    const windows: AiPoolMembershipWindow[] = [
      {
        userId: USER,
        joinedAt: new Date("2026-09-01T00:00:00.000Z"),
        leftAt: null,
      },
    ];
    const used = sumHouseholdPoolCredits(
      [
        charge("2026-10-04T12:00:00.000Z", 12),
        charge("2026-10-18T12:00:00.000Z", 6, HH),
        charge("2026-10-18T12:00:00.000Z", 30, "hh-other"),
      ],
      HH,
      windows,
    );
    expect(used).toBe(18);
  });
});
