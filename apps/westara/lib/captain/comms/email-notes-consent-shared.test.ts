import { describe, expect, it } from "vitest";

import {
  buildNotesConfirmPath,
  buildNotesConfirmUrl,
  buildRfc8058UnsubscribeHeaders,
  canSendProductNotes,
  isNotesConsentToggleOn,
  isSafeNotesToken,
  parseProductNotesConsentFlag,
  resolveEmailNotesOpsDisplayState,
  shouldRecordFreshOptIn,
  shouldShowNotesPrompt,
} from "./email-notes-consent-shared";

describe("parseProductNotesConsentFlag", () => {
  it("treats only explicit true as opt-in", () => {
    expect(parseProductNotesConsentFlag(true)).toBe(true);
    expect(parseProductNotesConsentFlag(false)).toBe(false);
    expect(parseProductNotesConsentFlag(undefined)).toBe(false);
    expect(parseProductNotesConsentFlag("true")).toBe(false);
    expect(parseProductNotesConsentFlag(1)).toBe(false);
  });
});

describe("notes consent gates", () => {
  it("sends only after double opt-in", () => {
    expect(canSendProductNotes("none")).toBe(false);
    expect(canSendProductNotes("pending")).toBe(false);
    expect(canSendProductNotes("withdrawn")).toBe(false);
    expect(canSendProductNotes("confirmed")).toBe(true);
  });

  it("shows the Profile toggle on for pending and confirmed", () => {
    expect(isNotesConsentToggleOn("none")).toBe(false);
    expect(isNotesConsentToggleOn("withdrawn")).toBe(false);
    expect(isNotesConsentToggleOn("pending")).toBe(true);
    expect(isNotesConsentToggleOn("confirmed")).toBe(true);
  });

  it("treats expired pending as off", () => {
    expect(
      isNotesConsentToggleOn("pending", new Date(Date.now() - 60_000)),
    ).toBe(false);
    expect(
      isNotesConsentToggleOn("pending", new Date(Date.now() + 60_000)),
    ).toBe(true);
  });

  it("does not overwrite confirmed or live pending opt-in", () => {
    expect(shouldRecordFreshOptIn("confirmed", null)).toBe(false);
    expect(shouldRecordFreshOptIn("pending", null)).toBe(false);
    expect(
      shouldRecordFreshOptIn("pending", new Date(Date.now() + 60_000)),
    ).toBe(false);
    expect(
      shouldRecordFreshOptIn("pending", new Date(Date.now() - 60_000)),
    ).toBe(true);
    expect(shouldRecordFreshOptIn("none", null)).toBe(true);
    expect(shouldRecordFreshOptIn("withdrawn", null)).toBe(true);
  });

  it("shows the Overview prompt only when never asked", () => {
    expect(shouldShowNotesPrompt("none", false)).toBe(true);
    expect(shouldShowNotesPrompt("none", true)).toBe(false);
    expect(shouldShowNotesPrompt("pending", false)).toBe(false);
    expect(shouldShowNotesPrompt("confirmed", false)).toBe(false);
    expect(shouldShowNotesPrompt("withdrawn", false)).toBe(false);
  });
});

describe("resolveEmailNotesOpsDisplayState", () => {
  it("maps consent status onto the Ops count buckets", () => {
    expect(resolveEmailNotesOpsDisplayState({ status: "confirmed" })).toBe(
      "confirmed",
    );
    expect(resolveEmailNotesOpsDisplayState({ status: "pending" })).toBe(
      "pending",
    );
    expect(resolveEmailNotesOpsDisplayState({ status: "withdrawn" })).toBe(
      "withdrawn",
    );
    expect(
      resolveEmailNotesOpsDisplayState({
        status: "none",
        promptDismissed: true,
      }),
    ).toBe("dismissed");
    expect(resolveEmailNotesOpsDisplayState({ status: "none" })).toBe(
      "neverAsked",
    );
    expect(resolveEmailNotesOpsDisplayState({ status: null })).toBe(
      "neverAsked",
    );
  });

  it("lets status win over a dismissed prompt", () => {
    expect(
      resolveEmailNotesOpsDisplayState({
        status: "pending",
        promptDismissed: true,
      }),
    ).toBe("pending");
    expect(
      resolveEmailNotesOpsDisplayState({
        status: "confirmed",
        promptDismissed: true,
      }),
    ).toBe("confirmed");
  });
});

describe("notes token paths", () => {
  it("builds relative and absolute confirm URLs", () => {
    const token = "a".repeat(64);
    expect(buildNotesConfirmPath(token)).toBe(`/notes/confirm?token=${token}`);
    expect(buildNotesConfirmUrl("https://app.westara.io/", token)).toBe(
      `https://app.westara.io/notes/confirm?token=${token}`,
    );
  });

  it("builds RFC 8058 one-click headers", () => {
    const headers = buildRfc8058UnsubscribeHeaders(
      "https://app.westara.io/api/comms/notes/unsubscribe?token=abc",
    );
    expect(headers["List-Unsubscribe"]).toBe(
      "<https://app.westara.io/api/comms/notes/unsubscribe?token=abc>",
    );
    expect(headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
  });

  it("accepts 32-byte hex tokens only", () => {
    expect(isSafeNotesToken("a".repeat(64))).toBe(true);
    expect(isSafeNotesToken("A".repeat(64))).toBe(true);
    expect(isSafeNotesToken("not-a-token")).toBe(false);
    expect(isSafeNotesToken("a".repeat(32))).toBe(false);
  });
});
