import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  actorAiScope,
  aiAskConversationKey,
  aiScopeFromLedgerSnapshot,
  canConfirmAiProposalUnderFilter,
  canEmitAiWriteProposals,
  householdAiScope,
  householdPersonFilterFromAiScope,
  parseAiPersonParam,
} from "@/lib/captain/ai/ai-scope-shared";
import { westaraAppRoot } from "@/lib/monorepo-root";

const OWNER = "user-owner";
const MEMBER = "user-member";
const VIEWER = "user-viewer";
const STRANGER = "user-stranger";
const MEMBERS = [OWNER, MEMBER, VIEWER];

describe("parseAiPersonParam", () => {
  it("fails closed to Me when omitted", () => {
    expect(parseAiPersonParam(undefined)).toEqual({ kind: "me" });
    expect(parseAiPersonParam(null)).toEqual({ kind: "me" });
    expect(parseAiPersonParam("")).toEqual({ kind: "me" });
    expect(parseAiPersonParam("   ")).toEqual({ kind: "me" });
  });

  it("accepts Me / All / person uuid", () => {
    expect(parseAiPersonParam("me")).toEqual({ kind: "me" });
    expect(parseAiPersonParam("all")).toEqual({ kind: "all" });
    expect(parseAiPersonParam("11111111-1111-4111-8111-111111111111")).toEqual({
      kind: "person",
      userId: "11111111-1111-4111-8111-111111111111",
    });
  });
});

describe("householdAiScope", () => {
  it("Me is the actor only", () => {
    const scope = householdAiScope({
      actorUserId: MEMBER,
      memberUserIds: MEMBERS,
      filter: { kind: "me" },
      role: "member",
      locale: "de",
    });
    expect(scope.actorUserId).toBe(MEMBER);
    expect(scope.memberUserIds).toEqual(MEMBERS);
    expect(scope.filter).toBe("me");
    expect(scope.personUserId).toBeNull();
    expect(scope.filterUserIds).toEqual([MEMBER]);
    expect(scope.writeUserId).toBe(MEMBER);
    expect(scope.isReadOnly).toBe(false);
    expect(scope.locale).toBe("de");
    expect(householdPersonFilterFromAiScope(scope)).toEqual({ kind: "me" });
  });

  it("All is the entitled union", () => {
    const scope = householdAiScope({
      actorUserId: OWNER,
      memberUserIds: MEMBERS,
      filter: { kind: "all" },
      role: "owner",
    });
    expect(scope.filter).toBe("all");
    expect(scope.filterUserIds).toEqual(MEMBERS);
    expect(scope.writeUserId).toBe(OWNER);
    expect(canEmitAiWriteProposals(scope)).toBe(false);
  });

  it("person is that member only when the actor is entitled", () => {
    const scope = householdAiScope({
      actorUserId: MEMBER,
      memberUserIds: MEMBERS,
      filter: { kind: "person", userId: OWNER },
      role: "member",
    });
    expect(scope.filter).toBe("person");
    expect(scope.personUserId).toBe(OWNER);
    expect(scope.filterUserIds).toEqual([OWNER]);
    expect(scope.writeUserId).toBeNull();
    expect(canEmitAiWriteProposals(scope)).toBe(false);
  });

  it("admin/owner may write another person only when filter is that person", () => {
    const person = householdAiScope({
      actorUserId: OWNER,
      memberUserIds: MEMBERS,
      filter: { kind: "person", userId: MEMBER },
      role: "owner",
    });
    expect(person.filterUserIds).toEqual([MEMBER]);
    expect(person.writeUserId).toBe(MEMBER);
    expect(canEmitAiWriteProposals(person)).toBe(true);

    const admin = householdAiScope({
      actorUserId: OWNER,
      memberUserIds: MEMBERS,
      filter: { kind: "person", userId: MEMBER },
      role: "admin",
    });
    expect(canEmitAiWriteProposals(admin)).toBe(true);

    const all = householdAiScope({
      actorUserId: OWNER,
      memberUserIds: MEMBERS,
      filter: { kind: "all" },
      role: "owner",
    });
    expect(all.writeUserId).toBe(OWNER);
    expect(canEmitAiWriteProposals(all)).toBe(false);
  });

  it("solo All is a single-person book and still emits writes", () => {
    const scope = householdAiScope({
      actorUserId: OWNER,
      memberUserIds: [OWNER],
      filter: { kind: "all" },
      role: "owner",
    });
    expect(scope.filter).toBe("all");
    expect(scope.filterUserIds).toEqual([OWNER]);
    expect(scope.writeUserId).toBe(OWNER);
    expect(canEmitAiWriteProposals(scope)).toBe(true);
  });

  it("viewer is read-only on Me", () => {
    const scope = householdAiScope({
      actorUserId: VIEWER,
      memberUserIds: MEMBERS,
      filter: { kind: "me" },
      role: "viewer",
    });
    expect(scope.isReadOnly).toBe(true);
    expect(scope.filterUserIds).toEqual([VIEWER]);
    expect(scope.writeUserId).toBeNull();
    expect(canEmitAiWriteProposals(scope)).toBe(false);
  });

  it("non-member sees nothing", () => {
    const scope = householdAiScope({
      actorUserId: STRANGER,
      memberUserIds: MEMBERS,
      filter: { kind: "all" },
      role: "member",
    });
    expect(scope.filterUserIds).toEqual([]);
    expect(scope.writeUserId).toBeNull();
  });

  it("unknown person is empty, not a leak", () => {
    const scope = householdAiScope({
      actorUserId: OWNER,
      memberUserIds: MEMBERS,
      filter: { kind: "person", userId: STRANGER },
      role: "owner",
    });
    expect(scope.filterUserIds).toEqual([]);
    expect(scope.writeUserId).toBeNull();
  });
});

describe("actorAiScope", () => {
  it("stays actor-only for solo tests", () => {
    const scope = actorAiScope("user-1", "de");
    expect(scope.actorUserId).toBe("user-1");
    expect(scope.memberUserIds).toEqual(["user-1"]);
    expect(scope.filter).toBe("me");
    expect(scope.personUserId).toBeNull();
    expect(scope.filterUserIds).toEqual(["user-1"]);
    expect(scope.isReadOnly).toBe(false);
    expect(scope.locale).toBe("de");
  });

  it("can mark a viewer actor as read-only without widening member ids", () => {
    const viewer = actorAiScope("user-viewer", "en", { isReadOnly: true });
    expect(viewer.actorUserId).toBe("user-viewer");
    expect(viewer.memberUserIds).toEqual(["user-viewer"]);
    expect(viewer.filter).toBe("me");
    expect(viewer.isReadOnly).toBe(true);
    expect(viewer.writeUserId).toBeNull();
    expect(viewer.role).toBe("viewer");
  });

  it("maps unknown locales to en", () => {
    // "el" is a supported UI locale since locale-aware AI text; use one outside the allowlist.
    expect(actorAiScope("user-1", "xx").locale).toBe("en");
    expect(actorAiScope("user-1", null).locale).toBe("en");
  });
});

describe("canConfirmAiProposalUnderFilter", () => {
  it("hides Confirm for viewers", () => {
    expect(
      canConfirmAiProposalUnderFilter({
        isReadOnly: true,
        actorRole: "viewer",
        actorUserId: VIEWER,
        filter: { kind: "me" },
      }),
    ).toBe(false);
  });

  it("member cannot Confirm another person's rows", () => {
    expect(
      canConfirmAiProposalUnderFilter({
        isReadOnly: false,
        actorRole: "member",
        actorUserId: MEMBER,
        filter: { kind: "person", userId: OWNER },
      }),
    ).toBe(false);
    expect(
      canConfirmAiProposalUnderFilter({
        isReadOnly: false,
        actorRole: "member",
        actorUserId: MEMBER,
        filter: { kind: "me" },
      }),
    ).toBe(true);
  });

  it("admin/owner can Confirm another person only on that person filter", () => {
    expect(
      canConfirmAiProposalUnderFilter({
        isReadOnly: false,
        actorRole: "owner",
        actorUserId: OWNER,
        filter: { kind: "person", userId: MEMBER },
      }),
    ).toBe(true);
    expect(
      canConfirmAiProposalUnderFilter({
        isReadOnly: false,
        actorRole: "admin",
        actorUserId: OWNER,
        filter: { kind: "person", userId: MEMBER },
      }),
    ).toBe(true);
    expect(
      canConfirmAiProposalUnderFilter({
        isReadOnly: false,
        actorRole: "owner",
        actorUserId: OWNER,
        filter: { kind: "me" },
      }),
    ).toBe(true);
  });

  it("solo All can Confirm; multi-person All cannot", () => {
    expect(
      canConfirmAiProposalUnderFilter({
        isReadOnly: false,
        actorRole: "owner",
        actorUserId: OWNER,
        filter: { kind: "all" },
        filterUserIds: [OWNER],
      }),
    ).toBe(true);
    expect(
      canConfirmAiProposalUnderFilter({
        isReadOnly: false,
        actorRole: "owner",
        actorUserId: OWNER,
        filter: { kind: "all" },
        entitledMemberCount: 1,
      }),
    ).toBe(true);
    expect(
      canConfirmAiProposalUnderFilter({
        isReadOnly: false,
        actorRole: "owner",
        actorUserId: OWNER,
        filter: { kind: "all" },
        filterUserIds: [OWNER, MEMBER],
      }),
    ).toBe(false);
    expect(
      canConfirmAiProposalUnderFilter({
        isReadOnly: false,
        actorRole: "owner",
        actorUserId: OWNER,
        filter: { kind: "all" },
        entitledMemberCount: 2,
      }),
    ).toBe(false);
    expect(
      canConfirmAiProposalUnderFilter({
        isReadOnly: false,
        actorRole: "owner",
        actorUserId: OWNER,
        filter: { kind: "all" },
      }),
    ).toBe(false);
  });
});

describe("aiAskConversationKey", () => {
  it("changes when the person filter or membership changes", () => {
    const me = aiAskConversationKey({
      personParam: "me",
      householdId: "hh-1",
      memberCount: 2,
    });
    const all = aiAskConversationKey({
      personParam: "all",
      householdId: "hh-1",
      memberCount: 2,
    });
    const grown = aiAskConversationKey({
      personParam: "all",
      householdId: "hh-1",
      memberCount: 3,
    });
    expect(me).not.toBe(all);
    expect(all).not.toBe(grown);
  });
});

describe("aiScopeFromLedgerSnapshot", () => {
  it("copies ledger filter + write fields without remapping owner", () => {
    const scope = aiScopeFromLedgerSnapshot(
      {
        actorUserId: MEMBER,
        memberUserIds: MEMBERS,
        filter: { kind: "person", userId: OWNER },
        filterUserIds: [OWNER],
        isReadOnly: false,
        writeUserId: null,
        role: "member",
      },
      "de",
    );
    expect(scope.actorUserId).toBe(MEMBER);
    expect(scope.filterUserIds).toEqual([OWNER]);
    expect(scope.writeUserId).toBeNull();
    expect(scope.locale).toBe("de");
  });
});

describe("AiScope modules never remap to owner", () => {
  it("does not import Phase 1b household data-scope", () => {
    const root = westaraAppRoot();
    for (const rel of [
      "lib/captain/ai/ai-scope.ts",
      "lib/captain/ai/ai-scope-shared.ts",
      "lib/captain/ai/ai-tools.ts",
      "lib/captain/ai/ai-tools-shared.ts",
      "lib/captain/ai/ai-chat-stream.ts",
      "lib/captain/ai/ai-ask-recap.ts",
      "lib/captain/ai/ai-recategorize-proposal-shared.ts",
      "lib/captain/ai/ai-recategorize-apply-shared.ts",
      "lib/captain/ai/ai-recategorize-apply-client.ts",
      "lib/captain/ai/ai-rule-proposal-shared.ts",
      "lib/captain/ai/ai-rule-apply-shared.ts",
      "lib/captain/ai/ai-rule-apply-client.ts",
      "lib/captain/ai/ai-action-proposal-apply-client.ts",
      "lib/captain/ai/ai-link-transfer-proposal-shared.ts",
      "lib/captain/ai/ai-link-transfer-apply-shared.ts",
      "lib/captain/ai/ai-link-transfer-apply-client.ts",
      "lib/captain/ai/ai-adjust-envelope-proposal-shared.ts",
      "lib/captain/ai/ai-adjust-envelope-apply-shared.ts",
      "lib/captain/ai/ai-adjust-envelope-apply-client.ts",
      "lib/captain/ai/ai-prepare-export-proposal-shared.ts",
      "lib/captain/ai/ai-prepare-export-apply-shared.ts",
      "lib/captain/ai/ai-prepare-export-apply-client.ts",
      "lib/captain/ai/ai-mark-attribution-proposal-shared.ts",
      "lib/captain/ai/ai-mark-attribution-apply-shared.ts",
      "lib/captain/ai/ai-mark-attribution-apply-client.ts",
      "lib/captain/ai/ai-cross-person-proposal-shared.test.ts",
    ]) {
      const src = readFileSync(path.join(root, rel), "utf8");
      expect(src).not.toMatch(/household\/data-scope/);
      expect(src).not.toMatch(/dataUserId\s*=/);
      expect(src).not.toMatch(/resolveHouseholdDataScope/);
      expect(src).not.toMatch(/withUserDb\(\s*other/);
    }
  });

  it("wires ai-scope.ts to the ledger helper, not an actor-only stub", () => {
    const src = readFileSync(
      path.join(westaraAppRoot(), "lib/captain/ai/ai-scope.ts"),
      "utf8",
    );
    expect(src).toMatch(/resolveHouseholdLedgerScope/);
    expect(src).toMatch(/aiScopeFromLedgerSnapshot/);
    expect(src).not.toMatch(/actorAiScope/);
  });
});
