import { describe, expect, it } from "vitest";

import {
  isFeedbackPathIdSegment,
  sanitizeFeedbackPagePath,
} from "./feedback-page-path-shared";

describe("sanitizeFeedbackPagePath", () => {
  it("drops query and hash and replaces a uuid segment", () => {
    expect(
      sanitizeFeedbackPagePath(
        "/accounts/3f2a1c4e-8b0d-4e2a-9c11-abcdef012345/tx?x=1#y",
      ),
    ).toBe("/accounts/:id/tx");
  });

  it("reads the pathname of an absolute url", () => {
    expect(
      sanitizeFeedbackPagePath(
        "https://app.westara.io/accounts/3f2a1c4e8b0d4e2a9c11abcdef012345/tx?x=1#y",
      ),
    ).toBe("/accounts/:id/tx");
  });

  it("replaces numeric, cuid, and nanoid-like segments", () => {
    expect(sanitizeFeedbackPagePath("/accounts/42/tx")).toBe(
      "/accounts/:id/tx",
    );
    expect(
      sanitizeFeedbackPagePath("/accounts/clh3k3k3k0000qzrmn831i7rn/tx"),
    ).toBe("/accounts/:id/tx");
    expect(
      sanitizeFeedbackPagePath("/accounts/tz4a98xxat96iws9zmbrgj3a/tx"),
    ).toBe("/accounts/:id/tx");
    expect(sanitizeFeedbackPagePath("/accounts/V1StGXR8_Z5jdHi6B-myT/tx")).toBe(
      "/accounts/:id/tx",
    );
  });

  it("keeps readable routes, including a year slug", () => {
    expect(sanitizeFeedbackPagePath("/bridge")).toBe("/bridge");
    expect(sanitizeFeedbackPagePath("/settings/profile")).toBe(
      "/settings/profile",
    );
    expect(sanitizeFeedbackPagePath("/reports/2026-overview")).toBe(
      "/reports/2026-overview",
    );
    expect(sanitizeFeedbackPagePath("/budget?range=ytd#plan")).toBe("/budget");
  });

  it("does not let an encoded query, hash, or foreign scheme back in", () => {
    expect(sanitizeFeedbackPagePath("/budget%3Ftoken=SECRET")).toBe("/budget");
    expect(
      sanitizeFeedbackPagePath("/accounts/42%3Fiban=DE89370400440532013000"),
    ).toBe("/accounts/:id");
    expect(sanitizeFeedbackPagePath("/budget%23plan")).toBe("/budget");
    expect(sanitizeFeedbackPagePath("/budget%253Ftoken=SECRET")).toBe(
      "/budget",
    );
    expect(sanitizeFeedbackPagePath("/budget%3Ftoken=%ZZ")).toBe("/budget");
    expect(sanitizeFeedbackPagePath("javascript:alert(1)")).toBeNull();
    expect(sanitizeFeedbackPagePath("javascript%3Aalert(1)")).toBeNull();
    expect(sanitizeFeedbackPagePath("//evil.com/phish?x=1")).toBeNull();
    expect(
      sanitizeFeedbackPagePath("https://app.westara.io//evil.com"),
    ).toBeNull();
  });

  it("drops an encoded email and a plain email segment", () => {
    expect(sanitizeFeedbackPagePath("/x/name%40example.com/y")).toBe(
      "/x/:id/y",
    );
    expect(sanitizeFeedbackPagePath("/x/name%2540example.com/y")).toBe(
      "/x/:id/y",
    );
    expect(sanitizeFeedbackPagePath("/x/name@example.com/y")).toBe("/x/:id/y");
    expect(sanitizeFeedbackPagePath("/budget%3Femail=name%40example.com")).toBe(
      "/budget",
    );
    expect(
      sanitizeFeedbackPagePath(
        "https://app.westara.io/x/name%40example.com/y?token=SECRET#frag",
      ),
    ).toBe("/x/:id/y");
  });

  it("returns null when nothing remains", () => {
    expect(sanitizeFeedbackPagePath("")).toBeNull();
    expect(sanitizeFeedbackPagePath("   ")).toBeNull();
    expect(sanitizeFeedbackPagePath("?x=1#y")).toBeNull();
    expect(sanitizeFeedbackPagePath(null)).toBeNull();
    expect(sanitizeFeedbackPagePath(undefined)).toBeNull();
  });
});

describe("isFeedbackPathIdSegment", () => {
  it("does not treat the placeholder or a word as an id", () => {
    expect(isFeedbackPathIdSegment(":id")).toBe(false);
    expect(isFeedbackPathIdSegment("accounts")).toBe(false);
    expect(isFeedbackPathIdSegment("tx")).toBe(false);
  });
});
