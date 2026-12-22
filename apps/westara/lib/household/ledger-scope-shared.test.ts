import { describe, expect, it } from "vitest";

import {
  applyHouseholdPersonSearchParams,
  canWriteHouseholdLedgerRow,
  firstPersonSearchParam,
  householdPersonWriteFilter,
  parseHouseholdPersonFilter,
  resolveLedgerFilterUserIds,
  resolveLedgerWriteUserId,
  serializeHouseholdPersonFilter,
  withHouseholdPersonQuery,
} from "@/lib/household/ledger-scope-shared";

const owner = "user-owner";
const admin = "user-admin";
const member = "user-member";
const viewer = "user-viewer";
const stranger = "user-stranger";
const members = [owner, admin, member, viewer];

describe("parseHouseholdPersonFilter", () => {
  it("defaults to All", () => {
    expect(parseHouseholdPersonFilter(null)).toEqual({ kind: "all" });
    expect(parseHouseholdPersonFilter("")).toEqual({ kind: "all" });
    expect(parseHouseholdPersonFilter("ALL")).toEqual({ kind: "all" });
    expect(parseHouseholdPersonFilter("nope")).toEqual({ kind: "all" });
  });

  it("parses Me and a person uuid", () => {
    expect(parseHouseholdPersonFilter("me")).toEqual({ kind: "me" });
    expect(
      parseHouseholdPersonFilter("3f0c2d1a-8b47-4e9f-a123-9c8b7a6d5e4f"),
    ).toEqual({
      kind: "person",
      userId: "3f0c2d1a-8b47-4e9f-a123-9c8b7a6d5e4f",
    });
  });

  it("round-trips serialize", () => {
    expect(serializeHouseholdPersonFilter({ kind: "me" })).toBe("me");
    expect(serializeHouseholdPersonFilter({ kind: "all" })).toBe("all");
    expect(
      serializeHouseholdPersonFilter({ kind: "person", userId: owner }),
    ).toBe(owner);
  });
});

describe("applyHouseholdPersonSearchParams", () => {
  it("writes person and drops accountId on every switch", () => {
    expect(
      applyHouseholdPersonSearchParams(
        "year=2026&month=all&accountId=550e8400-e29b-41d4-a716-446655440000",
        "me",
      ),
    ).toBe("year=2026&month=all&person=me");
    expect(
      applyHouseholdPersonSearchParams(
        "year=2026&month=all&accountId=not-a-uuid&person=me",
        "all",
      ),
    ).toBe("year=2026&month=all");
  });
});

describe("withHouseholdPersonQuery", () => {
  it("omits All and appends me/person onto an API path", () => {
    expect(withHouseholdPersonQuery("/api/fleet/holdings", null)).toBe(
      "/api/fleet/holdings",
    );
    expect(withHouseholdPersonQuery("/api/fleet/holdings", "me")).toBe(
      "/api/fleet/holdings?person=me",
    );
    expect(
      withHouseholdPersonQuery("/api/budget/transactions?year=2026", "me"),
    ).toBe("/api/budget/transactions?year=2026&person=me");
  });
});

describe("resolveLedgerFilterUserIds", () => {
  it("returns the actor for solo shells", () => {
    expect(
      resolveLedgerFilterUserIds({
        actorUserId: owner,
        memberUserIds: [],
        filter: { kind: "all" },
      }),
    ).toEqual([owner]);
  });

  it("filters Me / person / All for a seated member", () => {
    expect(
      resolveLedgerFilterUserIds({
        actorUserId: member,
        memberUserIds: members,
        filter: { kind: "me" },
      }),
    ).toEqual([member]);
    expect(
      resolveLedgerFilterUserIds({
        actorUserId: member,
        memberUserIds: members,
        filter: { kind: "all" },
      }),
    ).toEqual(members);
    expect(
      resolveLedgerFilterUserIds({
        actorUserId: owner,
        memberUserIds: members,
        filter: { kind: "person", userId: member },
      }),
    ).toEqual([member]);
  });

  it("returns empty for a non-member (no leak)", () => {
    expect(
      resolveLedgerFilterUserIds({
        actorUserId: stranger,
        memberUserIds: members,
        filter: { kind: "all" },
      }),
    ).toEqual([]);
    expect(
      resolveLedgerFilterUserIds({
        actorUserId: stranger,
        memberUserIds: members,
        filter: { kind: "person", userId: owner },
      }),
    ).toEqual([]);
  });

  it("returns empty when the person is not in the household", () => {
    expect(
      resolveLedgerFilterUserIds({
        actorUserId: owner,
        memberUserIds: members,
        filter: { kind: "person", userId: stranger },
      }),
    ).toEqual([]);
  });
});

describe("resolveLedgerWriteUserId", () => {
  it("blocks viewers", () => {
    expect(
      resolveLedgerWriteUserId({
        actorUserId: viewer,
        actorRole: "viewer",
        memberUserIds: members,
        filter: { kind: "all" },
      }),
    ).toBeNull();
  });

  it("lets a member write only as themselves", () => {
    expect(
      resolveLedgerWriteUserId({
        actorUserId: member,
        actorRole: "member",
        memberUserIds: members,
        filter: { kind: "all" },
      }),
    ).toBe(member);
    expect(
      resolveLedgerWriteUserId({
        actorUserId: member,
        actorRole: "member",
        memberUserIds: members,
        filter: { kind: "person", userId: owner },
      }),
    ).toBeNull();
  });

  it("lets admin/owner write another member only when filter is that person", () => {
    expect(
      resolveLedgerWriteUserId({
        actorUserId: owner,
        actorRole: "owner",
        memberUserIds: members,
        filter: { kind: "all" },
      }),
    ).toBe(owner);
    expect(
      resolveLedgerWriteUserId({
        actorUserId: admin,
        actorRole: "admin",
        memberUserIds: members,
        filter: { kind: "person", userId: member },
      }),
    ).toBe(member);
  });
});

describe("canWriteHouseholdLedgerRow", () => {
  it("lets a member edit own rows on Me or All", () => {
    expect(
      canWriteHouseholdLedgerRow({
        actorUserId: member,
        actorRole: "member",
        rowUserId: member,
        filter: { kind: "all" },
      }),
    ).toBe(true);
    expect(
      canWriteHouseholdLedgerRow({
        actorUserId: member,
        actorRole: "member",
        rowUserId: owner,
        filter: { kind: "all" },
      }),
    ).toBe(false);
  });

  it("lets owner Holen a member book when the write filter is that person, not All", () => {
    expect(householdPersonWriteFilter(member)).toEqual({
      kind: "person",
      userId: member,
    });
    expect(
      canWriteHouseholdLedgerRow({
        actorUserId: owner,
        actorRole: "owner",
        rowUserId: member,
        filter: householdPersonWriteFilter(member),
      }),
    ).toBe(true);
    expect(
      canWriteHouseholdLedgerRow({
        actorUserId: owner,
        actorRole: "owner",
        rowUserId: member,
        filter: { kind: "all" },
      }),
    ).toBe(false);
  });

  it("lets admin edit another person's row only with that person filter", () => {
    expect(
      canWriteHouseholdLedgerRow({
        actorUserId: admin,
        actorRole: "admin",
        rowUserId: member,
        filter: { kind: "all" },
      }),
    ).toBe(false);
    expect(
      canWriteHouseholdLedgerRow({
        actorUserId: admin,
        actorRole: "admin",
        rowUserId: member,
        filter: { kind: "person", userId: member },
      }),
    ).toBe(true);
  });

  it("blocks viewers on every row", () => {
    expect(
      canWriteHouseholdLedgerRow({
        actorUserId: viewer,
        actorRole: "viewer",
        rowUserId: viewer,
        filter: { kind: "me" },
      }),
    ).toBe(false);
  });
});

describe("firstPersonSearchParam (2026-12-22)", () => {
  it("takes the first of a repeated ?person= instead of crashing", () => {
    expect(firstPersonSearchParam(["me", "me"])).toBe("me");
    expect(firstPersonSearchParam("me")).toBe("me");
    expect(firstPersonSearchParam(undefined)).toBeUndefined();
    expect(firstPersonSearchParam([])).toBeUndefined();
  });
});
