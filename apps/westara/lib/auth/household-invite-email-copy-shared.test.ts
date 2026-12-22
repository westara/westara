import { describe, expect, it } from "vitest";

import {
  HOUSEHOLD_INVITE_EMAIL_COPY,
  householdInviteRoleLabel,
} from "@/lib/auth/household-invite-email-copy-shared";
import {
  expectCopyParity,
  expectFormalEsIt,
} from "@/lib/email/email-copy-parity-test-helpers";

describe("household invite email copy", () => {
  it("has every key in every locale with matching placeholders", () => {
    expectCopyParity(HOUSEHOLD_INVITE_EMAIL_COPY);
  });

  it("uses formal address in ES and IT", () => {
    expectFormalEsIt(HOUSEHOLD_INVITE_EMAIL_COPY);
  });

  it("keeps the English role names and reuses the app role labels elsewhere", () => {
    expect(householdInviteRoleLabel("en", "viewer")).toBe("Viewer");
    expect(householdInviteRoleLabel("de", "member")).toBe("Mitglied");
    expect(householdInviteRoleLabel("de", "viewer")).toBe("Betrachter");
    expect(householdInviteRoleLabel("fr", "viewer")).toBe("Lecture seule");
  });
});
