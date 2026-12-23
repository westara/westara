import { WESTARA_EMAIL_LAYOUT } from "@captain/brand-shared";
import { describe, expect, it } from "vitest";

import {
  ACCOUNT_DELETE_EMAIL_KINDS,
  accountDeleteCtaUrl,
  buildAccountDeleteEmail,
  buildAccountDeleteEmailCopy,
  formatAccountDeleteWhen,
  resolveAccountDeleteEmailLocale,
} from "@/lib/captain/profile/account-delete-email-shared";

const WHEN = new Date("2026-08-19T08:00:00.000Z");
const ORIGIN = "https://app.westara.io";
const MARKETING = "https://www.westara.io";
const EMAIL = "erika@example.net";

describe("account-delete-email-shared", () => {
  it("resolves DE vs default EN", () => {
    expect(resolveAccountDeleteEmailLocale("de")).toBe("de");
    expect(resolveAccountDeleteEmailLocale("en")).toBe("en");
    expect(resolveAccountDeleteEmailLocale("el")).toBe("en");
    expect(resolveAccountDeleteEmailLocale(null)).toBe("en");
  });

  it("formats the deletion time in Europe/Berlin", () => {
    expect(formatAccountDeleteWhen(WHEN, "en")).toMatch(/19 Aug 2026/);
    expect(formatAccountDeleteWhen(WHEN, "de")).toMatch(/19/);
    expect(formatAccountDeleteWhen(WHEN, "de")).toMatch(/2026/);
  });

  it("points closed accounts at sign-up when registration is open", () => {
    expect(
      accountDeleteCtaUrl({
        kind: "self_account",
        productOrigin: ORIGIN,
        marketingOrigin: MARKETING,
        registrationEnabled: true,
      }),
    ).toBe(`${ORIGIN}/sign-up`);
    expect(
      accountDeleteCtaUrl({
        kind: "ops_account",
        productOrigin: ORIGIN,
        marketingOrigin: MARKETING,
        registrationEnabled: false,
      }),
    ).toBe(MARKETING);
    expect(
      accountDeleteCtaUrl({
        kind: "member_household",
        productOrigin: ORIGIN,
        marketingOrigin: MARKETING,
        registrationEnabled: false,
      }),
    ).toBe(`${ORIGIN}/login`);
    expect(
      accountDeleteCtaUrl({
        kind: "self_household",
        productOrigin: ORIGIN,
        marketingOrigin: MARKETING,
        registrationEnabled: true,
      }),
    ).toBe(`${ORIGIN}/login`);
  });

  it("renders a branded self-delete DE receipt with du and Tarif", () => {
    const mail = buildAccountDeleteEmail({
      kind: "self_account",
      locale: "de",
      email: EMAIL,
      deletedAt: WHEN,
      ctaUrl: `${ORIGIN}/sign-up`,
      assetOrigin: ORIGIN,
      registrationEnabled: true,
    });
    expect(mail.subject).toBe("Dein Westara-Konto wurde gelöscht");
    expect(mail.html).toContain("westara-mark-128");
    expect(mail.html).toContain(WESTARA_EMAIL_LAYOUT.cta);
    expect(mail.html).toContain("Neues Konto eröffnen");
    expect(mail.html).toContain("Family-Tarif");
    expect(mail.html).toContain("verbunden und manuell");
    expect(mail.html).toContain(EMAIL);
    expect(mail.html).toContain('href="https://app.westara.io/sign-up"');
    expect(mail.html).toContain('target="_blank"');
    expect(mail.html).toContain('width="100%"');
    expect(mail.html).not.toContain("<script");
    expect(mail.html).toContain("du ");
    expect(mail.html).not.toContain("Dein Plan");
    expect(mail.text).toContain("support@westara.io");
    expect(mail.text).toContain(`${ORIGIN}/sign-up`);
  });

  it("escapes household names in HTML", () => {
    const copy = buildAccountDeleteEmailCopy({
      kind: "member_household",
      locale: "en",
      email: EMAIL,
      whenLabel: "19 Aug 2026, 10:00",
      householdName: `Beispiel <script>alert(1)</script>`,
      registrationEnabled: true,
    });
    const mail = buildAccountDeleteEmail({
      kind: "member_household",
      locale: "en",
      email: EMAIL,
      deletedAt: WHEN,
      householdName: `Beispiel <script>alert(1)</script>`,
      ctaUrl: `${ORIGIN}/login`,
      assetOrigin: ORIGIN,
      registrationEnabled: true,
    });
    expect(copy.intro).toContain("Beispiel <script>");
    expect(mail.html).toContain("Beispiel &lt;script&gt;");
    expect(mail.html).not.toContain("<script>alert");
    expect(mail.subject).toBe("A Westara household you shared was closed");
    expect(mail.html).toContain("Sign in to Westara");
    expect(mail.html).toContain("Your own Westara account is unchanged");
  });

  it("covers every kind in EN and DE without empty subjects", () => {
    for (const kind of ACCOUNT_DELETE_EMAIL_KINDS) {
      for (const locale of ["en", "de"] as const) {
        const mail = buildAccountDeleteEmail({
          kind,
          locale,
          email: EMAIL,
          deletedAt: WHEN,
          householdName: "Beispiel",
          ctaUrl: `${ORIGIN}/login`,
          assetOrigin: ORIGIN,
          registrationEnabled: true,
        });
        expect(mail.subject.length).toBeGreaterThan(8);
        expect(mail.html).toContain("westara-mark-128");
        expect(mail.text).toContain("Westara");
      }
    }
  });

  it("confirms owner-initiated household disband without blaming Westara", () => {
    const en = buildAccountDeleteEmailCopy({
      kind: "self_household",
      locale: "en",
      email: EMAIL,
      whenLabel: "19 Aug 2026, 10:00",
      householdName: "Beispiel",
      registrationEnabled: true,
    });
    expect(en.intro).toContain("you closed the household Beispiel");
    expect(en.intro).not.toContain("closed by Westara");
    expect(en.ctaLabel).toBe("Sign in to Westara");
    expect(en.securityLine).toContain("If you did not close this household");

    const de = buildAccountDeleteEmailCopy({
      kind: "self_household",
      locale: "de",
      email: EMAIL,
      whenLabel: "19. Aug. 2026, 10:00",
      householdName: "Beispiel",
      registrationEnabled: true,
    });
    expect(de.intro).toContain("dass du den Haushalt Beispiel");
    expect(de.intro).not.toContain("von Westara aufgelöst");
    expect(de.ctaLabel).toBe("Bei Westara anmelden");
  });

  it("uses Visit Westara when registration is closed", () => {
    const copy = buildAccountDeleteEmailCopy({
      kind: "ops_account",
      locale: "en",
      email: EMAIL,
      whenLabel: "19 Aug 2026, 10:00",
      registrationEnabled: false,
    });
    expect(copy.ctaLabel).toBe("Visit Westara");
    expect(copy.intro).toContain("closed by Westara");
    expect(copy.can.join(" ")).not.toMatch(/start a new/i);
    expect(copy.returnLine).toContain("support@westara.io");

    const de = buildAccountDeleteEmailCopy({
      kind: "self_account",
      locale: "de",
      email: EMAIL,
      whenLabel: "19. Aug. 2026, 10:00",
      registrationEnabled: false,
    });
    expect(de.ctaLabel).toBe("Westara ansehen");
    expect(de.can.join(" ")).not.toContain("neues Westara-Konto eröffnen");
  });

  it("does not claim budget was deleted when only the household closed", () => {
    for (const kind of [
      "self_household",
      "ops_household",
      "member_household",
    ] as const) {
      const en = buildAccountDeleteEmailCopy({
        kind,
        locale: "en",
        email: EMAIL,
        whenLabel: "19 Aug 2026, 10:00",
        householdName: "Beispiel",
        registrationEnabled: true,
      });
      const de = buildAccountDeleteEmailCopy({
        kind,
        locale: "de",
        email: EMAIL,
        whenLabel: "19. Aug. 2026, 10:00",
        householdName: "Beispiel",
        registrationEnabled: true,
      });
      expect(en.removed).not.toMatch(/budget was/i);
      expect(`${en.happened.join(" ")} ${en.removed}`).not.toMatch(
        /shared budget/i,
      );
      expect(en.removed).toMatch(/Budget/);
      expect(de.removedTitle).not.toBe("Gelöscht");
      expect(`${de.happened.join(" ")} ${de.removed}`).not.toContain(
        "Gemeinsames Budget",
      );
      expect(de.intro).not.toContain("besessen");
    }
  });
});
