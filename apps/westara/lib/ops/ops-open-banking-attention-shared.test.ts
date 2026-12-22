import { describe, expect, it } from "vitest";

import {
  BANK_AIS_CONSENT_INCOMPLETE,
  bankAisAddScopePendingMarker,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  bucketOpsOpenBankingLastError,
  buildOpsOpenBankingAttentionRows,
  buildOpsOpenBankingCaptainPlaybook,
  buildOpsOpenBankingCountNotes,
  classifyOpsOpenBankingAttention,
  compactOpsOpenBankingPlaybookSteps,
  formatOpsOpenBankingAttentionMeta,
  labelOpsOpenBankingAttentionReason,
  pickOpsOpenBankingAttentionReason,
} from "@/lib/ops/ops-open-banking-attention-shared";
import { buildOpsTenantSupportPath } from "@/lib/ops/tenant-search-shared";

const NOW = new Date("2026-08-13T12:00:00.000Z");

describe("classifyOpsOpenBankingAttention", () => {
  it("classifies error, expired status, past-expiry linked, and reauth window", () => {
    expect(
      classifyOpsOpenBankingAttention(
        {
          userId: "u1",
          status: "error",
          accessExpiresAt: null,
          lastSyncedAt: null,
          vendorConnectionId: "42",
          accountId: "acc-1",
          providerAccountId: "remote-1",
        },
        NOW,
      ),
    ).toBe("error");
    expect(
      classifyOpsOpenBankingAttention(
        {
          userId: "u1",
          status: "expired",
          accessExpiresAt: null,
          lastSyncedAt: null,
        },
        NOW,
      ),
    ).toBe("expired");
    expect(
      classifyOpsOpenBankingAttention(
        {
          userId: "u1",
          status: "linked",
          accessExpiresAt: "2026-08-01T00:00:00.000Z",
          lastSyncedAt: null,
        },
        NOW,
      ),
    ).toBe("expired");
    expect(
      classifyOpsOpenBankingAttention(
        {
          userId: "u1",
          status: "linked",
          accessExpiresAt: "2026-08-20T00:00:00.000Z",
          lastSyncedAt: null,
        },
        NOW,
      ),
    ).toBe("reauth_soon");
    expect(
      classifyOpsOpenBankingAttention(
        {
          userId: "u1",
          status: "linked",
          accessExpiresAt: "2026-12-01T00:00:00.000Z",
          lastSyncedAt: null,
        },
        NOW,
      ),
    ).toBeNull();
    expect(
      classifyOpsOpenBankingAttention(
        {
          userId: "u1",
          status: "pending",
          accessExpiresAt: null,
          lastSyncedAt: null,
        },
        NOW,
      ),
    ).toBeNull();
    expect(
      classifyOpsOpenBankingAttention(
        {
          userId: "u1",
          status: "linked",
          accessExpiresAt: "2026-12-01T00:00:00.000Z",
          lastSyncedAt: "2026-08-12T00:00:00.000Z",
          lastError: bankAisAddScopePendingMarker("card"),
          vendorConnectionId: "42",
          accountId: "acc-1",
          providerAccountId: "remote-1",
        },
        NOW,
      ),
    ).toBe("add_scope_miss");
    expect(
      classifyOpsOpenBankingAttention(
        {
          userId: "u1",
          status: "error",
          accessExpiresAt: null,
          lastSyncedAt: null,
          lastError: BANK_AIS_CONSENT_INCOMPLETE,
          vendorConnectionId: null,
          accountId: null,
          providerAccountId: null,
        },
        NOW,
      ),
    ).toBe("consent_incomplete");
    expect(
      classifyOpsOpenBankingAttention(
        {
          userId: "u1",
          status: "error",
          accessExpiresAt: null,
          lastSyncedAt: null,
          lastError: "The bank did not return data",
          vendorConnectionId: "42",
          accountId: "acc-1",
          providerAccountId: "remote-1",
        },
        NOW,
      ),
    ).toBe("error");
  });
});

describe("pickOpsOpenBankingAttentionReason", () => {
  it("ranks error above expired above reauth", () => {
    expect(
      pickOpsOpenBankingAttentionReason({
        errorCount: 1,
        expiredCount: 2,
        incompleteCount: 4,
        reauthSoonCount: 3,
      }),
    ).toBe("error");
    expect(
      pickOpsOpenBankingAttentionReason({
        errorCount: 0,
        expiredCount: 1,
        incompleteCount: 2,
        reauthSoonCount: 4,
      }),
    ).toBe("expired");
    expect(
      pickOpsOpenBankingAttentionReason({
        errorCount: 0,
        expiredCount: 0,
        incompleteCount: 1,
        reauthSoonCount: 4,
      }),
    ).toBe("consent_incomplete");
    expect(
      pickOpsOpenBankingAttentionReason({
        errorCount: 0,
        expiredCount: 0,
        incompleteCount: 0,
        reauthSoonCount: 4,
        addScopeMissCount: 1,
      }),
    ).toBe("add_scope_miss");
    expect(
      pickOpsOpenBankingAttentionReason({
        errorCount: 0,
        expiredCount: 0,
        incompleteCount: 0,
        reauthSoonCount: 1,
      }),
    ).toBe("reauth_soon");
    expect(
      pickOpsOpenBankingAttentionReason({
        errorCount: 0,
        expiredCount: 0,
        incompleteCount: 0,
        reauthSoonCount: 0,
        staleBookingCount: 2,
      }),
    ).toBe("stale_bookings");
    expect(
      pickOpsOpenBankingAttentionReason({
        errorCount: 0,
        expiredCount: 0,
        incompleteCount: 0,
        reauthSoonCount: 0,
      }),
    ).toBeNull();
  });
});

describe("buildOpsOpenBankingAttentionRows", () => {
  it("groups by owner, skips users without a household, and sorts by severity", () => {
    const { rows, truncated } = buildOpsOpenBankingAttentionRows(
      [
        {
          userId: "owner-error",
          status: "error",
          accessExpiresAt: null,
          lastSyncedAt: "2026-08-10T00:00:00.000Z",
          vendorConnectionId: "42",
          accountId: "acc-1",
          providerAccountId: "remote-1",
        },
        {
          userId: "owner-reauth",
          status: "linked",
          accessExpiresAt: "2026-08-20T00:00:00.000Z",
          lastSyncedAt: "2026-08-12T00:00:00.000Z",
        },
        {
          userId: "owner-expired",
          status: "expired",
          accessExpiresAt: null,
          lastSyncedAt: "2026-08-11T00:00:00.000Z",
        },
        {
          userId: "orphan",
          status: "error",
          accessExpiresAt: null,
          lastSyncedAt: null,
          vendorConnectionId: "42",
          accountId: "acc-1",
          providerAccountId: "remote-1",
        },
        {
          userId: "owner-error",
          status: "expired",
          accessExpiresAt: null,
          lastSyncedAt: "2026-08-09T00:00:00.000Z",
        },
      ],
      [
        {
          ownerUserId: "owner-reauth",
          householdId: "hh-reauth",
          householdName: "Reauth house",
          ownerEmail: "reauth@example.com",
        },
        {
          ownerUserId: "owner-expired",
          householdId: "hh-expired",
          householdName: "Expired house",
          ownerEmail: "expired@example.com",
        },
        {
          ownerUserId: "owner-error",
          householdId: "hh-error",
          householdName: "Error house",
          ownerEmail: "error@example.com",
        },
      ],
      NOW,
    );

    expect(truncated).toBe(false);
    expect(rows.map((row) => row.householdId)).toEqual([
      "hh-error",
      "hh-expired",
      "hh-reauth",
    ]);
    expect(rows[0]).toMatchObject({
      primaryReason: "error",
      errorCount: 1,
      expiredCount: 1,
      ownerEmail: "error@example.com",
      lastSyncedAt: "2026-08-10T00:00:00.000Z",
    });
    expect(rows[2]?.primaryReason).toBe("reauth_soon");
  });

  it("truncates past the operator limit", () => {
    const connections = Array.from({ length: 3 }, (_, i) => ({
      userId: `u${i}`,
      status: "error" as const,
      accessExpiresAt: null,
      lastSyncedAt: null,
      vendorConnectionId: "42",
      accountId: `acc-${i}`,
      providerAccountId: `remote-${i}`,
    }));
    const households = connections.map((row, i) => ({
      ownerUserId: row.userId,
      householdId: `hh${i}`,
      householdName: `H${i}`,
      ownerEmail: `u${i}@example.com`,
    }));
    const { rows, truncated } = buildOpsOpenBankingAttentionRows(
      connections,
      households,
      NOW,
      2,
    );
    expect(rows).toHaveLength(2);
    expect(truncated).toBe(true);
  });

  it("lists a household that only has stale Holen bookings", () => {
    const { rows } = buildOpsOpenBankingAttentionRows(
      [
        {
          userId: "owner-stale",
          status: "linked",
          accessExpiresAt: "2026-12-01T00:00:00.000Z",
          lastSyncedAt: "2026-08-13T10:00:00.000Z",
        },
      ],
      [
        {
          ownerUserId: "owner-stale",
          householdId: "hh-stale",
          householdName: "Stale house",
          ownerEmail: "stale@example.com",
        },
      ],
      NOW,
      25,
      new Map([["owner-stale", 12]]),
      new Map([["owner-stale", 10]]),
      new Map([["owner-stale", "2026-08-13T10:00:00.000Z"]]),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      householdId: "hh-stale",
      primaryReason: "stale_bookings",
      staleBookingCount: 10,
      linkedCount: 12,
      lastSyncedAt: "2026-08-13T10:00:00.000Z",
    });
    expect(rows[0]?.playbook.headline).toMatch(/booked days look old/i);
  });

  it("lists a household whose leftover type could not use the Giro login", () => {
    const { rows } = buildOpsOpenBankingAttentionRows(
      [
        {
          userId: "owner-card",
          status: "linked",
          accessExpiresAt: "2026-12-01T00:00:00.000Z",
          lastSyncedAt: "2026-08-12T00:00:00.000Z",
          lastError: bankAisAddScopePendingMarker("card"),
          vendorConnectionId: "42",
          accountId: "acc-1",
          providerAccountId: "remote-1",
        },
      ],
      [
        {
          ownerUserId: "owner-card",
          householdId: "hh-card",
          householdName: "Card house",
          ownerEmail: "card@example.com",
        },
      ],
      NOW,
      25,
      new Map([["owner-card", 7]]),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      householdId: "hh-card",
      primaryReason: "add_scope_miss",
      addScopeMissCount: 1,
      linkedCount: 7,
      errorBucket: "add_scope",
    });
    expect(rows[0]?.playbook.headline).toMatch(/extra bank type/i);
  });
});

describe("buildOpsOpenBankingCountNotes", () => {
  it("stays empty when every count is zero", () => {
    expect(
      buildOpsOpenBankingCountNotes({
        expiredCount: 0,
        reauthSoonCount: 0,
        pendingCount: 0,
        staleBookingCount: 0,
        errorCount: 0,
      }),
    ).toEqual([]);
  });

  it("explains non-zero counts without naming households", () => {
    const notes = buildOpsOpenBankingCountNotes({
      expiredCount: 6,
      reauthSoonCount: 0,
      pendingCount: 0,
      staleBookingCount: 11,
      errorCount: 4,
      topErrorBuckets: [{ label: "Bank did not return data", count: 4 }],
    });
    const text = notes.map((note) => note.text).join(" ");
    expect(notes.map((note) => note.id)).toEqual(["expired", "stale", "error"]);
    expect(text).toMatch(/only the captain/i);
    expect(text).toMatch(/3 days/);
    expect(text).toMatch(/AIS cron/i);
    expect(text).not.toMatch(/@/);
  });

  it("treats one vendor refusal as the captain's Holen", () => {
    const notes = buildOpsOpenBankingCountNotes({
      expiredCount: 0,
      reauthSoonCount: 0,
      pendingCount: 0,
      staleBookingCount: 0,
      errorCount: 1,
      topErrorBuckets: [{ label: "Bank did not return data", count: 1 }],
    });
    expect(notes).toHaveLength(1);
    expect(notes[0]?.text).toMatch(/Holen again/i);
    expect(notes[0]?.text).not.toMatch(/AIS cron/i);
  });
});

describe("label + tenant support path", () => {
  it("labels reasons and builds a Support-tab tenant href", () => {
    expect(labelOpsOpenBankingAttentionReason("error")).toBe("Error");
    expect(labelOpsOpenBankingAttentionReason("expired")).toBe("Expired");
    expect(labelOpsOpenBankingAttentionReason("consent_incomplete")).toBe(
      "Incomplete form",
    );
    expect(labelOpsOpenBankingAttentionReason("add_scope_miss")).toBe(
      "Extra type form",
    );
    expect(labelOpsOpenBankingAttentionReason("stale_bookings")).toBe(
      "Stale bookings",
    );
    expect(labelOpsOpenBankingAttentionReason("reauth_soon")).toBe(
      "Reauth soon",
    );
    expect(buildOpsTenantSupportPath("hh-1")).toBe(
      "/ops/search/hh-1?tab=support",
    );
    expect(
      formatOpsOpenBankingAttentionMeta({
        householdName: "Bang's Household",
        linkedCount: 15,
      }),
    ).toBe("Bang's Household · 15 linked");
  });
});

describe("bucketOpsOpenBankingLastError", () => {
  it("maps known last_error text without leaking identifiers", () => {
    expect(bucketOpsOpenBankingLastError(BANK_AIS_CONSENT_INCOMPLETE)).toBe(
      "consent_incomplete",
    );
    expect(
      bucketOpsOpenBankingLastError("Consent expired — reconnect your bank"),
    ).toBe("consent_expired");
    expect(
      bucketOpsOpenBankingLastError("Link this bank to a cash account first"),
    ).toBe("unmapped");
    expect(
      bucketOpsOpenBankingLastError(
        "This bank account is mapped onto a depot. Reassign it to a cash account to load Istwerte.",
      ),
    ).toBe("host_mismatch");
    expect(bucketOpsOpenBankingLastError("FINAPI_HTTP_503")).toBe("vendor");
    expect(
      bucketOpsOpenBankingLastError(bankAisAddScopePendingMarker("card")),
    ).toBe("add_scope");
    expect(bucketOpsOpenBankingLastError("mystery")).toBe("other");
  });
});

describe("buildOpsOpenBankingCaptainPlaybook", () => {
  it("tells ops an extra type missed the Giro login without naming the bank", () => {
    const playbook = buildOpsOpenBankingCaptainPlaybook({
      primaryReason: "add_scope_miss",
      addScopeMissCount: 1,
      linkedCount: 7,
    });
    expect(playbook?.headline).toMatch(/extra bank type/i);
    expect(playbook?.steps.join(" ")).toMatch(
      /Giro on this tenant stays linked/i,
    );
    expect(playbook?.steps.join(" ")).toMatch(/new bank form/i);
    expect(playbook?.steps.join(" ")).not.toMatch(/finAPI|IBAN|VR Bank/i);
    expect(playbook?.selfHealingLikely).toBe(false);
  });

  it("tells ops an incomplete form is not a broken live login", () => {
    const playbook = buildOpsOpenBankingCaptainPlaybook({
      primaryReason: "consent_incomplete",
      incompleteCount: 1,
      linkedCount: 15,
    });
    expect(playbook?.headline).toMatch(/never finished/i);
    expect(playbook?.steps.join(" ")).toMatch(/15 logins are already linked/i);
    expect(playbook?.selfHealingLikely).toBe(true);
  });

  it("asks the captain to Holen on a live error", () => {
    const playbook = buildOpsOpenBankingCaptainPlaybook({
      primaryReason: "error",
      errorCount: 1,
      linkedCount: 14,
      errorBucket: "vendor",
    });
    expect(playbook?.headline).toMatch(/live bank login/i);
    expect(playbook?.steps.join(" ")).toMatch(/Holen/i);
    expect(playbook?.steps.join(" ")).toMatch(/Never request bank passwords/i);
    expect(
      compactOpsOpenBankingPlaybookSteps(playbook?.steps ?? []).join(" "),
    ).toMatch(/Holen/);
  });
});
