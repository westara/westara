import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { AskStartScreen } from "@/components/captain/intelligence/ai-assistant-sheet-parts";
import type { AiAssistantCopy } from "@/hooks/use-ai-assistant-copy";
import { lacksOwnFigures } from "@/lib/captain/core/family-wealth-onboarding-shared";
import { APP_REQUEST_LOCALES } from "@/lib/i18n/app-request-locale-shared";
import en from "@/messages/en.json";

const copy = {
  greeting: () => "Hello",
  purpose: "Purpose",
  lockedExamplesLabel: "Examples",
  lockedDemoLink: "Plans",
  recapLink: () => "Recap",
  recapLinkSub: "Sub",
} as unknown as AiAssistantCopy;

function html(props: { noData: boolean; planLocked?: boolean }) {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Europe/Berlin">
      <AskStartScreen
        greetingParts={null}
        name={null}
        copy={copy}
        scopeLine=""
        planLocked={props.planLocked ?? false}
        starters={[{ tag: "Spending", q: "Which category is over plan?" }]}
        onStarter={vi.fn()}
        noData={props.noData}
        onNavigate={vi.fn()}
        monthLabel="December"
        onRecap={vi.fn()}
      />
    </NextIntlClientProvider>,
  );
}

const none = {
  hasCashLinked: false,
  hasRealBooking: false,
  hasPortfolio: false,
  hasBtcWatchConnected: false,
  hasOpenBankingConnected: false,
};

describe("Ask Westara start screen", () => {
  it.each([false, true])(
    "asks about setup and links to Help while there are no figures (locked: %s)",
    (planLocked) => {
      const page = html({ noData: true, planLocked });
      for (const href of [
        "/help?item=accounts-registry",
        "/help?item=household-bank-import",
        "/help?item=start-setup-order",
      ]) {
        expect(page).toContain(`href="${href}"`);
      }
      expect(page).toContain("How do I add my first account?");
      expect(page).not.toContain("Which category is over plan?");
    },
  );

  it("keeps the usual starters once there are figures", () => {
    const page = html({ noData: false });
    expect(page).toContain("Which category is over plan?");
    expect(page).not.toContain("How do I add my first account?");
  });

  it("counts any balance, booking, holding or connection as figures", () => {
    expect(lacksOwnFigures(none)).toBe(true);
    expect(lacksOwnFigures(undefined)).toBe(false);
    for (const key of Object.keys(none)) {
      expect(lacksOwnFigures({ ...none, [key]: true }), key).toBe(false);
    }
  });

  it("opens Help articles that exist, in every language", async () => {
    const help = JSON.stringify(
      (await import("@/messages/help-content-en.json")).default,
    );
    for (const id of [
      "accounts-registry",
      "household-bank-import",
      "start-setup-order",
    ]) {
      expect(help).toContain(`"id":"${id}"`);
    }
    for (const locale of APP_REQUEST_LOCALES) {
      const { default: messages } = await import(`@/messages/${locale}.json`);
      const {
        account,
        import: statement,
        order,
      } = messages.aiAssistant.setupStarters;
      expect([account, order].every(Boolean), locale).toBe(true);
      expect(statement, locale).toMatch(/CSV.*CAMT/);
    }
  });
});
