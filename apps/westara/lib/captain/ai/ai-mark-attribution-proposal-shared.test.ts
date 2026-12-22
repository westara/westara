import { describe, expect, it } from "vitest";

import {
  canShowActionProposalConfirm,
  isConfirmableMarkAttributionProposal,
} from "@/lib/captain/ai/ai-action-proposal-shared";
import {
  buildMarkAttributionProposalFromIntent,
  type MarkAttributionCandidate,
  markAttributionFromIntent,
} from "@/lib/captain/ai/ai-mark-attribution-proposal-shared";
import {
  actorAiScope,
  canEmitAiWriteProposals,
  householdAiScope,
} from "@/lib/captain/ai/ai-scope-shared";

const GIRO: MarkAttributionCandidate = {
  id: "acc-giro",
  name: "Giro",
  attribution: "unassigned",
};

const DEPOT: MarkAttributionCandidate = {
  id: "acc-depot",
  name: "Depot",
  attribution: "mine",
};

describe("markAttributionFromIntent", () => {
  it("reads a clear mark-as-joint ask", () => {
    expect(markAttributionFromIntent("Mark Giro as joint")).toBe("joint");
    expect(markAttributionFromIntent("Kennzeichne Giro als gemeinsam")).toBe(
      "joint",
    );
  });

  it("stays silent without a mark verb or with mixed labels", () => {
    expect(markAttributionFromIntent("How much did Giro spend?")).toBeNull();
    expect(
      markAttributionFromIntent("Mark Giro as joint and partner"),
    ).toBeNull();
  });
});

describe("buildMarkAttributionProposalFromIntent", () => {
  it("proposes the unique named account current → target", () => {
    const view = buildMarkAttributionProposalFromIntent({
      text: "Mark Giro as joint",
      accounts: [GIRO, DEPOT],
    });
    expect(view).not.toBeNull();
    if (!view) return;
    expect(isConfirmableMarkAttributionProposal(view.proposal)).toBe(true);
    expect(view.proposal.payload).toEqual({
      accountId: "acc-giro",
      attribution: "joint",
    });
    expect(view.proposal.preview.from).toBe("unassigned");
    expect(view.proposal.preview.to).toBe("joint");
    expect(view.proposal.applyPath).toBe("/api/settings/accounts/acc-giro");
    expect(JSON.stringify(view.proposal.payload)).not.toMatch(/user_id|userId/);
    expect(canShowActionProposalConfirm(view.proposal, false)).toBe(true);
  });

  it("hides Confirm for viewers", () => {
    const view = buildMarkAttributionProposalFromIntent({
      text: "Mark Giro as joint",
      accounts: [GIRO],
    });
    expect(view).not.toBeNull();
    if (!view) return;
    const viewer = actorAiScope("user-viewer", "en", { isReadOnly: true });
    expect(canShowActionProposalConfirm(view.proposal, viewer.isReadOnly)).toBe(
      false,
    );
  });

  it("does not emit when canEmit is false (All / no write)", () => {
    const all = householdAiScope({
      actorUserId: "user-owner",
      memberUserIds: ["user-owner", "user-member"],
      filter: { kind: "all" },
      role: "owner",
    });
    expect(canEmitAiWriteProposals(all)).toBe(false);
    expect(
      buildMarkAttributionProposalFromIntent({
        text: "Mark Giro as joint",
        accounts: [GIRO],
        canEmit: canEmitAiWriteProposals(all),
      }),
    ).toBeNull();
  });

  it("does not emit for a member viewing another person", () => {
    const person = householdAiScope({
      actorUserId: "user-member",
      memberUserIds: ["user-owner", "user-member"],
      filter: { kind: "person", userId: "user-owner" },
      role: "member",
    });
    expect(canEmitAiWriteProposals(person)).toBe(false);
    expect(
      buildMarkAttributionProposalFromIntent({
        text: "Mark Giro as joint",
        accounts: [GIRO],
        canEmit: canEmitAiWriteProposals(person),
      }),
    ).toBeNull();
  });

  it("lets admin/owner emit when the person filter is that member", () => {
    const person = householdAiScope({
      actorUserId: "user-owner",
      memberUserIds: ["user-owner", "user-member"],
      filter: { kind: "person", userId: "user-member" },
      role: "owner",
    });
    expect(canEmitAiWriteProposals(person)).toBe(true);
    expect(
      buildMarkAttributionProposalFromIntent({
        text: "Mark Giro as joint",
        accounts: [GIRO],
        canEmit: canEmitAiWriteProposals(person),
      }),
    ).not.toBeNull();
  });

  it("stays silent when two unlabeled accounts are unnamed", () => {
    expect(
      buildMarkAttributionProposalFromIntent({
        text: "Mark this as joint",
        accounts: [
          GIRO,
          { id: "acc-2", name: "Spar", attribution: "unassigned" },
        ],
      }),
    ).toBeNull();
  });

  it("stays silent when the account already has that label", () => {
    expect(
      buildMarkAttributionProposalFromIntent({
        text: "Mark Depot as mine",
        accounts: [DEPOT],
      }),
    ).toBeNull();
  });
});
