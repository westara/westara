import { describe, expect, it, vi } from "vitest";

import {
  createSingleFlight,
  runCaptainTwoFactorConfirmFlow,
} from "./two-factor-confirm-flow-shared";
import { isCaptainTwoFactorSessionReady } from "./two-factor-shared";

const ok = { recoveryCodes: ["aaaa-bbbb", "cccc-dddd"], twoFactorGrant: "g1" };

function deps(
  overrides?: Partial<Parameters<typeof runCaptainTwoFactorConfirmFlow>[0]>,
) {
  return {
    postConfirm: vi.fn(async () => ok),
    updateSession: vi.fn(async () => ({ user: { id: "u1" } })),
    isSessionReady: (session: unknown) =>
      Boolean((session as { user?: { id?: string } } | null)?.user?.id),
    refreshSnapshot: vi.fn(async () => {}),
    ...overrides,
  };
}

describe("runCaptainTwoFactorConfirmFlow", () => {
  it("enables, refreshes the session with the grant, then reloads settings", async () => {
    const d = deps();
    const result = await runCaptainTwoFactorConfirmFlow(d);
    expect(result).toEqual({
      kind: "enabled",
      recoveryCodes: ok.recoveryCodes,
      sessionRefreshed: true,
      snapshotRefreshed: true,
    });
    expect(d.postConfirm).toHaveBeenCalledTimes(1);
    expect(d.updateSession).toHaveBeenCalledWith("g1");
    expect(d.refreshSnapshot).toHaveBeenCalledTimes(1);
  });

  it("stays enabled when the settings refetch fails with Unauthorized after a successful confirm", async () => {
    const d = deps({
      refreshSnapshot: vi.fn(async () => {
        throw new Error("Unauthorized");
      }),
    });
    const result = await runCaptainTwoFactorConfirmFlow(d);
    expect(result.kind).toBe("enabled");
    expect(result).toMatchObject({
      sessionRefreshed: true,
      snapshotRefreshed: false,
    });
  });

  it("stays enabled when the session update throws, and skips the refetch", async () => {
    const d = deps({
      updateSession: vi.fn(async () => {
        throw new Error("Unauthorized");
      }),
    });
    const result = await runCaptainTwoFactorConfirmFlow(d);
    expect(result).toMatchObject({
      kind: "enabled",
      sessionRefreshed: false,
      snapshotRefreshed: false,
    });
    expect(d.refreshSnapshot).not.toHaveBeenCalled();
  });

  it("does not treat a pre-enrolment session as ready", async () => {
    const d = deps({
      updateSession: vi.fn(async () => ({
        user: { id: "u1" },
        twoFactorEnabled: false,
        twoFactorSatisfied: true,
      })),
      isSessionReady: (session) =>
        isCaptainTwoFactorSessionReady(
          session as {
            twoFactorEnabled?: boolean;
            twoFactorSatisfied?: boolean;
          },
        ),
    });
    const result = await runCaptainTwoFactorConfirmFlow(d);
    expect(result).toMatchObject({
      kind: "enabled",
      sessionRefreshed: false,
      snapshotRefreshed: false,
    });
    expect(d.refreshSnapshot).not.toHaveBeenCalled();
  });

  it("fails only when the confirm POST fails", async () => {
    const error = new Error("Invalid authenticator code");
    const d = deps({
      postConfirm: vi.fn(async () => {
        throw error;
      }),
    });
    await expect(runCaptainTwoFactorConfirmFlow(d)).resolves.toEqual({
      kind: "failed",
      error,
    });
    expect(d.updateSession).not.toHaveBeenCalled();
  });
});

describe("createSingleFlight", () => {
  it("sends one confirm POST for a double submit and skips the second", async () => {
    let release: () => void = () => {};
    const postConfirm = vi.fn(
      () =>
        new Promise<typeof ok>((resolve) => {
          release = () => resolve(ok);
        }),
    );
    const flight =
      createSingleFlight<
        Awaited<ReturnType<typeof runCaptainTwoFactorConfirmFlow>>
      >();
    const submit = () =>
      flight(() => runCaptainTwoFactorConfirmFlow(deps({ postConfirm })));
    const first = submit();
    const second = submit();
    expect(first).not.toBeNull();
    expect(second).toBeNull();
    release();
    await expect(first).resolves.toMatchObject({ kind: "enabled" });
    expect(postConfirm).toHaveBeenCalledTimes(1);
  });

  it("allows a new submit after the previous one settled, even on failure", async () => {
    const flight = createSingleFlight<string>();
    await expect(
      flight(async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    const work = vi.fn(async () => "done");
    await expect(flight(work)).resolves.toBe("done");
    expect(work).toHaveBeenCalledTimes(1);
  });
});
