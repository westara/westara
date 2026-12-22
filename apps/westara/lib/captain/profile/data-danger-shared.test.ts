import { describe, expect, it } from "vitest";

import {
  CLEAR_BUDGET_CONFIRM_PHRASE,
  CLEAR_PORTFOLIO_CONFIRM_PHRASE,
  canActorClearOwnCaptainData,
  DELETE_ACCOUNT_CONFIRM_PHRASE,
  phraseMatchesClearBudget,
  phraseMatchesClearPortfolio,
  phraseMatchesDeleteAccount,
  shouldShowHouseholdDisband,
} from "./data-danger-shared";

describe("data-danger-shared confirm phrases", () => {
  it("matches exact budget phrase", () => {
    expect(phraseMatchesClearBudget(CLEAR_BUDGET_CONFIRM_PHRASE)).toBe(true);
    expect(phraseMatchesClearBudget(`  ${CLEAR_BUDGET_CONFIRM_PHRASE}  `)).toBe(
      true,
    );
    expect(phraseMatchesClearBudget("clear budget")).toBe(false);
    expect(phraseMatchesClearBudget("CLEAR")).toBe(false);
  });

  it("matches exact portfolio phrase", () => {
    expect(phraseMatchesClearPortfolio(CLEAR_PORTFOLIO_CONFIRM_PHRASE)).toBe(
      true,
    );
    expect(phraseMatchesClearPortfolio("CLEAR PORTFOLIO ")).toBe(true);
    expect(phraseMatchesClearPortfolio("clear portfolio")).toBe(false);
  });

  it("matches exact account delete phrase", () => {
    expect(phraseMatchesDeleteAccount(DELETE_ACCOUNT_CONFIRM_PHRASE)).toBe(
      true,
    );
    expect(phraseMatchesDeleteAccount("delete")).toBe(false);
    expect(phraseMatchesDeleteAccount("DELETE ")).toBe(true);
  });
});

describe("shouldShowHouseholdDisband", () => {
  it("hides for pure solo owners", () => {
    expect(
      shouldShowHouseholdDisband({
        isOwner: true,
        memberCount: 1,
        pendingInviteCount: 0,
      }),
    ).toBe(false);
  });

  it("shows when other members exist", () => {
    expect(
      shouldShowHouseholdDisband({
        isOwner: true,
        memberCount: 2,
        pendingInviteCount: 0,
      }),
    ).toBe(true);
  });

  it("shows when invites are pending", () => {
    expect(
      shouldShowHouseholdDisband({
        isOwner: true,
        memberCount: 1,
        pendingInviteCount: 1,
      }),
    ).toBe(true);
  });

  it("hides for non-owners", () => {
    expect(
      shouldShowHouseholdDisband({
        isOwner: false,
        memberCount: 3,
        pendingInviteCount: 2,
      }),
    ).toBe(false);
  });
});

describe("canActorClearOwnCaptainData", () => {
  it("allows owners and solo captains", () => {
    expect(canActorClearOwnCaptainData({ isInvitedMember: false })).toBe(true);
  });

  it("blocks invited members viewing owner data scope", () => {
    expect(canActorClearOwnCaptainData({ isInvitedMember: true })).toBe(false);
  });
});
