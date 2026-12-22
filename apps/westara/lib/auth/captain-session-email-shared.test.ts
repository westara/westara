import { describe, expect, it } from "vitest";

import { CAPTAIN_LOCALES } from "@/lib/i18n/config";

import {
  buildNewSignInEmail,
  captainSecurityEmailCopyText,
  formatSessionEmailTime,
  NEW_SIGN_IN_EMAIL_LOCALES,
  newSignInEmailCopy,
} from "./captain-session-email-shared";

const MARKETING =
  /\b(upgrade|trial|tarif|subscribe|discount|premium|unlock|angebot)\b/i;

describe("formatSessionEmailTime", () => {
  const at = new Date("2026-10-04T12:00:00Z");

  it("uses the captain timezone and falls back to UTC", () => {
    const utc = formatSessionEmailTime(at, "en", "UTC");
    const berlin = formatSessionEmailTime(at, "en", "Europe/Berlin");
    expect(utc).not.toBe(berlin);
    expect(utc).toMatch(/UTC|GMT/);
    expect(berlin).not.toMatch(/\bUTC$/);
    expect(formatSessionEmailTime(at, "en", "Not/AZone")).toBe(utc);
    expect(formatSessionEmailTime(at, "en", null)).toBe(utc);
  });
});

describe("new sign-in email", () => {
  it("covers every captain locale", () => {
    expect([...NEW_SIGN_IN_EMAIL_LOCALES]).toEqual([...CAPTAIN_LOCALES]);
  });

  it("uses the German warning sentence and escapes device and place", () => {
    const copy = newSignInEmailCopy("de");
    expect(copy.calm).toBe("Wenn du das warst, musst du nichts tun.");
    expect(`${copy.warningBefore}${copy.actionLabel}${copy.warningAfter}`).toBe(
      "Warst du das nicht? Aktive Sitzungen öffnen und ändere dein Passwort.",
    );
    const mail = buildNewSignInEmail({
      locale: "de",
      deviceLabel: "Firefox · macOS <script>",
      city: "Berlin & Mitte",
      country: "DE",
      timeLabel: "4. Okt. 2026, 12:00 UTC",
      sessionsUrl: "https://app.westara.io/settings/security#active-sessions",
      assetOrigin: "https://app.westara.io",
      greetingName: "Mario",
    });
    expect(mail.subject).toBe("Neue Anmeldung bei deinem Westara-Konto");
    expect(mail.html).toContain("Hallo Mario,");
    expect(mail.html).toContain("Firefox · macOS &lt;script&gt;");
    expect(mail.html).toContain("Berlin &amp; Mitte, DE");
    expect(mail.html).toContain("Ungefährer Ort");
    expect(mail.html).toContain(copy.calm);
    expect(mail.html).toContain("Aktive Sitzungen öffnen");
    expect(mail.html).toContain('target="_blank"');
    expect(mail.html).not.toContain('class="wst-cta"');
    expect(mail.html).toContain("text-align:left");
    expect(mail.html).toContain("/settings/security#active-sessions");
    expect(mail.html).not.toContain("<script>");
    expect(mail.text).toContain(
      "Warst du das nicht? Aktive Sitzungen öffnen und ändere dein Passwort.",
    );
    expect(mail.html.toLowerCase()).not.toContain("unsubscribe");
  });

  it("has an English mail and no marketing line in any locale", () => {
    const english = buildNewSignInEmail({
      locale: "en",
      deviceLabel: "Safari · iOS",
      city: null,
      country: null,
      timeLabel: "Oct 4, 2026, 12:00 PM UTC",
      sessionsUrl: "https://app.westara.io/settings/security#active-sessions",
      assetOrigin: "https://app.westara.io",
    });
    expect(english.subject).toBe("New sign-in to your Westara account");
    expect(english.html).toContain("Unknown location");
    expect(english.html).toContain("If this was you, no action is needed.");
    expect(english.html).toContain("Open active sessions");
    expect(english.html).not.toContain("Hi ");
    expect(captainSecurityEmailCopyText()).not.toMatch(MARKETING);
  });
});
