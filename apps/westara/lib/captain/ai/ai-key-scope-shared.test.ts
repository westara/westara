import { describe, expect, it, vi } from "vitest";

import {
  chooseXaiKeyForScope,
  type StoredThreadScope,
  scopeIncludesOtherMembers,
  storedThreadScope,
  threadHistoryRequiresHouseholdScope,
} from "@/lib/captain/ai/ai-key-scope-shared";

// Synthetic fixtures only (L-33): fake ids and fake keys.
const MARA = "user-mara";
const TOM = "user-tom";
const BYOK = "xai-test-byok-mara";
const PLATFORM = "xai-test-platform";

describe("scopeIncludesOtherMembers", () => {
  it.each([
    { name: "own only", ids: [MARA], expected: false },
    { name: "empty", ids: [], expected: false },
    { name: "null list", ids: null, expected: false },
    { name: "household all", ids: [MARA, TOM], expected: true },
    { name: "partner only", ids: [TOM], expected: true },
  ])("$name → $expected", ({ ids, expected }) => {
    expect(
      scopeIncludesOtherMembers({ actorUserId: MARA, filterUserIds: ids }),
    ).toBe(expected);
  });

  it("fails closed when the actor id is missing", () => {
    expect(
      scopeIncludesOtherMembers({ actorUserId: "", filterUserIds: [MARA] }),
    ).toBe(true);
  });
});

describe("chooseXaiKeyForScope", () => {
  it.each([
    // own-only scope keeps BYOK → platform → none
    {
      byok: BYOK,
      allowed: true,
      other: false,
      expected: { kind: "user", apiKey: BYOK },
    },
    {
      byok: BYOK,
      allowed: false,
      other: false,
      expected: { kind: "user", apiKey: BYOK },
    },
    {
      byok: null,
      allowed: true,
      other: false,
      expected: { kind: "env", apiKey: PLATFORM },
    },
    {
      byok: null,
      allowed: false,
      other: false,
      expected: { kind: "none", reason: "no_key" },
    },
    // multi-member scope: platform or nothing, never BYOK
    {
      byok: BYOK,
      allowed: true,
      other: true,
      expected: { kind: "env", apiKey: PLATFORM },
    },
    {
      byok: BYOK,
      allowed: false,
      other: true,
      expected: { kind: "none", reason: "byok_household_scope" },
    },
    {
      byok: null,
      allowed: true,
      other: true,
      expected: { kind: "env", apiKey: PLATFORM },
    },
    {
      byok: null,
      allowed: false,
      other: true,
      expected: { kind: "none", reason: "no_key" },
    },
  ])("byok=$byok allowed=$allowed other=$other", (row) => {
    expect(
      chooseXaiKeyForScope({
        byokKey: row.byok,
        platformAllowed: row.allowed,
        platformKey: PLATFORM,
        includesOtherMembers: row.other,
      }),
    ).toEqual(row.expected);
  });

  it("never returns the BYOK key when the scope includes other members", () => {
    for (const platformAllowed of [true, false]) {
      for (const platformKey of [PLATFORM, null, "", "  "]) {
        const choice = chooseXaiKeyForScope({
          byokKey: BYOK,
          platformAllowed,
          platformKey,
          includesOtherMembers: true,
        });
        expect(choice.kind).not.toBe("user");
        if (choice.kind !== "none") expect(choice.apiKey).not.toBe(BYOK);
      }
    }
  });

  it("treats a blank platform key as missing", () => {
    expect(
      chooseXaiKeyForScope({
        byokKey: null,
        platformAllowed: true,
        platformKey: "  ",
        includesOtherMembers: true,
      }),
    ).toEqual({ kind: "none", reason: "no_key" });
  });
});

describe("storedThreadScope", () => {
  it.each([
    { name: "no thread", messages: null, expected: "none" },
    { name: "empty thread", messages: [], expected: "none" },
    {
      name: "own-scope thread",
      messages: [{ householdScope: false }, { householdScope: false }],
      expected: "own",
    },
    {
      name: "one household turn",
      messages: [{ householdScope: false }, { householdScope: true }],
      expected: "household",
    },
    { name: "pre-P0 thread", messages: [{}, {}], expected: "unmarked" },
    {
      name: "mixed marker and legacy",
      messages: [{ householdScope: false }, {}],
      expected: "unmarked",
    },
    {
      name: "household wins over legacy",
      messages: [{}, { householdScope: true }],
      expected: "household",
    },
  ] as const)("$name → $expected", ({ messages, expected }) => {
    expect(storedThreadScope(messages)).toBe(expected);
  });
});

describe("threadHistoryRequiresHouseholdScope (S2-1, S2-2)", () => {
  const run = (
    thread: StoredThreadScope,
    requestHasPriorAssistantTurns: boolean,
    others: boolean,
  ) => {
    const actorHasOtherPeople = vi.fn(async () => others);
    return threadHistoryRequiresHouseholdScope({
      thread,
      requestHasPriorAssistantTurns,
      actorHasOtherPeople,
    }).then((result) => ({ result, actorHasOtherPeople }));
  };

  it.each([
    // thread, prior assistant turns in request, actor has others → expected
    ["household", false, false, true],
    ["own", true, true, false],
    ["none", false, true, false],
    ["none", true, false, true],
    ["unmarked", true, true, true],
    ["unmarked", false, true, true],
    ["unmarked", true, false, false],
  ] as const)(
    "%s / prior turns %s / others %s → %s",
    async (thread, prior, others, expected) => {
      const { result } = await run(thread, prior, others);
      expect(result).toBe(expected);
    },
  );

  it("asks the household/joint lookup only for unmarked threads", async () => {
    for (const thread of ["household", "own", "none"] as const) {
      const { actorHasOtherPeople } = await run(thread, true, true);
      expect(actorHasOtherPeople).not.toHaveBeenCalled();
    }
    const { actorHasOtherPeople } = await run("unmarked", false, true);
    expect(actorHasOtherPeople).toHaveBeenCalledTimes(1);
  });
});
