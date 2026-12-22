import { describe, expect, it } from "vitest";

import {
  ACCOUNT_HELP_ITEM_IDS,
  buildWestaraAboutCopyPayload,
  formatWestaraCopyright,
  WESTARA_ABOUT_LEGAL_LINKS,
  WESTARA_HELP_LEARN_HREF,
  WESTARA_SOFTWARE_NAME,
} from "@/lib/captain/about/westara-about-shared";

describe("buildWestaraAboutCopyPayload", () => {
  it("writes one field per line in German", () => {
    expect(
      buildWestaraAboutCopyPayload({
        productVersion: "0.9.0-beta.1",
        buildLine: "2026.10.05 · abcdef1",
        userAgent: "TestAgent/1",
        device: "phone",
        locale: "de",
        labels: {
          browser: "Browser",
          device: "Gerät",
          desktop: "Desktop",
          phone: "Telefon",
          language: "Sprache",
        },
      }),
    ).toBe(
      [
        "Westara Software",
        "0.9.0-beta.1",
        "2026.10.05 · abcdef1",
        "Browser: TestAgent/1",
        "Gerät: Telefon",
        "Sprache: de",
      ].join("\n"),
    );
  });

  it("writes the English desktop labels", () => {
    expect(
      buildWestaraAboutCopyPayload({
        productVersion: "0.9.0-rc.1",
        buildLine: "0.1.0 · local",
        userAgent: "Agent",
        device: "desktop",
        locale: "en",
        labels: {
          browser: "Browser",
          device: "Device",
          desktop: "Desktop",
          phone: "Phone",
          language: "Language",
        },
      }),
    ).toBe(
      [
        "Westara Software",
        "0.9.0-rc.1",
        "0.1.0 · local",
        "Browser: Agent",
        "Device: Desktop",
        "Language: en",
      ].join("\n"),
    );
  });
});

describe("about links", () => {
  it("keeps the help center and legal hrefs", () => {
    expect(WESTARA_SOFTWARE_NAME).toBe("Westara Software");
    expect(WESTARA_HELP_LEARN_HREF).toBe("/help");
    expect(WESTARA_ABOUT_LEGAL_LINKS.map((link) => link.id)).toEqual([
      "imprint",
      "privacy",
      "terms",
    ]);
    expect(ACCOUNT_HELP_ITEM_IDS).toEqual([
      "whatsNew",
      "sendFeedback",
      "aboutWestara",
    ]);
  });

  it("formats the copyright with the given year", () => {
    expect(formatWestaraCopyright(2026)).toBe("© 2026 Westara GbR");
  });
});
