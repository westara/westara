/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  hasPendingInviteAccept,
  rememberInviteAccept,
  takeInviteAccept,
} from "@/lib/household/household-invite-accept-client";

const TOKEN = "c".repeat(64);

describe("invite accept mark", () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("finishes one join, once", () => {
    expect(hasPendingInviteAccept(TOKEN)).toBe(false);
    rememberInviteAccept(TOKEN);
    expect(hasPendingInviteAccept(TOKEN)).toBe(true);
    expect(takeInviteAccept(TOKEN)).toBe(true);
    expect(hasPendingInviteAccept(TOKEN)).toBe(false);
    expect(takeInviteAccept(TOKEN)).toBe(false);
  });

  it("never joins without a press, or a different household", () => {
    expect(takeInviteAccept(TOKEN)).toBe(false);
    rememberInviteAccept(TOKEN);
    expect(takeInviteAccept("d".repeat(64))).toBe(false);
    expect(takeInviteAccept(TOKEN)).toBe(true);
  });

  it("forgets after a day", () => {
    vi.useFakeTimers();
    rememberInviteAccept(TOKEN);
    vi.advanceTimersByTime(24 * 60 * 60 * 1000 + 1);
    expect(takeInviteAccept(TOKEN)).toBe(false);
  });

  it("stays quiet when storage is blocked or broken", () => {
    window.localStorage.setItem("westara.invite-accept", "{broken");
    expect(takeInviteAccept(TOKEN)).toBe(false);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => rememberInviteAccept(TOKEN)).not.toThrow();
  });
});
