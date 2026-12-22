import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { stableNotesUnsubscribeToken } from "@/lib/captain/comms/email-notes-consent";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");

describe("duplicate signup notes consent", () => {
  it("does not record notes for an account that already exists", () => {
    const src = readFileSync(
      path.join(root, "app/api/auth/register/route.ts"),
      "utf8",
    );
    const branch = src.split('if (code === "EMAIL_EXISTS")')[1] ?? "";
    expect(branch).not.toContain("recordNotesOptIn");
    expect(src).toContain("resolveRequestAppLocale");
  });
});

describe("stableNotesUnsubscribeToken", () => {
  it("stays the same for one consent generation", () => {
    const input = {
      userId: "11111111-1111-4111-8111-111111111111",
      consentVersion: "notes-v2",
      secret: "test-secret",
    };
    const first = stableNotesUnsubscribeToken(input);
    expect(first).toBe(stableNotesUnsubscribeToken(input));
    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(
      stableNotesUnsubscribeToken({ ...input, secret: "other-secret" }),
    ).not.toBe(first);
    expect(
      stableNotesUnsubscribeToken({ ...input, consentVersion: "notes-v3" }),
    ).not.toBe(first);
  });
});
