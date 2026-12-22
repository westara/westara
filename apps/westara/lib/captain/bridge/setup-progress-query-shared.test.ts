import { describe, expect, it, vi } from "vitest";

import {
  BRIDGE_SETUP_PROGRESS_QUERY_KEY,
  bumpSetupProgressWriteGeneration,
  canCommitSetupProgressSession,
  invalidateBridgeSetupProgress,
  peekSetupProgressWriteGeneration,
  withFamilyInviteSent,
} from "./setup-progress-query-shared";

describe("setup-progress-query-shared", () => {
  it("cancels in-flight setup-progress then invalidates so hasPortfolio can refetch", async () => {
    const cancelQueries = vi.fn().mockResolvedValue(undefined);
    const invalidateQueries = vi.fn().mockResolvedValue(undefined);
    await invalidateBridgeSetupProgress({
      cancelQueries,
      invalidateQueries,
    } as never);
    expect(cancelQueries).toHaveBeenCalledWith({
      queryKey: BRIDGE_SETUP_PROGRESS_QUERY_KEY,
    });
    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: BRIDGE_SETUP_PROGRESS_QUERY_KEY,
    });
  });

  it("marks the invite step done as soon as the invite is sent", () => {
    const payload = {
      snapshot: { hasFamilyMember: false, hasPortfolio: true },
    };
    expect(withFamilyInviteSent(payload).snapshot).toEqual({
      hasFamilyMember: true,
      hasPortfolio: true,
    });
    expect(
      withFamilyInviteSent({
        snapshot: { hasFamilyMember: true },
      }),
    ).toEqual({ snapshot: { hasFamilyMember: true } });
  });

  it("rejects session writes from aborted or superseded fetches", () => {
    const startedAt = peekSetupProgressWriteGeneration();
    expect(canCommitSetupProgressSession(startedAt)).toBe(true);
    expect(
      canCommitSetupProgressSession(startedAt, {
        aborted: true,
      } as AbortSignal),
    ).toBe(false);

    bumpSetupProgressWriteGeneration();
    expect(canCommitSetupProgressSession(startedAt)).toBe(false);
    expect(
      canCommitSetupProgressSession(peekSetupProgressWriteGeneration()),
    ).toBe(true);
  });
});
