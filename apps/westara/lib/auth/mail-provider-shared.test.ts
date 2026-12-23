import { describe, expect, it } from "vitest";

import { mailProviderForEmail } from "@/lib/auth/mail-provider-shared";

describe("mailProviderForEmail", () => {
  it.each([
    ["mia@gmail.com", "Gmail"],
    ["Mia@GoogleMail.com", "Gmail"],
    ["mia@outlook.de", "Outlook"],
    ["mia@hotmail.co.uk", "Outlook"],
    ["mia@gmx.net", "GMX"],
    ["mia@web.de", "WEB.DE"],
    ["mia@icloud.com", "iCloud Mail"],
    ["mia@t-online.de", "T-Online"],
  ])("%s opens %s", (email, name) => {
    const provider = mailProviderForEmail(email);
    expect(provider?.name).toBe(name);
    expect(provider?.href).toMatch(/^https:\/\//);
  });

  it("offers no button for a company, unknown or look-alike domain", () => {
    for (const email of [
      "mia@example.com",
      "mia@gmail.com.example.com",
      "mia@notgmail.com",
      "mia",
      "",
      null,
      undefined,
    ]) {
      expect(mailProviderForEmail(email)).toBeNull();
    }
  });
});
