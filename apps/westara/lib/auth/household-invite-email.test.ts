import { describe, expect, it } from "vitest";

import {
  buildHouseholdInviteEmailHtml,
  buildHouseholdInviteEmailSubject,
  buildHouseholdInviteEmailText,
} from "@/lib/auth/household-invite-email-shared";

describe("buildHouseholdInviteEmailHtml", () => {
  it("escapes user-controlled names in the body", () => {
    const html = buildHouseholdInviteEmailHtml({
      assetOrigin: "https://app.westara.io",
      inviteUrl: "https://app.westara.io/invite?token=abc&x=1",
      inviterName: `Eve <img src=x onerror=alert(1)>`,
      householdName: `O'Brien & Sons`,
      roleLabel: `Member"`,
    });
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img");
    expect(html).toContain("O&#39;Brien &amp; Sons");
    expect(html).toContain("Member&quot;");
    expect(html).toContain("westara-mark-128");
    expect(html).toContain("token=abc&amp;x=1");
    expect(html).toContain("You&#39;re invited");
    expect(html).toContain("text-align:left");
    expect(html).not.toContain("Welcome to Westara");
    expect(html).not.toContain("portfolio context");
  });

  it("builds a plain-text alternative with the accept URL", () => {
    const text = buildHouseholdInviteEmailText({
      inviteUrl: "https://app.westara.io/invite?token=abc",
      householdName: "NB",
      inviterName: "Beispiel Nina",
      roleLabel: "Member",
      legalFooterText: "Westara GbR",
    });
    expect(text).toContain("You're invited");
    expect(text).toContain(
      "Beispiel Nina invited you to join the NB household as Member.",
    );
    expect(text).toContain(
      "Accept invitation: https://app.westara.io/invite?token=abc",
    );
    expect(text).toContain("Westara GbR");
    // Accepting is enough: nobody has to register first.
    expect(text).not.toMatch(/sign up|register/i);
  });
});

describe("household invite mail locales", () => {
  const base = {
    assetOrigin: "https://app.westara.io",
    inviteUrl: "https://app.westara.io/invite?token=abc",
    householdName: "Beispiel & Co",
    inviterName: "Nina",
    roleLabel: "Mitglied",
  };

  it("renders the German headline, CTA, and escaped fields", () => {
    const html = buildHouseholdInviteEmailHtml({ ...base, locale: "de" });
    expect(html).toContain("Du bist eingeladen");
    expect(html).toContain("Einladung annehmen");
    expect(html).toContain("Beispiel &amp; Co");
    expect(html).not.toContain("You&#39;re invited");
    const text = buildHouseholdInviteEmailText({ ...base, locale: "de" });
    expect(text).toContain("Nina hat dich eingeladen");
    expect(text).toContain("Einladung annehmen: https://app.westara.io/invite");
    expect(buildHouseholdInviteEmailSubject("Beispiel", "de")).toBe(
      "Einladung zu Beispiel bei Westara",
    );
  });

  it("defaults to English and strips line breaks from the subject", () => {
    expect(buildHouseholdInviteEmailSubject("A\r\nB")).toBe(
      "You're invited to A B on Westara",
    );
  });
});
