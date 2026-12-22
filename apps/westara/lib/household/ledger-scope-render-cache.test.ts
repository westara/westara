import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * React `cache` as the RSC server runs it: one memo per request (Flight keeps
 * it in an AsyncLocalStorage), keyed per argument (strings by value, objects
 * by identity). With no request (route handlers, server actions, cron) there
 * is no memo: a plain call.
 */
const render = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  const RESULT = Symbol("result");
  const requestStorage = new AsyncLocalStorage<Map<unknown, unknown>>();
  return {
    cache<Args extends unknown[], R>(fn: (...args: Args) => R) {
      return (...args: Args): R => {
        const store = requestStorage.getStore();
        if (!store) return fn(...args);
        let node = store.get(fn) as Map<unknown, unknown> | undefined;
        if (!node) {
          node = new Map();
          store.set(fn, node);
        }
        for (const arg of args) {
          let next = node.get(arg) as Map<unknown, unknown> | undefined;
          if (!next) {
            next = new Map();
            node.set(arg, next);
          }
          node = next;
        }
        if (!node.has(RESULT)) node.set(RESULT, fn(...args));
        return node.get(RESULT) as R;
      };
    },
    /** One RSC request (a page render). */
    inRender<T>(run: () => Promise<T>): Promise<T> {
      return requestStorage.run(new Map(), run);
    },
  };
});

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  cache: render.cache,
}));

vi.mock("@/lib/entitlements/household", () => ({
  getHouseholdForDataScope: vi.fn(),
}));

vi.mock("@/lib/household/members", () => ({
  listHouseholdMemberUserIds: vi.fn(),
}));

import {
  getHouseholdForDataScope,
  type PrimaryHousehold,
} from "@/lib/entitlements/household";
import { resolveHouseholdLedgerScope } from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { listHouseholdMemberUserIds } from "@/lib/household/members";

const OWNER = "user-owner";
const MEMBER = "user-member";
const OTHER = "user-other";
const NEWCOMER = "user-new";

const FAMILY: PrimaryHousehold = {
  id: "hh-family",
  name: "Family",
  ownerId: OWNER,
  role: "owner",
};

/** Membership rows as the two reads see them; tests write here mid-request. */
const rows = {
  household: new Map<string, PrimaryHousehold>(),
  members: new Map<string, string[]>(),
};

const householdRead = vi.mocked(getHouseholdForDataScope);
const memberRead = vi.mocked(listHouseholdMemberUserIds);

/** Owner and member share the family; everyone else has no household. */
beforeEach(() => {
  rows.household.clear();
  rows.members.clear();
  rows.household.set(OWNER, FAMILY);
  rows.household.set(MEMBER, { ...FAMILY, role: "member" });
  rows.members.set(FAMILY.id, [OWNER, MEMBER]);
  householdRead.mockReset();
  memberRead.mockReset();
  householdRead.mockImplementation(
    async (userId) => rows.household.get(userId) ?? null,
  );
  memberRead.mockImplementation(async (householdId) => [
    ...(rows.members.get(householdId) ?? []),
  ]);
});

function ownHousehold(userId: string, id: string): void {
  rows.household.set(userId, {
    id,
    name: "Own",
    ownerId: userId,
    role: "owner",
  });
  rows.members.set(id, [userId]);
}

describe("resolveHouseholdLedgerScope: one membership read per render", () => {
  it("reads the household and its members once for ~20 resolutions", async () => {
    const filters: HouseholdPersonFilter[] = [
      { kind: "all" },
      { kind: "me" },
      { kind: "person", userId: MEMBER },
    ];

    const scopes = await render.inRender(async () => {
      const burst = await Promise.all(
        Array.from({ length: 20 }, (_, i) =>
          resolveHouseholdLedgerScope(OWNER, filters[i % filters.length]),
        ),
      );
      const afterBurst = await resolveHouseholdLedgerScope(OWNER);
      return [...burst, afterBurst];
    });

    expect(householdRead).toHaveBeenCalledTimes(1);
    expect(householdRead).toHaveBeenCalledWith(OWNER);
    expect(memberRead).toHaveBeenCalledTimes(1);
    expect(memberRead).toHaveBeenCalledWith(FAMILY.id);

    // The filter is applied per call, not taken from the shared read.
    expect(scopes[0]?.filterUserIds).toEqual([OWNER, MEMBER]);
    expect(scopes[1]?.filterUserIds).toEqual([OWNER]);
    expect(scopes[2]?.filterUserIds).toEqual([MEMBER]);
    expect(scopes[2]?.writeUserId).toBe(MEMBER);
    expect(scopes.at(-1)?.filterUserIds).toEqual([OWNER, MEMBER]);
    expect(scopes.every((scope) => scope.householdId === FAMILY.id)).toBe(true);
  });

  it("gives every scope its own member list", async () => {
    await render.inRender(async () => {
      const first = await resolveHouseholdLedgerScope(OWNER);
      const second = await resolveHouseholdLedgerScope(OWNER);
      expect(first.memberUserIds).not.toBe(second.memberUserIds);

      first.memberUserIds.push("user-intruder");
      expect(second.memberUserIds).toEqual([OWNER, MEMBER]);
      const third = await resolveHouseholdLedgerScope(OWNER);
      expect(third.memberUserIds).toEqual([OWNER, MEMBER]);
    });
    expect(householdRead).toHaveBeenCalledTimes(1);
  });

  it("keys on the actor: two captains in one render get their own roles", async () => {
    const [ownerScope, memberScope] = await render.inRender(() =>
      Promise.all([
        resolveHouseholdLedgerScope(OWNER),
        resolveHouseholdLedgerScope(MEMBER),
      ]),
    );

    expect(householdRead.mock.calls.map(([userId]) => userId).sort()).toEqual([
      MEMBER,
      OWNER,
    ]);
    expect(ownerScope.role).toBe("owner");
    expect(ownerScope.isInvitedMember).toBe(false);
    expect(memberScope.role).toBe("member");
    expect(memberScope.isInvitedMember).toBe(true);
    expect(memberScope.writeUserId).toBe(MEMBER);
  });

  it("never reuses membership across requests or users", async () => {
    ownHousehold(OTHER, "hh-other");

    const [familyScopes, otherScopes] = await Promise.all([
      render.inRender(() =>
        Promise.all([
          resolveHouseholdLedgerScope(OWNER),
          resolveHouseholdLedgerScope(OWNER),
        ]),
      ),
      render.inRender(() =>
        Promise.all([
          resolveHouseholdLedgerScope(OTHER),
          resolveHouseholdLedgerScope(OTHER),
        ]),
      ),
    ]);

    expect(familyScopes.map((scope) => scope.filterUserIds)).toEqual([
      [OWNER, MEMBER],
      [OWNER, MEMBER],
    ]);
    expect(otherScopes.map((scope) => scope.filterUserIds)).toEqual([
      [OTHER],
      [OTHER],
    ]);
    expect(householdRead).toHaveBeenCalledTimes(2);

    // The next request for the same captain reads again.
    await render.inRender(() => resolveHouseholdLedgerScope(OWNER));
    expect(householdRead).toHaveBeenCalledTimes(3);
  });
});

describe("resolveHouseholdLedgerScope: membership writes read fresh", () => {
  it("reads fresh outside a render: a route handler sees its own leave", async () => {
    // Settings API route (no RSC request): the member leaves the family.
    const before = await resolveHouseholdLedgerScope(MEMBER);
    expect(before.filterUserIds).toEqual([OWNER, MEMBER]);

    rows.household.delete(MEMBER);
    rows.members.set(FAMILY.id, [OWNER]);
    ownHousehold(MEMBER, "hh-restored");

    const after = await resolveHouseholdLedgerScope(MEMBER);
    expect(after.householdId).toBe("hh-restored");
    expect(after.filterUserIds).toEqual([MEMBER]);
    expect(after.memberUserIds).not.toContain(OWNER);
    expect(householdRead).toHaveBeenCalledTimes(2);
  });

  it("reads fresh outside a render: an owner's removal shows on the next read", async () => {
    const before = await resolveHouseholdLedgerScope(OWNER);
    expect(before.filterUserIds).toEqual([OWNER, MEMBER]);

    rows.members.set(FAMILY.id, [OWNER]);

    const after = await resolveHouseholdLedgerScope(OWNER);
    expect(after.filterUserIds).toEqual([OWNER]);
    expect(memberRead).toHaveBeenCalledTimes(2);
  });

  it("does not reuse a no-household answer: the day-0 bootstrap shows in the same render", async () => {
    const scopes = await render.inRender(async () => {
      // The page resolves before the captain layout's day-0 write.
      const early = await resolveHouseholdLedgerScope(NEWCOMER);
      ownHousehold(NEWCOMER, "hh-new");
      const afterWrite = await resolveHouseholdLedgerScope(NEWCOMER);
      const later = await resolveHouseholdLedgerScope(NEWCOMER);
      return { early, afterWrite, later };
    });

    expect(scopes.early.householdId).toBeNull();
    expect(scopes.early.filterUserIds).toEqual([NEWCOMER]);
    expect(scopes.afterWrite.householdId).toBe("hh-new");
    expect(scopes.later.householdId).toBe("hh-new");
    // Once a household is found, the rest of the render shares it.
    expect(householdRead).toHaveBeenCalledTimes(2);
  });

  it("a read after the bootstrap never takes an in-flight answer from before it", async () => {
    let answerFromBeforeWrite: (value: null) => void = () => {};
    householdRead.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answerFromBeforeWrite = resolve;
        }),
    );

    const afterWrite = await render.inRender(async () => {
      // Page and layout render in parallel: the page's read is still open
      // when the layout bootstraps and then resolves its own scope.
      const pageRead = resolveHouseholdLedgerScope(NEWCOMER);
      ownHousehold(NEWCOMER, "hh-new");
      const layoutRead = resolveHouseholdLedgerScope(NEWCOMER);
      answerFromBeforeWrite(null);
      expect((await pageRead).householdId).toBeNull();
      return layoutRead;
    });

    expect(afterWrite.householdId).toBe("hh-new");
  });

  it("does not keep a failed read for the rest of the render", async () => {
    householdRead.mockRejectedValueOnce(new Error("connection reset"));

    await render.inRender(async () => {
      await expect(resolveHouseholdLedgerScope(OWNER)).rejects.toThrow(
        "connection reset",
      );
      const retry = await resolveHouseholdLedgerScope(OWNER);
      expect(retry.householdId).toBe(FAMILY.id);
      await resolveHouseholdLedgerScope(OWNER);
    });

    expect(householdRead).toHaveBeenCalledTimes(2);
  });
});
