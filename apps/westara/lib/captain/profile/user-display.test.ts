import { describe, expect, it } from "vitest";

import {
  captainInitials,
  captainInitialsFromDisplayName,
  resolveCaptainDisplayName,
  storedCaptainDisplayName,
} from "@/lib/captain/profile/user-display";

describe("resolveCaptainDisplayName", () => {
  it("prefers profiles.display_name", () => {
    expect(
      resolveCaptainDisplayName({
        displayName: "  Max Beispiel ",
        name: "Other",
        email: "max.a.beispiel@example.net",
      }),
    ).toBe("Max Beispiel");
  });

  it("falls back to users.name when display_name is empty", () => {
    expect(
      resolveCaptainDisplayName({
        displayName: "",
        name: "Captain Max",
        email: "max.a.beispiel@example.net",
      }),
    ).toBe("Captain Max");
  });

  it("falls back to email-derived label when profile and name are empty", () => {
    expect(
      resolveCaptainDisplayName({
        displayName: null,
        name: null,
        email: "max.a.beispiel@example.net",
      }),
    ).toBe("Max A Beispiel");
  });
});

describe("an account without a name", () => {
  it("shows the email label in menus, never the marker", () => {
    expect(
      resolveCaptainDisplayName({
        displayName: "You",
        email: "max.a.beispiel@example.net",
      }),
    ).toBe("Max A Beispiel");
    expect(captainInitials("max.a.beispiel@example.net", "You")).toBe("MA");
  });

  it("stores and greets with the marker, never with the mailbox", () => {
    expect(storedCaptainDisplayName({ displayName: null, name: " " })).toBe(
      "You",
    );
    expect(storedCaptainDisplayName({ displayName: "You", name: "Ada" })).toBe(
      "Ada",
    );
  });
});

describe("captainInitials", () => {
  it("uses display name words when provided", () => {
    expect(captainInitials("x@y.com", "Max Beispiel")).toBe("MB");
  });

  it("falls back to email local part", () => {
    expect(captainInitials("max.a.beispiel@example.net")).toBe("MA");
  });
});

describe("captainInitialsFromDisplayName", () => {
  it("handles single-word names", () => {
    expect(captainInitialsFromDisplayName("Westara")).toBe("WE");
  });
});
