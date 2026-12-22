import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { RecommendPanelBody } from "./recommend-panel";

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

const share = {
  code: "k7m2qx9h",
  disabled: false,
  count: 0,
  shareUrl: "https://westara.io/einladung?ref=k7m2qx9h",
  shareText: "Schau es dir gern an",
  shareSubject: "Westara",
  canManage: true,
  rewardPending: false,
  reward: { monthsGranted: 0, monthsRemaining: 12, calendarYear: 2026 },
};

function render(input: {
  locale?: string;
  rewardsEnabled: boolean;
  pending?: boolean;
  monthsGranted?: number;
  disabled?: boolean;
  canManage?: boolean;
  shareMode?: "primary" | "secondary" | "none";
}): string {
  const locale = input.locale ?? "de";
  const messages = JSON.parse(
    readFileSync(path.join(appRoot, "messages", `${locale}.json`), "utf8"),
  );
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale={locale}
      messages={messages}
      timeZone="Europe/Berlin"
    >
      <RecommendPanelBody
        share={{
          ...share,
          canManage: input.canManage ?? true,
          disabled: input.disabled === true,
          shareUrl: input.disabled ? null : share.shareUrl,
          rewardPending: input.pending === true,
          reward: {
            monthsGranted: input.monthsGranted ?? 0,
            monthsRemaining: 12 - (input.monthsGranted ?? 0),
            calendarYear: 2026,
          },
        }}
        rewardsEnabled={input.rewardsEnabled}
        shareMode={input.shareMode}
        copied={null}
        busy={false}
        error={null}
        onCopyLink={() => undefined}
        onCopyCode={() => undefined}
        onShare={() => undefined}
        onMutate={async () => true}
      />
    </NextIntlClientProvider>,
  );
}

describe("RecommendPanelBody", () => {
  it.each(LOCALES)("renders the ledger in %s", (locale) => {
    const html = render({ locale, rewardsEnabled: true, monthsGranted: 2 });
    expect(html).toContain("K7M2QX9H");
    expect(html).toContain("recommend-how-title");
    expect(html).toContain("referral-benefits-title");
  });

  it("shows the link, the uppercase code, the count, and signup attribution", () => {
    const html = render({ rewardsEnabled: false });
    expect(html).toContain("https://westara.io/einladung?ref=k7m2qx9h");
    expect(html).toContain("K7M2QX9H");
    expect(html).toContain("Teile deinen Link");
    expect(html).toContain("Du siehst die Anzahl");
    expect(html).toContain(">0<");
    expect(html).not.toContain("Gutschriften");
    expect(html).toContain("noch im Feld steht");
    expect(html).not.toContain("Im Browser wird nichts gespeichert");
    expect(html).toContain("Gemeinsam nutzen?");
    expect(html).toContain('id="recommend-how-title"');
    expect(html).not.toContain("referral-benefits-title");
  });

  it("puts the link box first and keeps status inside it", () => {
    const html = render({ rewardsEnabled: true, monthsGranted: 2 });
    const linkAt = html.indexOf('id="recommend-link-title"');
    const statusAt = html.indexOf('data-testid="recommend-status"');
    const benefitsAt = html.indexOf('id="referral-benefits-title"');
    expect(linkAt).toBeGreaterThan(-1);
    expect(statusAt).toBeGreaterThan(linkAt);
    expect(benefitsAt).toBeGreaterThan(statusAt);
    // No separate Credits hero or Invites box any more.
    expect(html).not.toContain("recommend-hero-title");
    expect(html).not.toContain("recommend-status-title");
    // Credits appear once (the status row), not as a hero as well.
    expect(html.match(/2 Monate in diesem Jahr/g)).toHaveLength(1);
  });

  it("offers new link and off behind a menu for managers only", () => {
    expect(render({ rewardsEnabled: false })).toContain(
      'data-testid="recommend-link-menu"',
    );
    expect(render({ rewardsEnabled: false })).toContain(
      'aria-label="Link-Optionen"',
    );
    const member = render({ rewardsEnabled: false, canManage: false });
    expect(member).not.toContain('data-testid="recommend-link-menu"');
    // The old bare text buttons are gone from the page body.
    expect(member).not.toContain("Link deaktivieren");
    expect(member).not.toContain("Neuen Link erzeugen");
  });

  it("copies the code from an icon button with a name", () => {
    const html = render({ rewardsEnabled: false });
    expect(html).toContain('data-testid="recommend-copy-code"');
    expect(html).toContain('aria-label="Code kopieren"');
  });

  it("leads with Share on phone and keeps Copy link as a secondary", () => {
    const phone = render({ rewardsEnabled: false, shareMode: "primary" });
    const share = phone.indexOf(">Teilen<");
    const copy = phone.indexOf(">Link kopieren<");
    expect(share).toBeGreaterThan(-1);
    expect(copy).toBeGreaterThan(share);
    // No share sheet: Copy link is the only primary and Share is absent.
    const desk = render({ rewardsEnabled: false, shareMode: "none" });
    expect(desk).toContain(">Link kopieren<");
    expect(desk).not.toContain(">Teilen<");
  });

  it("shows prices once, not per side", () => {
    const html = render({ rewardsEnabled: true });
    expect(html.match(/12[.,]99/g)).toHaveLength(1);
  });

  it("switches the steps and shows an empty credit when rewards are on", () => {
    const html = render({ rewardsEnabled: true });
    expect(html).toContain("zahlt innerhalb von 90 Tagen");
    expect(html).toContain("nächste Rechnung");
    expect(html).toContain("Noch keine");
    expect(html).toContain("referral-benefits-title");
  });

  it("shows a held credit until a subscription starts", () => {
    const html = render({ rewardsEnabled: true, pending: true });
    expect(html).toContain("Wartet, bis du ein Abo startest");
    expect(html).not.toContain("Noch keine");
  });

  it("shows months granted and keeps the held-credit line", () => {
    const html = render({
      rewardsEnabled: true,
      pending: true,
      monthsGranted: 2,
    });
    expect(html).toContain("2 Monate in diesem Jahr");
    expect(html).toContain("Wartet, bis du ein Abo startest");
  });

  it("hides the link when it is off and keeps the count", () => {
    const html = render({ rewardsEnabled: false, disabled: true });
    expect(html).not.toContain("einladung?ref=");
    expect(html).toContain("Dieser Link ist deaktiviert");
    expect(html).toContain("Aktiviere ihn wieder");
    expect(html).not.toContain("Erzeuge einen neuen");
    expect(html).toContain(">0<");
    expect(html).not.toContain('data-testid="recommend-link-menu"');
  });
});
