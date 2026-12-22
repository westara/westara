import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ReferralBenefitsGate } from "./referral-benefits";

const appRoot = path.resolve(__dirname, "../../..");
const LOCALES = [
  "da",
  "de",
  "el",
  "en",
  "es",
  "fr",
  "it",
  "nl",
  "pl",
  "pt",
  "ru",
];

function render(locale: string, enabled: boolean, pending = false): string {
  const messages = JSON.parse(
    readFileSync(path.join(appRoot, "messages", `${locale}.json`), "utf8"),
  );
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale={locale}
      messages={messages}
      timeZone="Europe/Berlin"
    >
      <ReferralBenefitsGate enabled={enabled} pending={pending} />
    </NextIntlClientProvider>,
  );
}

describe("ReferralBenefitsGate", () => {
  it("renders nothing when the referralRewards flag is OFF", () => {
    expect(render("de", false)).toBe("");
  });

  it.each(LOCALES)("renders both sides and plan prices when ON (%s)", (l) => {
    const html = render(l, true);
    expect(html).toContain("referral-benefits-title");
    expect(html).toMatch(/12[.,]99/);
    expect(html).toMatch(/17[.,]99/);
  });

  it("shows the held-credit line only when pending", () => {
    expect(render("de", true, true)).toContain("Deine Gutschrift wartet");
    expect(render("de", true, false)).not.toContain("Deine Gutschrift wartet");
  });
});
