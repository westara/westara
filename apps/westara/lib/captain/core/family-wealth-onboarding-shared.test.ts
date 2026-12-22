import { describe, expect, it } from "vitest";

import {
  getFamilyWealthOnboardingClientState,
  isBareLogbookCreateHref,
  isFamilyWealthPictureComplete,
  resolveFamilyWealthOnboardingStep,
  resolveHasInvestmentAccount,
  resolveHasPortfolioAccount,
  resolveInvestCaptureHref,
  rewriteInvestCaptureHref,
  shouldShowFamilyWealthOnboarding,
} from "@/lib/captain/core/family-wealth-onboarding-shared";

describe("family-wealth-onboarding-shared", () => {
  it("prioritizes household logging before cash for unified focus", () => {
    expect(
      resolveFamilyWealthOnboardingStep({
        hasHousehold: false,
        hasCashLinked: false,
        hasPortfolio: false,
        hasAnyAccount: false,
        hasPortfolioAccount: false,
      }),
    ).toBe("log-spending");
    expect(
      resolveFamilyWealthOnboardingStep({
        hasHousehold: true,
        hasCashLinked: false,
        hasPortfolio: false,
        hasAnyAccount: false,
        hasPortfolioAccount: false,
      }),
    ).toBe("setup-cash-account");
    expect(
      resolveFamilyWealthOnboardingStep({
        hasHousehold: true,
        hasCashLinked: false,
        hasPortfolio: false,
        hasAnyAccount: true,
        hasPortfolioAccount: false,
      }),
    ).toBe("link-cash");
  });

  it("requires a portfolio account before invest capture on unified focus", () => {
    expect(
      resolveFamilyWealthOnboardingStep({
        hasHousehold: true,
        hasCashLinked: true,
        hasPortfolio: false,
        hasAnyAccount: true,
        hasPortfolioAccount: false,
      }),
    ).toBe("setup-portfolio-account");
    expect(
      resolveFamilyWealthOnboardingStep({
        hasHousehold: true,
        hasCashLinked: true,
        hasPortfolio: false,
        hasAnyAccount: true,
        hasPortfolioAccount: true,
      }),
    ).toBe("add-investments");
  });

  it("never surfaces equity steps for household focus", () => {
    expect(
      resolveFamilyWealthOnboardingStep(
        {
          hasHousehold: true,
          hasCashLinked: true,
          hasPortfolio: false,
          hasAnyAccount: true,
          hasPortfolioAccount: false,
        },
        "household",
      ),
    ).toBe("complete");
    expect(
      resolveFamilyWealthOnboardingStep(
        {
          hasHousehold: true,
          hasCashLinked: false,
          hasPortfolio: false,
          hasAnyAccount: false,
          hasPortfolioAccount: false,
        },
        "household",
      ),
    ).toBe("setup-cash-account");
    expect(
      resolveFamilyWealthOnboardingStep(
        {
          hasHousehold: false,
          hasCashLinked: false,
          hasPortfolio: false,
          hasAnyAccount: false,
          hasPortfolioAccount: false,
        },
        "household",
      ),
    ).toBe("log-spending");
  });

  it("skips household steps for portfolio focus", () => {
    expect(
      resolveFamilyWealthOnboardingStep(
        {
          hasHousehold: false,
          hasCashLinked: false,
          hasPortfolio: false,
          hasAnyAccount: false,
          hasPortfolioAccount: false,
        },
        "portfolio",
      ),
    ).toBe("setup-portfolio-account");
    expect(
      resolveFamilyWealthOnboardingStep(
        {
          hasHousehold: false,
          hasCashLinked: false,
          hasPortfolio: false,
          hasAnyAccount: true,
          hasPortfolioAccount: true,
        },
        "portfolio",
      ),
    ).toBe("add-investments");
  });

  it("routes invest capture to accounts without a portfolio account", () => {
    expect(resolveInvestCaptureHref({ hasPortfolioAccount: false })).toBe(
      "/accounts",
    );
    expect(resolveInvestCaptureHref({ hasPortfolioAccount: true })).toBe(
      "/log?create=1",
    );
  });

  it("rewrites bare log create hrefs without a portfolio account", () => {
    expect(isBareLogbookCreateHref("/log?create=1")).toBe(true);
    expect(isBareLogbookCreateHref("/log?create=1&accountId=acct-1")).toBe(
      false,
    );
    expect(rewriteInvestCaptureHref("/log?create=1", false)).toBe("/accounts");
    expect(
      rewriteInvestCaptureHref("/log?create=1&accountId=acct-1", false),
    ).toBe("/log?create=1&accountId=acct-1");
    expect(rewriteInvestCaptureHref("/log?create=1", true)).toBe(
      "/log?create=1",
    );
  });

  it("detects non-cash accounts as portfolio-capable", () => {
    expect(resolveHasPortfolioAccount([])).toBe(false);
    expect(resolveHasPortfolioAccount([{ accountType: "bank_cash" }])).toBe(
      false,
    );
    expect(resolveHasPortfolioAccount([{ accountType: "other" }])).toBe(false);
    expect(
      resolveHasPortfolioAccount([{ accountType: "bank_portfolio" }]),
    ).toBe(true);
    expect(
      resolveHasPortfolioAccount([
        { accountType: "bank_cash" },
        { accountType: "btc_wallet" },
      ]),
    ).toBe(true);
  });

  it("hides onboarding when dismissed or picture is complete", () => {
    expect(
      shouldShowFamilyWealthOnboarding(
        { hasPortfolio: false, hasHousehold: false },
        { dismissed: true },
      ),
    ).toBe(false);
    expect(
      shouldShowFamilyWealthOnboarding(
        { hasPortfolio: true, hasHousehold: true },
        {},
      ),
    ).toBe(false);
    expect(
      shouldShowFamilyWealthOnboarding(
        { hasPortfolio: false, hasHousehold: true, hasCashLinked: false },
        {},
      ),
    ).toBe(true);
    expect(
      shouldShowFamilyWealthOnboarding(
        {
          hasPortfolio: false,
          hasHousehold: true,
          hasCashLinked: true,
        },
        { focus: "household" },
      ),
    ).toBe(false);
  });

  it("returns a stable client state snapshot for useSyncExternalStore", () => {
    const first = getFamilyWealthOnboardingClientState();
    const second = getFamilyWealthOnboardingClientState();
    expect(second).toBe(first);
  });

  it("marks complete when portfolio and household both exist", () => {
    expect(
      isFamilyWealthPictureComplete({
        hasPortfolio: true,
        hasHousehold: true,
        hasCashLinked: true,
      }),
    ).toBe(true);
    expect(
      isFamilyWealthPictureComplete(
        {
          hasPortfolio: false,
          hasHousehold: true,
          hasCashLinked: true,
        },
        "household",
      ),
    ).toBe(true);
    expect(
      isFamilyWealthPictureComplete({
        hasPortfolio: true,
        hasHousehold: false,
      }),
    ).toBe(false);
  });
});

describe("resolveHasInvestmentAccount (2026-12-21)", () => {
  it("counts a Depot and Bitcoin, not Giro, cash, Sachwerte or loans", () => {
    expect(
      resolveHasInvestmentAccount([{ accountType: "bank_portfolio" }]),
    ).toBe(true);
    expect(resolveHasInvestmentAccount([{ accountType: "btc_wallet" }])).toBe(
      true,
    );
    expect(resolveHasInvestmentAccount([{ accountType: "btc_exchange" }])).toBe(
      true,
    );
    expect(
      resolveHasInvestmentAccount([
        { accountType: "bank_cash" },
        { accountType: "property" },
        { accountType: "loan" },
        { accountType: "valuable" },
      ]),
    ).toBe(false);
  });
});
