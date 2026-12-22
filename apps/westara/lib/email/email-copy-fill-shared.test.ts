import { describe, expect, it } from "vitest";

import {
  emailCopyPlaceholders,
  fillEmailCopy,
} from "@/lib/email/email-copy-fill-shared";

describe("fillEmailCopy", () => {
  it("fills every occurrence and leaves unknown tokens", () => {
    expect(fillEmailCopy("{a} and {a} and {b} and {c}", { a: "x", b: 2 })).toBe(
      "x and x and 2 and {c}",
    );
  });

  it("does not treat replacement text as a pattern", () => {
    expect(fillEmailCopy("Hi {name}", { name: "$& $1 $$" })).toBe(
      "Hi $& $1 $$",
    );
  });
});

describe("emailCopyPlaceholders", () => {
  it("lists sorted unique token names", () => {
    expect(emailCopyPlaceholders("{b} {a} {b} plain")).toEqual(["a", "b"]);
    expect(emailCopyPlaceholders("none")).toEqual([]);
  });
});
