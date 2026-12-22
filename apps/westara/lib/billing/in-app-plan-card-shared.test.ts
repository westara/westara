import { describe, expect, it } from "vitest";

import {
  inAppPlanBadge,
  inAppPlanFace,
  stripInAppPlanSentence,
} from "@/lib/billing/in-app-plan-card-shared";

const faceCopy = {
  freeJob: "You stay signed in",
  freeDescription:
    "Without a paid plan you keep using the app on Free. You are not signed out.",
  soloDescription: "One person. No invites.",
  familyDescription: "Solo, for up to six people. Separate books.",
  bankLimited: "Read-only bank connection",
  free: [
    "Morning summary — cash, investments, household",
    "Household budget and actuals",
    "File import and export",
    "25 investments",
  ],
  solo: [
    "AI categories and Ask",
    "Year-end reports",
    "150 investments",
    "200 AI credits a month",
  ],
  family: [
    "Up to 6 people, each with a login",
    "Shared morning summary",
    "Me / person / All filter",
    "Unlimited investments",
    "300 shared AI credits a month",
  ],
};

describe("in-app plan card copy", () => {
  it("drops live bank sync and broker brand sentences", () => {
    expect(
      stripInAppPlanSentence(
        "AI categories and Ask — one person only, no invites. Live bank sync: coming.",
      ),
    ).toBe("AI categories and Ask — one person only, no invites.");
    expect(
      stripInAppPlanSentence("Live-Bankabruf (Open Banking): demnächst."),
    ).toBeNull();
    expect(stripInAppPlanSentence("eToro and broker CSV import.")).toBeNull();
  });

  it("replaces only the Solo eyebrow and drops bank wording", () => {
    expect(
      inAppPlanBadge({
        planId: "saas_pro",
        marketingBadge: "Bank-Import & KI",
        soloEyebrow: "KI FÜR EINE PERSON",
      }),
    ).toBe("KI FÜR EINE PERSON");
    expect(
      inAppPlanBadge({
        planId: "saas_pro",
        marketingBadge: "Bank import & AI",
        soloEyebrow: "AI FOR ONE PERSON",
      }),
    ).not.toMatch(/bank/i);
    expect(
      inAppPlanBadge({
        planId: "saas_family",
        marketingBadge: "Geteilter Zugang",
        soloEyebrow: "KI FÜR EINE PERSON",
      }),
    ).toBe("Geteilter Zugang");
    expect(
      inAppPlanBadge({
        planId: "saas_free",
        marketingBadge: null,
        soloEyebrow: "AI FOR ONE PERSON",
      }),
    ).toBeNull();
  });

  it("lists only the step up, with bank as a limited line on Solo", () => {
    const free = inAppPlanFace("saas_free", faceCopy);
    const solo = inAppPlanFace("saas_pro", faceCopy);
    const family = inAppPlanFace("saas_family", faceCopy);
    expect(free.jobTitle).toBe("You stay signed in");
    expect(free.description).toMatch(/not signed out/);
    expect(free.includes).toEqual(faceCopy.free);
    expect(free.limited).toBeNull();
    expect(solo.jobTitle).toBeNull();
    expect(solo.includes).toEqual(faceCopy.solo);
    expect(solo.limited).toBe("Read-only bank connection");
    expect(family.includes.join("\n")).not.toMatch(
      /everything in|broker csv|no ai/i,
    );
    expect(family.includes).toEqual(faceCopy.family);
    expect(family.limited).toBeNull();
    expect(family.description).toMatch(/Separate books/);
  });
});
